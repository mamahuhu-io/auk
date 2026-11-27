import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { tmpdir } from "node:os"
import { inspectWorkspace, main } from "../../../../scripts/workspace-tool"
let root: string
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), "auk-c-tool-"))
  await fs.cp(path.resolve("../../examples/workspace-v2"), root, {
    recursive: true,
  })
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})
describe("read-only workspace maintenance tool", () => {
  it("accepts the documented example without changing bytes", async () => {
    const file = path.join(root, "auk-workspace.json"),
      before = await fs.readFile(file, "utf8")
    expect(await inspectWorkspace(root, true)).toMatchObject({
      files: 5,
      unformatted: [],
    })
    expect(await fs.readFile(file, "utf8")).toBe(before)
  })
  it("reports noncanonical paths and exits 1 without formatting the input", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    const file = path.join(root, "auk-workspace.json"),
      text = JSON.stringify(JSON.parse(await fs.readFile(file, "utf8")))
    await fs.writeFile(file, text)
    expect((await inspectWorkspace(root, true)).unformatted).toEqual([
      "auk-workspace.json",
    ])
    expect(await main(["format-check", root])).toBe(1)
    expect(await main(["validate", root])).toBe(0)
    expect(await fs.readFile(file, "utf8")).toBe(text)
  })
  it("reports the filename and field on a protocol error without printing its values", async () => {
    const file = path.join(root, "auk-workspace.json")
    const value = JSON.parse(await fs.readFile(file, "utf8"))
    await fs.writeFile(
      file,
      JSON.stringify({ ...value, version: "sensitive-example" })
    )
    await expect(inspectWorkspace(root)).rejects.toThrow(
      "auk-workspace.json: version"
    )
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await main(["validate", root])).toBe(1)
    expect(log.mock.calls.flat().join(" ")).not.toContain("sensitive-example")
  })
  it("rejects symlinks in managed roots", async () => {
    await fs.symlink(
      path.join(root, "auk-workspace.json"),
      path.join(root, "environments", "link.json")
    )
    await expect(inspectWorkspace(root)).rejects.toThrow("WORKSPACE_SYMLINK")
  })
  it("reports reference errors and gives usage errors a distinct exit status", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await main(["write", root])).toBe(2)
    const file = path.join(root, "auk-workspace.json")
    const value = JSON.parse(await fs.readFile(file, "utf8"))
    value.collectionOrder.rest.push("missing-collection")
    await fs.writeFile(file, JSON.stringify(value))
    await expect(inspectWorkspace(root)).rejects.toThrow(
      "WORKSPACE_INVALID_REFERENCE"
    )
  })
})
