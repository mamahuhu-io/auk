import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { tmpdir } from "node:os"
import { WorkspaceRepository } from "../repository"
import {
  canonicalJSON,
  decodeWorkspace,
  encodeWorkspace,
  type FileTree,
} from "../protocol"
import {
  resolveExecutionEnvironment,
  resolveExecutionRequest,
} from "../execution"
import type { FileSystemOps } from "../types"
import { execFileSync } from "node:child_process"

let root: string,
  workspace: string,
  repo: WorkspaceRepository,
  adapter: FileSystemOps
const exists = async (p: string, directory: boolean) => {
  try {
    const stat = await fs.stat(p)
    return directory ? stat.isDirectory() : stat.isFile()
  } catch (e: any) {
    if (e.code === "ENOENT") return false
    throw e
  }
}
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), "auk-b-protocol-"))
  workspace = path.join(root, "workspace")
  await fs.cp(
    path.resolve("src/services/workspace-storage/__tests__/fixtures/legacy"),
    workspace,
    { recursive: true }
  )
  const write = async (p: string, value: string) => {
    await fs.mkdir(path.dirname(p), { recursive: true })
    await fs.writeFile(p + ".tmp", value)
    await fs.rename(p + ".tmp", p)
  }
  adapter = {
    isSymlink: async (p) => {
      try {
        return (await fs.lstat(p)).isSymbolicLink()
      } catch (error: any) {
        if (error.code === "ENOENT") return false
        throw error
      }
    },
    readFile: (p) => fs.readFile(p, "utf8"),
    writeFile: write,
    writeFileAtomic: write,
    fileExists: (p) => exists(p, false),
    dirExists: (p) => exists(p, true),
    readDir: fs.readdir,
    createDir: async (p) => {
      await fs.mkdir(p, { recursive: true })
    },
    deleteFile: fs.unlink,
    deleteDir: (p) => fs.rm(p, { recursive: true }),
    rename: fs.rename,
    watch: async () => () => {},
    joinPath: path.join,
    getBaseName: path.basename,
    getDirName: path.dirname,
  }
  repo = new WorkspaceRepository(adapter, async () =>
    path.join(root, "recovery")
  )
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})
async function migrated() {
  const preview = await repo.previewMigration(workspace, "Personal")
  await repo.migrate(preview)
  return decodeWorkspace(await repo.scan(workspace))
}
async function install(tree: FileTree) {
  for (const [file, text] of Object.entries(tree))
    await adapter.writeFileAtomic(path.join(workspace, file), text)
}

