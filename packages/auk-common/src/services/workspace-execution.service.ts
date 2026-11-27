import { openMissingSecrets } from "./workspace-usability"
import { Service } from "dioc"
import type { Environment, AukCollection } from "@auk/data"
import { useWorkspaceStore } from "~/store/workspace"
import { SecretEnvironmentService } from "./secret-environment.service"
import { CurrentValueService } from "./current-environment-value.service"
import {
  resolveExecutionEnvironment,
  type SecretResolver,
} from "./workspace-storage/execution"

export class WorkspaceExecutionService extends Service {
  public static readonly ID = "WORKSPACE_EXECUTION_SERVICE"
  private secrets = this.bind(SecretEnvironmentService)
  private values = this.bind(CurrentValueService)
  resolveCollectionSelection(
    collections: AukCollection[],
    targetId: string
  ): AukCollection | undefined {
    const find = (
      items: AukCollection[],
      parents: AukCollection[] = []
    ): AukCollection[] | undefined => {
      for (const item of items) {
        const chain = [...parents, item]
        if ((item._ref_id ?? item.id) === targetId) return chain
        const found = find(item.folders, chain)
        if (found) return found
      }
    }
    const chain = find(collections)
    if (!chain) return undefined
    const variables = (item: AukCollection) =>
      this.resolve({
        v: 2,
        id: item._ref_id ?? item.id ?? "",
        name: item.name,
        variables: item.variables,
      }).variables
    const resolveTree = (item: AukCollection): AukCollection => ({
      ...JSON.parse(JSON.stringify(item)),
      variables: variables(item),
      folders: item.folders.map(resolveTree),
    })
    const result = resolveTree(chain[chain.length - 1])
    result.variables = chain.flatMap(variables)
    return result
  }
  // Alternate providers can be supplied without changing request execution or file formats.
  resolve(environment: Environment, provider?: SecretResolver): Environment {
    const workspace = useWorkspaceStore().currentWorkspace.value
    if (
      !workspace ||
      !environment.variables.length ||
      environment.variables.some((v) => !v.id)
    )
      return environment
    const instanceId = workspace.instanceId ?? workspace.id
    const key = (id: string) =>
      `workspace:${encodeURIComponent(instanceId)}:${id}`
    try {
      return resolveExecutionEnvironment(
        environment,
        instanceId,
        provider ?? {
          resolve: ({ environmentId, variableId, reference }) => {
            // Local provider uses the declared variable ID; unsupported logical bindings fail closed.
            if (reference !== variableId) return undefined
            const value = this.secrets.secretEnvironments
              .get(key(environmentId))
              ?.find((v) => v.variableId === variableId)
            return value
              ? { currentValue: value.value, initialValue: value.initialValue }
              : undefined
          },
        },
        {
          resolve: ({ environmentId, variableId }) =>
            this.values.environments
              .get(key(environmentId))
              ?.find((v) => v.variableId === variableId)?.currentValue,
        }
      )
    } catch (error) {
      if (
        String(error).includes("WORKSPACE_SECRET_MISSING") &&
        typeof window !== "undefined"
      )
        openMissingSecrets()
      throw error
    }
  }
}
