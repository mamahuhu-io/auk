import { reactive } from "vue"

export type SavePhase = "pending" | "saving" | "saved" | "failed" | "conflict"
export const saveStates = reactive<Record<string, SavePhase>>({})
export const draftFailures = reactive<Record<string, boolean>>({})
const pending = new Set<Promise<unknown>>()
export function trackPersistence<T>(task: Promise<T>): Promise<T> {
  pending.add(task)
  void task.finally(() => pending.delete(task)).catch(() => {})
  return task
}
export async function waitForPersistence() {
  while (pending.size) {
    const results = await Promise.allSettled([...pending])
    if (results.some((result) => result.status === "rejected"))
      throw new Error("WORKSPACE_DRAFT_SAVE_FAILED")
  }
}

export function localSavePhase(path: string): SavePhase | undefined {
  const states = Object.entries(saveStates)
    .filter(([key]) => key.startsWith(path + ":"))
    .map(([, value]) => value)
  return (["conflict", "failed", "saving", "pending", "saved"] as const).find(
    (phase) => states.includes(phase)
  )
}
export type RecoveryAction =
  | "retry"
  | "reload"
  | "auth"
  | "conflicts"
  | "setup"
  | "local"
export function describeWorkspaceError(value: unknown): {
  category: string
  action: RecoveryAction
} {
  const error = String(value)
  if (/WORKSPACE_EDIT_CONFLICT|WORKSPACE_RELOAD_REQUIRED/.test(error))
    return { category: "conflict", action: "local" }
  if (/INITIAL_SYNC|BRANCH_MISSING/.test(error))
    return { category: "setup", action: "setup" }
  if (/auth|credential|permission denied|401|403/i.test(error))
    return { category: "auth", action: "auth" }
  if (/CONFLICT|Conflicts remain/.test(error))
    return { category: "conflict", action: "conflicts" }
  if (
    /INVALID|PROTOCOL|RECOVERY|EXTERNAL_EDIT|RELOAD_REQUIRED|SYMLINK/.test(
      error
    )
  )
    return { category: "data", action: "reload" }
  if (/network|timeout|resolve host|connection|fetch|push/i.test(error))
    return { category: "network", action: "retry" }
  return { category: "storage", action: "retry" }
}
export function syncPhase(input: {
  enabled: boolean
  error: string | null
  conflicts: boolean
  busy: boolean
  pendingPush?: boolean
  changes: boolean
  checked: boolean
}) {
  if (!input.enabled) return "disabled"
  if (input.busy) return "syncing"
  if (input.conflicts) return "conflicts"
  if (input.error === "INITIAL_SYNC_REQUIRED") return "setup"
  if (input.pendingPush) return "pending_push"
  if (input.error) return "failed"
  if (input.changes) return "changes"
  return input.checked ? "synced" : "ready"
}

export function safeErrorCode(value: unknown) {
  const codes = [
    "INITIAL_SYNC_REQUIRED",
    "INITIAL_SYNC_BRANCH_MISSING",
    "WORKSPACE_EDIT_CONFLICT",
    "WORKSPACE_RELOAD_REQUIRED",
    "WORKSPACE_EXTERNAL_EDIT",
    "WORKSPACE_RECOVERY_REQUIRED",
    "WORKSPACE_INVALID_DRAFT",
    "WORKSPACE_INVALID_BACKUP",
    "WORKSPACE_LOCAL_STATE_SAVE_FAILED",
    "WORKSPACE_SYMLINK",
    "WORKSPACE_RECOVERY_EXTERNAL_EDIT",
    "WORKSPACE_INVALID_RECOVERY_RECORD",
  ]
  const code = String(value).match(
    /\b(?:WORKSPACE|INITIAL_SYNC|MIGRATION)_[A-Z_]+\b/
  )?.[0]
  return code && codes.includes(code) ? code : "UNCLASSIFIED_ERROR"
}