describe("workspace v2 actual-file acceptance", () => {
  it("previews without writing, preserves requests and secrets declarations, and is idempotent", async () => {
    const requestFile = path.join(
      workspace,
      "collections/Users/requests/000-Get user.json"
    )
    const authored = JSON.parse(await fs.readFile(requestFile, "utf8"))
    authored.preRequestScript = 'pw.env.set("sample", "value");'
    authored.testScript =
      'pw.test("status", () => pw.expect(pw.response.status).toBe(200));'
    await fs.writeFile(requestFile, JSON.stringify(authored))
    const before = await repo.scan(workspace)
    const preview = await repo.previewMigration(workspace, "Personal")
    expect(await repo.scan(workspace)).toEqual(before)
    const backup = await repo.migrate(preview)
    expect(backup?.startsWith(path.join(root, "recovery"))).toBe(true)
    expect(JSON.parse(await fs.readFile(backup!, "utf8")).before).toEqual(
      before
    )
    const after = await repo.scan(workspace)
    const data = decodeWorkspace(after)
    expect(data.snapshot.collections.rest[0].requests[0]).toMatchObject({
      name: "Get user",
      preRequestScript: authored.preRequestScript,
      testScript: authored.testScript,
    })
    expect(data.snapshot.environments[0].variables[1]).toMatchObject({
      secret: true,
      value: "",
      id: expect.any(String),
      secretRef: expect.any(String),
    })
    await repo.migrate(await repo.previewMigration(workspace, "Personal"))
    expect(await repo.scan(workspace)).toEqual(after)
  })
  it("round trips with zero Git diff and preserves namespaced extensions", async () => {
    const { snapshot, manifest, index } = await migrated()
    const request = [...index.values()].find((x) => x.document.protocol)!
    const doc = JSON.parse((await repo.scan(workspace))[request.path])
    doc.extensions = { "example.plugin": { nested: [1, "x"] } }
    await adapter.writeFileAtomic(
      path.join(workspace, request.path),
      canonicalJSON(doc)
    )
    execFileSync("git", ["init", workspace])
    execFileSync("git", ["-C", workspace, "add", "."])
    execFileSync("git", [
      "-C",
      workspace,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "-c",
      "core.hooksPath=/dev/null",
      "commit",
      "-m",
      "fixture",
    ])
    await repo.saveCollections(workspace, snapshot.collections)
    await repo.saveEnvironments(workspace, snapshot.environments)
    expect(
      execFileSync("git", ["-C", workspace, "status", "--porcelain"], {
        encoding: "utf8",
      })
    ).toBe("")
    expect(
      decodeWorkspace(await repo.scan(workspace)).index.get(request.document.id)
        ?.document.extensions
    ).toEqual(doc.extensions)
    expect(manifest.version).toBe(2)
  })
  it("rename, reorder, duplicate names and moving retain identities and stable leaf paths", async () => {
    const old = await migrated(),
      c = old.snapshot.collections.rest[0]
    const original = old.index.get(c.requests[0]._ref_id!)!.path
    c.requests[0].name = "New display name"
    c.requests.push({
      ...structuredClone(c.requests[0]),
      _ref_id: "another-request",
    })
    c.requests.reverse()
    const second = {
      ...structuredClone(c),
      _ref_id: "second-collection",
      requests: [],
      folders: [],
    }
    old.snapshot.collections.rest.push(second)
    await repo.saveCollections(workspace, old.snapshot.collections)
    const renamed = decodeWorkspace(await repo.scan(workspace))
    expect(renamed.index.get(c.requests[1]._ref_id!)!.path).toBe(original)
    expect(
      renamed.snapshot.collections.rest[0].requests.map((r) => r._ref_id)
    ).toEqual(c.requests.map((r) => r._ref_id))
    const moved = renamed.snapshot.collections.rest[0].requests.pop()!
    renamed.snapshot.collections.rest[1].requests.push(moved)
    await repo.saveCollections(workspace, renamed.snapshot.collections)
    const target = decodeWorkspace(await repo.scan(workspace)).index.get(
      moved._ref_id!
    )!.path
    expect(path.basename(target)).toBe(path.basename(original))
    expect(target).not.toBe(original)
  })
  it.each(["version", "reference", "unknown", "duplicate", "orphan"])(
    "rejects %s corruption without writing",
    async (kind) => {
      const old = await migrated(),
        tree = await repo.scan(workspace)
      const manifest = JSON.parse(tree["auk-workspace.json"])
      if (kind === "version") manifest.version = 99
      if (kind === "reference") manifest.collectionOrder.rest = ["missing"]
      if (kind === "unknown") manifest.naem = "typo"
      if (kind === "duplicate") manifest.id = old.snapshot.environments[0].id
      if (kind === "orphan")
        tree["collections/orphan.json"] = canonicalJSON({
          version: 2,
          id: "orphan",
          name: "orphan",
          protocol: "rest",
          definition: {},
        })
      tree["auk-workspace.json"] = canonicalJSON(manifest)
      await install(tree)
      await expect(
        repo.saveCollections(workspace, old.snapshot.collections)
      ).rejects.toThrow()
      expect(await repo.scan(workspace)).toEqual(tree)
    }
  )
  it("retains unknown nested legacy fields and rejects migration instead of dropping them", async () => {
    const file = path.join(
      workspace,
      "collections/Users/requests/000-Get user.json"
    )
    const request = JSON.parse(await fs.readFile(file, "utf8"))
    request.auth.customLegacyField = { enabled: true }
    await fs.writeFile(file, JSON.stringify(request))
    const before = await repo.scan(workspace)
    expect(
      (await repo.read(workspace)).collections.rest[0].requests[0].auth
    ).toHaveProperty("customLegacyField")
    await expect(repo.previewMigration(workspace, "Personal")).rejects.toThrow(
      "WORKSPACE_UNKNOWN_REQUEST_FIELD"
    )
    expect(await repo.scan(workspace)).toEqual(before)
  })

  it("rejects unknown legacy fields and stale previews", async () => {
    const preview = await repo.previewMigration(workspace, "Personal")
    const file = Object.keys(preview.before).find((p) =>
      p.endsWith("_collection.json")
    )!
    const doc = JSON.parse(preview.before[file])
    doc.extraField = "must not vanish"
    await adapter.writeFileAtomic(
      path.join(workspace, file),
      JSON.stringify(doc)
    )
    await expect(repo.migrate(preview)).rejects.toThrow(
      "MIGRATION_PREVIEW_STALE"
    )
    await expect(repo.previewMigration(workspace, "Personal")).rejects.toThrow(
      "MIGRATION_UNKNOWN_FIELDS"
    )
  })
  it("rolls back all shared files and local associations when applying local state fails", async () => {
    const preview = await repo.previewMigration(workspace, "Personal"),
      restore = vi.fn(async () => {})
    await expect(
      repo.migrate(preview, {
        snapshot: () => ({ binding: "original" }),
        apply: async () => {
          throw new Error("local write failed")
        },
        restore,
      })
    ).rejects.toThrow("local write failed")
    expect(await repo.scan(workspace)).toEqual(preview.before)
    expect(restore).toHaveBeenCalledWith({ binding: "original" })
    expect(
      (await repo.previewMigration(workspace, "Personal")).alreadyMigrated
    ).toBe(false)
  })
  it("detects interrupted multi-file writes and recovers on a new repository instance", async () => {
    const preview = await repo.previewMigration(workspace, "Personal"),
      write = adapter.writeFileAtomic
    const remove = adapter.deleteFile
    adapter.deleteFile = async (p) => {
      if (p.startsWith(workspace)) throw new Error("disk offline")
      return remove(p)
    }
    let writes = 0
    adapter.writeFileAtomic = async (p, v) => {
      if (p.startsWith(workspace) && ++writes >= 2)
        throw new Error("disk offline")
      await write(p, v)
    }
    await expect(repo.migrate(preview)).rejects.toThrow(
      "WORKSPACE_RECOVERY_REQUIRED"
    )
    adapter.writeFileAtomic = write
    adapter.deleteFile = remove
    const restarted = new WorkspaceRepository(adapter, async () =>
      path.join(root, "recovery")
    )
    await expect(restarted.read(workspace)).rejects.toThrow(
      "WORKSPACE_RECOVERY_REQUIRED"
    )
    await restarted.recover(workspace)
    expect(await restarted.scan(workspace)).toEqual(preview.before)
  })
  it("migrates GraphQL, scripts and collection variable declarations without sharing local values", async () => {
    const { getDefaultGQLRequest } = await import("~/helpers/graphql/default")
    const meta = {
      name: "GraphQL",
      _ref_id: "gql-collection",
      variables: [
        {
          id: "collection-variable",
          key: "token",
          secret: true,
          initialValue: "private-initial",
          currentValue: "private-current",
        },
      ],
    }
    await adapter.writeFileAtomic(
      path.join(workspace, "graphql-collections/API/_collection.json"),
      JSON.stringify(meta)
    )
    await adapter.writeFileAtomic(
      path.join(workspace, "graphql-collections/API/requests/query.json"),
      JSON.stringify({ ...getDefaultGQLRequest(), _ref_id: "gql-request" })
    )
    const preview = await repo.previewMigration(workspace, "Personal")
    expect(JSON.stringify(preview.after)).not.toContain("private-initial")
    expect(JSON.stringify(preview.after)).not.toContain("private-current")
    const applied = vi.fn(async () => {})
    await repo.migrate(preview, {
      snapshot: () => ({}),
      apply: applied,
      restore: async () => {},
    })
    expect(
      applied.mock.calls[0][0].collections.graphql[0].variables[0].initialValue
    ).toBe("private-initial")
    const read = await repo.read(workspace)
    expect(read.collections.graphql[0].requests[0]._ref_id).toBe("gql-request")
    expect(read.collections.graphql[0].variables[0]).toMatchObject({
      id: "collection-variable",
      secret: true,
      initialValue: "",
      currentValue: "",
    })
    await repo.saveCollections(workspace, read.collections)
    expect(
      decodeWorkspace(await repo.scan(workspace)).snapshot.collections
        .graphql[0].requests[0]
    ).toEqual(read.collections.graphql[0].requests[0])
  })
  it("rejects empty manifests and nested unknown domain fields", async () => {
    const old = await migrated(),
      tree = await repo.scan(workspace)
    await adapter.writeFileAtomic(
      path.join(workspace, "auk-workspace.json"),
      ""
    )
    await expect(
      repo.saveCollections(workspace, old.snapshot.collections)
    ).rejects.toThrow()
    await install(tree)
    const request = [...old.index.values()].find((x) => x.document.protocol)!
    const doc = JSON.parse(tree[request.path])
    doc.definition.auth.misspelled = true
    tree[request.path] = canonicalJSON(doc)
    expect(() => decodeWorkspace(tree)).toThrow(
      "WORKSPACE_UNKNOWN_REQUEST_FIELD"
    )
  })

  it("invalid secret payload cannot enter a shared v2 environment", async () => {
    const old = await migrated(),
      tree = await repo.scan(workspace),
      entry = old.index.get(old.snapshot.environments[0].id)!
    const doc = JSON.parse(tree[entry.path])
    doc.variables[1].value = "actual-secret"
    tree[entry.path] = JSON.stringify(doc)
    expect(() => decodeWorkspace(tree)).toThrow("WORKSPACE_INVALID_FILE")
  })
  it("encodes identical definitions deterministically regardless of object key insertion order", async () => {
    const old = await migrated()
    expect(encodeWorkspace(old.snapshot, old.manifest, old.index)).toEqual(
      await repo.scan(workspace)
    )
    expect(canonicalJSON({ b: 1, a: { d: 2, c: 3 } })).toBe(
      canonicalJSON({ a: { c: 3, d: 2 }, b: 1 })
    )
  })
})

