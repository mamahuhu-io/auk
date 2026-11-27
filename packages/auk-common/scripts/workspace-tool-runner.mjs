import { build } from "tsup"
import { fileURLToPath } from "node:url"
import { mkdtemp, rm } from "node:fs/promises"
import path from "node:path"

// Build into a unique ignored directory alongside dependencies; no generated source is committed.
const root = fileURLToPath(new URL("../", import.meta.url))
const output = await mkdtemp(path.join(root, ".workspace-tool-"))
try {
  await build({
    entry: [path.join(root, "scripts/workspace-tool.ts")],
    outDir: output,
    format: ["esm"],
    platform: "node",
    target: "node22",
    silent: true,
    dts: false,
    splitting: false,
  })
  const { main } = await import(
    new URL(`../${path.basename(output)}/workspace-tool.mjs`, import.meta.url)
  )
  process.exitCode = await main()
} finally {
  await rm(output, { recursive: true, force: true })
}
