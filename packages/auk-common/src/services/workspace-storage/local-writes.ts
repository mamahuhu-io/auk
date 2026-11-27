import { workspaceRuntime } from "./runtime"
import * as E from "fp-ts/Either"
import { Store } from "~/kernel/store"
import { useWorkspaceStore } from "~/store/workspace"
import { saveStates, trackPersistence } from "./reliability"
interface Job {
  path: string
  storageKey: string
  data: unknown
  run: () => Promise<void>
}
const jobs = new Map<string, Job>()
const latest = new Map<string, Job>()
const queues = new Map<string, Promise<unknown>>()
async function execute(job: Job) {
  const task = (queues.get(job.storageKey) ?? Promise.resolve())
    .catch(() => {})
    .then(job.run)
  queues.set(job.storageKey, task)
  try {
    await trackPersistence(task)
    // These values are stored as one dictionary. Only the newest full dictionary may acknowledge all paths.
    if (latest.get(job.storageKey) === job) {
      for (const [key, pending] of jobs)
        if (pending.storageKey === job.storageKey) {
          jobs.delete(key)
          saveStates[key] = "saved"
        }
    }
  } catch {
    for (const [key, pending] of jobs)
      if (pending.storageKey === job.storageKey) saveStates[key] = "failed"
  }
}
export async function persistLocalValues(
  namespace: string,
  key: string,
  value: unknown
) {
  const path = useWorkspaceStore().currentWorkspace.value?.path
  const stateKey = path ? `${path}:local-${key}` : undefined
  const data = JSON.parse(JSON.stringify(value))
  const job: Job = {
    path: path ?? "",
    storageKey: namespace + ":" + key,
    data,
    run: async () => {
      const result = await Store.set(namespace, key, data)
      if (E.isLeft(result)) throw new Error("WORKSPACE_LOCAL_STATE_SAVE_FAILED")
    },
  }
  latest.set(job.storageKey, job)
  if (stateKey) {
    jobs.set(stateKey, job)
    saveStates[stateKey] = "saving"
  }
  await execute(job)
}
export async function retryLocalValues(path: string) {
  const keys = new Set(
    [...jobs.values()]
      .filter((job) => job.path === path)
      .map((job) => job.storageKey)
  )
  for (const key of keys) {
    const job = latest.get(key)
    if (job) await execute(job)
  }
  if ([...jobs.values()].some((job) => job.path === path))
    throw new Error("WORKSPACE_LOCAL_STATE_SAVE_FAILED")
}
export function pendingLocalValues(path: string) {
  const workspace = useWorkspaceStore().workspaces.value.find(
    (item) => item.path === path
  )
  const prefix = workspace
    ? `workspace:${encodeURIComponent(workspace.instanceId ?? workspace.id)}:`
    : undefined
  return Object.fromEntries(
    [...jobs]
      .filter(([, job]) => job.path === path)
      .map(([key, job]) => [
        key,
        prefix && job.data && typeof job.data === "object"
          ? Object.fromEntries(
              Object.entries(job.data).filter(([scope]) =>
                scope.startsWith(prefix)
              )
            )
          : {},
      ])
  )
}

workspaceRuntime.register("local-values", {
  flush: retryLocalValues,
  isBlocked: (path) =>
    [...jobs].some(
      ([key, job]) => job.path === path && saveStates[key] === "failed"
    ),
  prepare: async () => () => () => {},
})