describe("execution configuration boundary", () => {
  const definition = {
    v: 2 as const,
    id: "env",
    name: "Environment",
    variables: [
      {
        id: "one",
        key: "token",
        secret: true,
        initialValue: "",
        currentValue: "",
      },
      {
        id: "two",
        key: "url",
        secret: false,
        initialValue: "shared",
        currentValue: "shared",
      },
    ],
  }
  it("resolves by instance and stable ID, keeps shared definition unchanged and supports a replacement provider", () => {
    const before = canonicalJSON(definition),
      calls: unknown[] = []
    const provider = {
      resolve: (r: any) => {
        calls.push(r)
        return { currentValue: `secret-${r.instanceId}` }
      },
    }
    const first = resolveExecutionEnvironment(definition, "A", provider, {
      resolve: () => "local-A",
    })
    const reordered = {
      ...definition,
      variables: [
        definition.variables[1],
        { ...definition.variables[0], key: "renamed" },
      ],
    }
    const second = resolveExecutionEnvironment(reordered, "B", provider, {
      resolve: () => "local-B",
    })
    expect(first.variables[0].currentValue).toBe("secret-A")
    expect(second.variables[1].currentValue).toBe("secret-B")
    expect((calls[1] as any).variableId).toBe("one")
    expect(canonicalJSON(definition)).toBe(before)
  })
  it("resolves REST and GraphQL request fields into a detached execution result", () => {
    const request = {
      url: "<<url>>",
      headers: [{ value: "Bearer <<token>>" }],
      query: "query { user }",
    }
    const variables = resolveExecutionEnvironment(
      definition,
      "A",
      { resolve: () => ({ currentValue: "private" }) },
      { resolve: () => "https://local.test" }
    ).variables
    const result = resolveExecutionRequest(request, variables)
    expect(result.url).toBe("https://local.test")
    expect(result.headers[0].value).toBe("Bearer private")
    expect(request.headers[0].value).toBe("Bearer <<token>>")
  })

  it("missing credentials fail with identity only, never resolved secret values", () => {
    expect(() =>
      resolveExecutionEnvironment(
        definition,
        "A",
        { resolve: () => undefined },
        { resolve: () => undefined }
      )
    ).toThrow("WORKSPACE_SECRET_MISSING: env/one")
  })
})

