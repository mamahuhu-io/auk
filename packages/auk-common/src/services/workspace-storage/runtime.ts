import { AsyncLockImpl } from "./async-lock"

export interface WorkspaceParticipant {
  isBlocked?(path: string): boolean
  block?(path: string, error: unknown): void
  select?(path: string): void
  flush(path: string): Promise<void>
  prepare(path: string): Promise<() => () => void>
}

/** One queue per local directory; participants never consult the selected UI workspace. */
export class WorkspaceRuntime {
  private locks = new AsyncLockImpl()
  private participants = new Map<string, WorkspaceParticipant>()
  private paused = new Set<string>()
  private reloadTimers = new Map<string, ReturnType<typeof setTimeout>>()

  register(name: string, participant: WorkspaceParticipant): () => void {
    this.participants.set(name, participant)
    return () => {
      if (this.participants.get(name) === participant)
        this.participants.delete(name)
    }
  }

  isPaused(path?: string): boolean {
    return path ? this.paused.has(path) : this.paused.size > 0
  }

  scheduleReload(path: string, onError: (error: unknown) => void) {
    clearTimeout(this.reloadTimers.get(path))
    this.reloadTimers.set(
      path,
      setTimeout(() => {
        this.reloadTimers.delete(path)
        if (this.isPaused(path)) {
          // Fetch/push do not apply a tree. Retain external edits observed during them too.
          this.scheduleReload(path, onError)
          return
        }
        void this.run(path, async () => {
          ;(await this.prepare(path))()
        }).catch(onError)
      }, 250)
    )
  }

  async run<T>(path: string, action: () => Promise<T>): Promise<T> {
    return this.locks.withLock(path, action, 600_000)
  }

  block(path: string, error: unknown) {
    for (const participant of this.participants.values())
      participant.block?.(path, error)
  }

  async flush(path: string): Promise<void> {
    for (const participant of this.participants.values())
      await participant.flush(path)
  }

  /** Close checkpoints save healthy participants even when another has a protected conflict. */
  async checkpoint(path: string): Promise<void> {
    let failed = false
    for (const participant of this.participants.values()) {
      if (participant.isBlocked?.(path)) continue
      try {
        await participant.flush(path)
      } catch {
        failed = true
      }
    }
    if (failed) throw new Error("WORKSPACE_SAVE_FAILED")
  }

  async prepare(path: string): Promise<() => void> {
    try {
      const commits: Array<() => () => void> = []
      for (const participant of this.participants.values())
        commits.push(await participant.prepare(path))
      const apply = commits.map((prepare) => prepare())
      return () => apply.forEach((commit) => commit())
    } catch (error) {
      this.block(path, error)
      throw error
    }
  }

  /** Caller owns the queue. Flush uses participant internals, avoiding nested locks. */
  async mutate<T>(
    path: string,
    action: () => Promise<T>,
    reload = true,
    flush = true
  ): Promise<T> {
    return this.run(path, async () => {
      this.paused.add(path)
      let started = false
      try {
        if (flush) await this.flush(path)
        started = true
        const result = await action()
        if (reload) (await this.prepare(path))()
        return result
      } catch (error) {
        if (started) this.block(path, error)
        throw error
      } finally {
        this.paused.delete(path)
      }
    })
  }

  /** Keep both directories stable until persistence and the visible selection agree. */
  async switch(
    from: string | undefined,
    to: string,
    persist: () => Promise<void>
  ): Promise<void> {
    const background =
      !!from &&
      (this.isPaused(from) ||
        [...this.participants.values()].some((participant) =>
          participant.isBlocked?.(from)
        ))
    const paths = [
      ...new Set(
        [background ? undefined : from, to].filter((p): p is string => !!p)
      ),
    ].sort()
    const enter = async (index: number): Promise<void> => {
      if (index < paths.length)
        return this.run(paths[index], () => enter(index + 1))
      if (from && !background) await this.flush(from)
      const commit = await this.prepare(to)
      await persist()
      commit()
      for (const participant of this.participants.values())
        participant.select?.(to)
    }
    await enter(0)
  }
}

export const workspaceRuntime = new WorkspaceRuntime()

const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v)

/** Conservative three-way merge of edits made while Git was running. Never silently pick a side. */
export function mergeWorkspaceData<T>(
  base: T,
  local: T,
  remote: T,
  location = "workspace"
): T {
  if (equal(local, base)) return remote
  if (equal(remote, base) || equal(local, remote)) return local
  if (object(base) && object(local) && object(remote)) {
    const result: Record<string, unknown> = {}
    for (const key of new Set([
      ...Object.keys(base),
      ...Object.keys(local),
      ...Object.keys(remote),
    ])) {
      const value = mergeWorkspaceData(
        base[key],
        local[key],
        remote[key],
        `${location}.${key}`
      )
      if (value !== undefined) result[key] = value
    }
    return result as T
  }
  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
    const identity = (v: unknown): string | undefined =>
      object(v)
        ? String(v.id ?? v._ref_id ?? v.key ?? "") || undefined
        : undefined
    const keyed = (values: unknown[]) =>
      values.every((v) => identity(v)) &&
      new Set(values.map(identity)).size === values.length
    if ([base, local, remote].every(keyed)) {
      const ids = (values: unknown[]) => values.map(identity) as string[]
      const baseIds = ids(base),
        localIds = ids(local),
        remoteIds = ids(remote)
      // Concurrent reorder/add/delete needs an explicit decision; do not invent an order.
      const order = equal(localIds, baseIds)
        ? remoteIds
        : equal(remoteIds, baseIds) || equal(localIds, remoteIds)
          ? localIds
          : null
      if (order) {
        const merged = new Map(
          [...new Set([...baseIds, ...localIds, ...remoteIds])].map((id) => [
            id,
            mergeWorkspaceData(
              base.find((v) => identity(v) === id),
              local.find((v) => identity(v) === id),
              remote.find((v) => identity(v) === id),
              `${location}[${id}]`
            ),
          ])
        )
        return order
          .map((id) => merged.get(id))
          .filter((v) => v !== undefined) as T
      }
    }
  }
  throw new Error(
    `WORKSPACE_EDIT_CONFLICT: ${location}; local edits retained, saving paused`
  )
}
