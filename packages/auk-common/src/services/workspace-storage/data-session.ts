import type { SessionDrafts } from "./drafts"
import { saveStates, draftFailures } from "./reliability"
import { ref } from "vue"
import { mergeWorkspaceData, workspaceRuntime } from "./runtime"

export const sessionRecovery = new Map<
  string,
  { snapshot: () => unknown; discard: () => Promise<void> }
>()
export const workspaceDataErrors = ref<Record<string, string>>({})
const copy = <T>(data: T): T => JSON.parse(JSON.stringify(data))

/** Retains independent local/base snapshots, including edits made during a network operation. */
export class WorkspaceDataSession<T> {
  private snapshots = new Map<string, { base: T; local: T }>()
  private blocked = new Set<string>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private activePath?: string
  private applying = false

  constructor(
    private name: string,
    private read: (path: string) => Promise<T>,
    private write: (path: string, data: T) => Promise<void>,
    private apply: (data: T) => void,
    private drafts?: SessionDrafts
  ) {}

  get path() {
    return this.activePath
  }
  get isApplying() {
    return this.applying
  }

  isBlocked(path: string) {
    return this.blocked.has(path)
  }

  block(path: string, error: unknown) {
    this.blocked.add(path)
    this.report(path, error)
  }

  report(path: string, error: unknown) {
    saveStates[`${path}:${this.name}`] = this.blocked.has(path)
      ? "conflict"
      : "failed"
    workspaceDataErrors.value = {
      ...workspaceDataErrors.value,
      [`${path}:${this.name}`]: String(error),
    }
  }

  changed(data: T) {
    if (this.applying || !this.activePath) return
    const path = this.activePath
    const snapshot = this.snapshots.get(path)
    if (!snapshot) return
    snapshot.local = copy(data)
    saveStates[`${path}:${this.name}`] = "pending"
    void this.persistDraft(path).catch((error) => this.report(path, error))
    this.schedule(path)
  }

  private async persistDraft(path: string) {
    const snapshot = this.snapshots.get(path)
    if (snapshot) await this.writeDraft(path, copy(snapshot))
  }

  private async writeDraft(path: string, data?: { base: T; local: T }) {
    try {
      await this.drafts?.write(path, data)
      delete draftFailures[`${path}:${this.name}`]
    } catch (error) {
      draftFailures[`${path}:${this.name}`] = true
      throw error
    }
  }

  private schedule(path: string) {
    clearTimeout(this.timers.get(path))
    this.timers.set(
      path,
      setTimeout(() => {
        this.timers.delete(path)
        void workspaceRuntime
          .run(path, () => this.flush(path))
          .catch((error) => this.report(path, error))
      }, 1000)
    )
  }

  async flush(path: string): Promise<void> {
    clearTimeout(this.timers.get(path))
    this.timers.delete(path)
    if (this.blocked.has(path))
      throw new Error(`WORKSPACE_RELOAD_REQUIRED: ${path}`)
    const snapshot = this.snapshots.get(path)
    if (!snapshot) return
    if (JSON.stringify(snapshot.local) === JSON.stringify(snapshot.base)) {
      // Reverting an edit needs no disk write, but still acknowledges the revision
      // and removes its recovery draft. Edits made during cleanup stay pending.
      try {
        await this.writeDraft(path)
        if (JSON.stringify(snapshot.local) === JSON.stringify(snapshot.base)) {
          saveStates[`${path}:${this.name}`] = "saved"
          delete workspaceDataErrors.value[`${path}:${this.name}`]
        } else {
          await this.persistDraft(path)
          saveStates[`${path}:${this.name}`] = "pending"
          this.schedule(path)
        }
      } catch (error) {
        this.report(path, error)
        throw error
      }
      return
    }
    saveStates[`${path}:${this.name}`] = "saving"
    try {
      // A watcher may still be queued. Reconcile disk before any destructive write.
      const remote = await this.read(path)
      const local = copy(snapshot.local)
      const data = mergeWorkspaceData(snapshot.base, local, remote)
      await this.write(path, data)
      snapshot.base = copy(data)
      snapshot.local = mergeWorkspaceData(local, snapshot.local, data)
      if (this.activePath === path) this.publish(snapshot.local)
      if (JSON.stringify(snapshot.local) === JSON.stringify(snapshot.base)) {
        await this.writeDraft(path)
        if (JSON.stringify(snapshot.local) === JSON.stringify(snapshot.base)) {
          saveStates[`${path}:${this.name}`] = "saved"
        } else {
          await this.persistDraft(path)
          saveStates[`${path}:${this.name}`] = "pending"
          this.schedule(path)
        }
      } else {
        await this.persistDraft(path)
        saveStates[`${path}:${this.name}`] = "pending"
        this.schedule(path)
      }
      delete workspaceDataErrors.value[`${path}:${this.name}`]
    } catch (error) {
      if (String(error).includes("WORKSPACE_EDIT_CONFLICT"))
        this.blocked.add(path)
      this.report(path, error)
      throw error
    }
  }