describe("whole-plan review regressions", () => {
  it("rejects case-colliding managed file paths before applying data", async () => {
    const current = await migrated()
    const tree = await repo.scan(workspace)
    const file = [...current.index.values()].find((item) =>
      item.path.includes("/requests/")
    )!.path
    tree[file.replace("/requests/", "/REQUESTS/")] = tree[file]
    expect(() => decodeWorkspace(tree)).toThrow("WORKSPACE_PATH_COLLISION")
  })

  it("rolls back a failed legacy batch without implicit migration", async () => {
    const note = path.join(workspace, "collections/Users/README.txt")
    await fs.writeFile(note, "Keep this external note")
    const before = await repo.scan(workspace)
    const snapshot = await repo.read(workspace)
    snapshot.collections.rest[0].name = "Renamed legacy"
    const write = adapter.writeFileAtomic
    let failed = false
    adapter.writeFileAtomic = async (p, v) => {
      if (p.startsWith(workspace) && !failed) {
        failed = true
        throw new Error("legacy disk failure")
      }
      return write(p, v)
    }
    await expect(
      repo.saveCollections(workspace, snapshot.collections)
    ).rejects.toThrow("legacy disk failure")
    expect(await repo.scan(workspace)).toEqual(before)
    adapter.writeFileAtomic = write
    await repo.saveCollections(workspace, snapshot.collections)
    const renamed = (await repo.read(workspace)).collections.rest
    expect(renamed).toHaveLength(snapshot.collections.rest.length)
    expect(renamed[0].name).toBe("Renamed legacy")
    expect(await fs.readFile(note, "utf8")).toBe("Keep this external note")
    expect(
      await adapter.fileExists(path.join(workspace, "auk-workspace.json"))
    ).toBe(false)
  })
})

