import type { Environment } from "@auk/data"
export interface SecretScope {
  id: string
  name: string
  variables: Environment["variables"]
}
export interface MissingSecret {
  scope: string
  name: string
  key: string
  index: number
  variableId?: string
  unsupported: boolean
}
export function missingSecretFields(
  scopes: SecretScope[],
  bound: (scope: string, index: number, variableId?: string) => boolean
): MissingSecret[] {
  return scopes.flatMap((scope) =>
    scope.variables.flatMap((variable, index) => {
      if (!variable.secret) return []
      const unsupported = !!(
        variable.id &&
        variable.secretRef &&
        variable.secretRef !== variable.id
      )
      if (!unsupported && bound(scope.id, index, variable.id)) return []
      return [
        {
          scope: scope.id,
          name: scope.name,
          key: variable.key,
          index,
          variableId: variable.id,
          unsupported,
        },
      ]
    })
  )
}