  async prepare(path: string): Promise<() => () => void> {
    let remote: T
    try {
      remote = await this.read(path)
    } catch (error) {
      this.blocked.add(path)
      this.report(path, error)
      throw error
    }
    this.exposeRecovery(path)
    try {
      if (!this.snapshots.has(path) && this.drafts) {
        const draft = await this.drafts.read<T>(path)
        if (draft)
          this.snapshots.set(path, {
            base: copy(draft.base),
            local: copy(draft.local),
          })
      }
    } catch (error) {
      draftFailures[`${path}:${this.name}`] = true
      this.report(path, error)
      throw error
    }

    return () => {
      const existing = this.snapshots.get(path)
      let local: T
      try {
        local = existing
          ? mergeWorkspaceData(existing.base, existing.local, remote)
          : remote
      } catch (error) {
        this.blocked.add(path)
        if (existing && this.activePath === path) this.publish(existing.local)
        this.report(path, error)
        throw error
      }
      return () => {
        this.snapshots.set(path, { base: copy(remote), local: copy(local) })
        this.blocked.delete(path)
        delete workspaceDataErrors.value[`${path}:${this.name}`]
        if (this.activePath === path) this.publish(local)
        saveStates[`${path}:${this.name}`] =
          JSON.stringify(local) !== JSON.stringify(remote) ? "pending" : "saved"
        if (JSON.stringify(local) !== JSON.stringify(remote))
          this.schedule(path)
      }
    }
  }

  async activate(path: string, isCurrent: () => boolean = () => true) {
    if (isCurrent()) this.activePath = path
    await workspaceRuntime.run(path, async () => {
      const prepare = await this.prepare(path)
      prepare()()
      if (isCurrent()) this.select(path)
    })
  }

  private exposeRecovery(path: string) {
    sessionRecovery.set(`${path}:${this.name}`, {
      snapshot: () =>
        this.snapshots.has(path) ? copy(this.snapshots.get(path)) : null,
      discard: async () => {
        const remote = await this.read(path)
        await this.writeDraft(path)
        this.snapshots.set(path, { base: copy(remote), local: copy(remote) })
        this.blocked.delete(path)
        delete workspaceDataErrors.value[`${path}:${this.name}`]
        saveStates[`${path}:${this.name}`] = "saved"
        if (this.activePath === path) this.publish(remote)
      },
    })
  }

  select(path: string) {
    this.activePath = path
    this.exposeRecovery(path)
    const snapshot = this.snapshots.get(path)
    if (snapshot) this.publish(snapshot.local)
  }

  private publish(data: T) {
    this.applying = true
    try {
      this.apply(copy(data))
    } finally {
      this.applying = false
    }
  }

  dispose() {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
  }
}