it("refuses desktop repository traversal through managed symlinks", async () => {
  await migrated()
  const outside = path.join(root, "outside.json")
  await fs.writeFile(outside, "unrelated private data")
  await fs.symlink(outside, path.join(workspace, "environments", "linked.json"))
  await expect(repo.read(workspace)).rejects.toThrow("WORKSPACE_SYMLINK")
  await expect(repo.saveEnvironments(workspace, [])).rejects.toThrow(
    "WORKSPACE_SYMLINK"
  )
  expect(await fs.readFile(outside, "utf8")).toBe("unrelated private data")
})

it("does not recreate an externally deleted unchanged file during recovery", async () => {
  await migrated()
  const before = await repo.scan(workspace)
  const recovery = path.join(
    root,
    "recovery",
    (await fs.readdir(path.join(root, "recovery")))[0]
  )
  await fs.writeFile(
    path.join(recovery, "pending.json"),
    JSON.stringify({
      version: 1,
      workspace,
      before,
      after: before,
      backup: "unused",
    })
  )
  await fs.unlink(path.join(workspace, "auk-workspace.json"))
  await expect(repo.recover(workspace)).rejects.toThrow(
    "WORKSPACE_RECOVERY_EXTERNAL_EDIT"
  )
  expect(
    await adapter.fileExists(path.join(workspace, "auk-workspace.json"))
  ).toBe(false)
})

describe("phase one initialization and backups", () => {
  it("initializes a blank v2 workspace and refuses to replace managed data", async () => {
    const empty = path.join(root, "empty")
    await fs.mkdir(empty)
    await repo.initializeBlank(empty, "New")
    const first = await repo.scan(empty)
    expect(decodeWorkspace(first).manifest.name).toBe("New")
    await expect(repo.initializeBlank(empty, "Other")).rejects.toThrow(
      "WORKSPACE_EXTERNAL_EDIT"
    )
    expect(await repo.scan(empty)).toEqual(first)
  })
  it("previews and restores managed files while preserving Git and extra files", async () => {
    const before = await repo.scan(workspace)
    const preview = await repo.previewMigration(workspace, "Personal")
    const backup = await repo.migrate(preview)
    await fs.writeFile(path.join(workspace, "README.md"), "keep")
    expect(
      (await repo.listBackups(workspace)).find(
        (b) => b.id === path.basename(backup!)
      )
    ).toMatchObject({ source: "migration", format: "legacy" })
    const restore = await repo.previewRestore(workspace, path.basename(backup!))
    expect(restore.deleted).toContain("auk-workspace.json")
    await repo.restoreBackup(workspace, restore)
    expect(await repo.scan(workspace)).toEqual(before)
    expect(
      (await repo.listBackups(workspace)).some(
        (b) => b.source === "restore" && b.format === "v2"
      )
    ).toBe(true)
    expect(await fs.readFile(path.join(workspace, "README.md"), "utf8")).toBe(
      "keep"
    )
  })
  it("refuses stale restore previews and corrupt backup paths", async () => {
    const backup = await repo.migrate(
      await repo.previewMigration(workspace, "Personal")
    )
    const preview = await repo.previewRestore(workspace, path.basename(backup!))
    await fs.writeFile(path.join(workspace, "auk-workspace.json"), "{}")
    await expect(repo.restoreBackup(workspace, preview)).rejects.toThrow(
      "WORKSPACE_EXTERNAL_EDIT"
    )
    await expect(
      repo.previewRestore(workspace, "../pending.json")
    ).rejects.toThrow("WORKSPACE_INVALID_BACKUP")
  })
  it("retention protects pinned and pending records", async () => {
    const backup = await repo.migrate(
      await repo.previewMigration(workspace, "Personal")
    )
    const id = path.basename(backup!)
    await repo.pinBackup(workspace, id, true)
    await repo.pruneBackups(workspace, undefined, Date.now() + 40 * 86400000)
    expect(
      (await repo.listBackups(workspace)).find((item) => item.id === id)?.pinned
    ).toBe(true)
    await repo.pinBackup(workspace, id, false)
    await fs.writeFile(path.join(path.dirname(backup!), "pending.json"), "{}")
    await expect(repo.deleteBackup(workspace, id)).rejects.toThrow(
      "WORKSPACE_RECOVERY_REQUIRED"
    )
    await fs.unlink(path.join(path.dirname(backup!), "pending.json"))
    await repo.pruneBackups(workspace, undefined, Date.now() + 40 * 86400000)
    expect(await repo.listBackups(workspace)).toEqual([])
  })
  it("keeps corrupt backups visible and unavailable for restoration", async () => {
    const backup = await repo.migrate(
      await repo.previewMigration(workspace, "Personal")
    )
    await fs.writeFile(backup!, "invalid")
    expect((await repo.listBackups(workspace))[0].valid).toBe(false)
    await expect(
      repo.previewRestore(workspace, path.basename(backup!))
    ).rejects.toThrow()
    await repo.pruneBackups(workspace, undefined, Date.now() + 40 * 86400000)
    expect((await repo.listBackups(workspace)).length).toBe(1)
  })
})

