type Variable = { id?: string; key: string }
type Environment = { id: string; variables: Variable[] }
let lookup: () => Environment[] = () => []
export function registerEnvironmentLookup(provider: () => Environment[]) {
  lookup = provider
}
export function currentVariable(environmentId: string, index: number) {
  return lookup().find((e) => e.id === environmentId)?.variables[index]
}
