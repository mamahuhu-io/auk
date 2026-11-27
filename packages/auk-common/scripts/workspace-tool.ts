import { inspectWorkspace as inspect } from "../../auk-cli/src/workspace/reader"
export async function inspectWorkspace(directory: string, format = false) {
  const { decoded, tree, ...result } = await inspect(directory, format)
  return result
}

export async function main(args = process.argv.slice(2)) {
  if (args.length !== 2 || !["validate", "format-check"].includes(args[0])) {
    console.error(
      "Usage: pnpm workspace:tool <validate|format-check> <workspace-directory>"
    )
    return 2
  }
  try {
    const result = await inspectWorkspace(args[1], args[0] === "format-check")
    console.log(JSON.stringify({ valid: true, ...result }, null, 2))
    return result.unformatted.length ? 1 : 0
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Workspace validation failed"
    )
    return 1
  }
}