it("rolls a failed restore back to the complete pre-restore workspace", async () => {
  const backup = await repo.migrate(
    await repo.previewMigration(workspace, "Personal")
  )
  const preview = await repo.previewRestore(workspace, path.basename(backup!))
  const original = await repo.scan(workspace)
  const write = adapter.writeFileAtomic.bind(adapter)
  let writes = 0
  vi.spyOn(adapter, "writeFileAtomic").mockImplementation(
    async (file, data) => {
      if (file.startsWith(workspace + path.sep) && ++writes === 2)
        throw new Error("injected restore failure")
      await write(file, data)
    }
  )
  await expect(repo.restoreBackup(workspace, preview)).rejects.toThrow(
    "injected restore failure"
  )
  expect(await repo.scan(workspace)).toEqual(original)
})

it("limits ordinary dated backups to thirty while retaining the current safety copy", async () => {
  const backup = await repo.migrate(
    await repo.previewMigration(workspace, "Personal")
  )
  const raw = await fs.readFile(backup!, "utf8"),
    directory = path.dirname(backup!)
  for (let i = 0; i < 35; i++) {
    const file = path.join(directory, `backup-retention-${i}.json`)
    await fs.writeFile(file, raw)
    await fs.writeFile(
      file + ".meta",
      JSON.stringify({
        updated: new Date(Date.now() - (i + 1) * 1000).toISOString(),
        pinned: false,
      })
    )
  }
  await repo.pruneBackups(workspace, path.basename(backup!))
  const remaining = await repo.listBackups(workspace)
  expect(remaining.length).toBe(30)
  expect(remaining.some((item) => item.id === path.basename(backup!))).toBe(
    true
  )
})

it("cleans failed staging without rolling back unrelated live edits", async () => {
  const preview = await repo.previewMigration(workspace, "Personal")
  const write = adapter.writeFileAtomic.bind(adapter)
  let stage: string | undefined
  adapter.writeFileAtomic = async (p, content) => {
    const part = p
      .split(path.sep)
      .find((segment) => segment.startsWith("stage-"))
    if (part) {
      stage = path.join(p.slice(0, p.indexOf(part)), part)
      await fs.mkdir(stage, { recursive: true })
      await fs.writeFile(path.join(workspace, "README.md"), "external edit")
      throw new Error("STAGING_WRITE_FAILED")
    }
    return write(p, content)
  }
  await expect(repo.migrate(preview)).rejects.toThrow("STAGING_WRITE_FAILED")
  expect(await exists(stage!, true)).toBe(false)
  expect(await repo.scan(workspace)).toEqual(preview.before)
  expect(await fs.readFile(path.join(workspace, "README.md"), "utf8")).toBe(
    "external edit"
  )
})
