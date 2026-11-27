import { useWorkspaceStore } from "~/store/workspace"

/** Existing unscoped values are claimed once, not copied into every clone. */
export function localEnvironmentKey<T>(
  values: Map<string, T>,
  id: string
): string {
  if (id.startsWith("workspace:")) return id
  const workspace = useWorkspaceStore().currentWorkspace.value
  if (!workspace) return id
  const key = `workspace:${encodeURIComponent(workspace.instanceId ?? workspace.id)}:${id}`
  if (values.has(id)) {
    if (!values.has(key)) values.set(key, values.get(id)!)
    values.delete(id)
  }
  return key
}
