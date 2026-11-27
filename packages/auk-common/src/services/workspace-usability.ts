import { ref } from "vue"
import type { AukCollection } from "@auk/data"
import { useWorkspaceStore } from "~/store/workspace"
import { workspaceRuntime } from "./workspace-storage/runtime"

export function currentWorkspaceIdentity() {
  const workspace = useWorkspaceStore().currentWorkspace.value
  return workspace?.instanceId ?? workspace?.id
}
export function documentWorkspaceMatches(document: {
  saveContext?: { workspaceInstanceId?: string } | null
}) {
  return (
    !document.saveContext ||
    (!!document.saveContext.workspaceInstanceId &&
      document.saveContext.workspaceInstanceId === currentWorkspaceIdentity())
  )
}
export function bindDocumentWorkspace(document: unknown) {
  if (!document || typeof document !== "object") return
  const context = (
    document as { saveContext?: { workspaceInstanceId?: string } }
  ).saveContext
  if (context && !context.workspaceInstanceId)
    context.workspaceInstanceId = currentWorkspaceIdentity()
}
export interface ImportReport {
  instance: string
  workspace: string
  collections: number
  requests: number
  environments: number
  saved: boolean
}
let importSequence = 0
export const importReport = ref<ImportReport>()
export function countImported(collections: AukCollection[]): {
  collections: number
  requests: number
} {
  return collections.reduce(
    (total, collection) => {
      const children = countImported(collection.folders)
      return {
        collections: total.collections + 1 + children.collections,
        requests:
          total.requests + collection.requests.length + children.requests,
      }
    },
    { collections: 0, requests: 0 }
  )
}
export async function reportImport(
  collections: AukCollection[] = [],
  environments = 0
) {
  const workspace = useWorkspaceStore().currentWorkspace.value
  if (!workspace) return
  const sequence = ++importSequence
  const report = {
    instance: workspace.instanceId ?? workspace.id,
    workspace: workspace.name,
    ...countImported(collections),
    environments,
    saved: false,
  }
  importReport.value = report
  try {
    await workspaceRuntime.run(workspace.path, () =>
      workspaceRuntime.flush(workspace.path)
    )
    if (sequence === importSequence && importReport.value)
      importReport.value = { ...report, saved: true }
  } catch {
    /* The import remains in memory; the local recovery UI handles the failed save. */
  }
}
export function openWorkspaceTask(source: "blank" | "existing" | "git") {
  window.dispatchEvent(
    new CustomEvent("auk:workspace-create", { detail: source })
  )
}
export function openMissingSecrets() {
  window.dispatchEvent(new CustomEvent("auk:missing-secrets"))
}
