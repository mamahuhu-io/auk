import { parseTemplateString, type Environment } from "../index"

export interface SecretReference {
  instanceId: string
  environmentId: string
  variableId: string
  reference: string
}
export interface SecretResolver {
  resolve(
    reference: SecretReference
  ): { currentValue: string; initialValue?: string } | undefined
}
export interface LocalValueResolver {
  resolve(reference: Omit<SecretReference, "reference">): string | undefined
}

/** Produces a detached execution snapshot. Never mutates a shared definition or serializes secrets. */
export function resolveExecutionEnvironment(
  environment: Environment,
  instanceId: string,
  secrets: SecretResolver,
  values: LocalValueResolver
): Environment {
  return {
    ...environment,
    variables: environment.variables.map((v) => {
      if (!v.id) throw new Error("WORKSPACE_VARIABLE_ID_REQUIRED")
      const identity = {
        instanceId,
        environmentId: environment.id,
        variableId: v.id,
      }
      if (v.secret) {
        const resolved = secrets.resolve({
          ...identity,
          reference: v.secretRef ?? v.id,
        })
        if (!resolved)
          throw new Error(`WORKSPACE_SECRET_MISSING: ${environment.id}/${v.id}`)
        return {
          ...v,
          initialValue: resolved.initialValue ?? "",
          currentValue: resolved.currentValue,
        }
      }
      return {
        ...v,
        currentValue:
          values.resolve(identity) ?? v.currentValue ?? v.initialValue,
      }
    }),
  }
}

/** Resolve a detached request tree from an already captured execution environment. */
export function resolveExecutionRequest<T>(
  definition: T,
  variables: Environment["variables"]
): T {
  const resolve = (value: any): any =>
    typeof value === "string"
      ? parseTemplateString(value, variables)
      : Array.isArray(value)
        ? value.map(resolve)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value).map(([key, item]) => [key, resolve(item)])
            )
          : value
  return resolve(definition)
}
