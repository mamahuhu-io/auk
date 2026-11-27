import { workspaceRuntime } from "./runtime"
import { sessionRecovery } from "./data-session"
import { waitForPersistence, saveStates, draftFailures } from "./reliability"
/** Native normal close/quit waits for registered workspace writers and app-local drafts. */
export async function prepareWorkspaceClose() {
  await waitForPersistence()
  const paths = new Set(
    [...sessionRecovery.keys()].map((key) => key.slice(0, key.lastIndexOf(":")))
  )
  for (const path of paths) {
    await workspaceRuntime.run(path, () => workspaceRuntime.checkpoint(path))
  }
  await waitForPersistence()
  if (
    Object.values(saveStates).includes("failed") ||
    Object.values(draftFailures).some(Boolean)
  )
    throw new Error("WORKSPACE_SAVE_FAILED")
}
