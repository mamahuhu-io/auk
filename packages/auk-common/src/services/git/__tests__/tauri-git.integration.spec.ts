import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { tmpdir } from "node:os"
import { execFileSync, spawn } from "node:child_process"
import { EventEmitter } from "node:events"

// Real Git subprocesses use the same budget as the workspace coverage suite.
vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 })

vi.mock("~/platform/desktop/tauri", () => ({
  pathAPI: { join: path.join, dirname: path.dirname, basename: path.basename },
  fsAPI: {
    exists: async (p: string) => {
      try {
        await fs.access(p)
        return true
      } catch {
        return false
      }
    },
    readTextFile: (p: string) => fs.readFile(p, "utf8"),
    writeTextFile: fs.writeFile,
    stat: async (p: string) => {
      const info = await fs.stat(p)
      return { isDirectory: info.isDirectory() }
    },
  },
  shellAPI: {
    createCommand: (_command: string, args: string[], options?: any) => {
      const events = new EventEmitter(),
        stdout = new EventEmitter(),
        stderr = new EventEmitter()
      return {
        on: events.on.bind(events),
        stdout,
        stderr,
        spawn: async () => {
          const child = spawn("git", args, {
            cwd: options?.cwd,
            env: {
              ...process.env,
              GIT_AUTHOR_NAME: "Auk Test",
              GIT_AUTHOR_EMAIL: "auk@example.test",
              GIT_COMMITTER_NAME: "Auk Test",
              GIT_COMMITTER_EMAIL: "auk@example.test",
              ...options?.env,
            },
          })
          child.stdout.on("data", (chunk) =>
            stdout.emit("data", chunk.toString().trimEnd())
          )
          child.stderr.on("data", (chunk) =>
            stderr.emit("data", chunk.toString().trimEnd())
          )
          child.on("close", (code) => events.emit("close", { code }))
          child.on("error", (error) => events.emit("error", error))
          return {
            kill: async () => {
              child.kill()
            },
          }
        },
      }
    },
  },
}))
vi.mock("../oauth-auth", () => ({ getValidAccessToken: vi.fn() }))

let root: string, remote: string, a: string, b: string
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Auk Test",
      GIT_AUTHOR_EMAIL: "auk@example.test",
      GIT_COMMITTER_NAME: "Auk Test",
      GIT_COMMITTER_EMAIL: "auk@example.test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim()

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), "auk-batch-a-git-"))
  remote = path.join(root, "remote.git")
  a = path.join(root, "a")
  b = path.join(root, "b")
  git(root, "init", "--bare", "--initial-branch=main", remote)
  git(root, "clone", remote, a)
  await fs.writeFile(path.join(a, "request.json"), '{"name":"initial"}\n')
  git(a, "add", ".")
  git(a, "commit", "-m", "initial")
  git(a, "push", "-u", "origin", "main")
  git(root, "clone", remote, b)
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe("Git adapter using two real local clones", () => {
  it("detects rebase changes using HEAD instead of human-readable output", async () => {
    const { TauriGitService } = await import("../tauri-git")
    const service = new TauriGitService()
    await fs.writeFile(path.join(a, "remote.json"), "remote")
    git(a, "add", ".")
    git(a, "commit", "-m", "remote")
    git(a, "push")
    await fs.writeFile(path.join(b, "local.json"), "local")
    git(b, "add", ".")
    git(b, "commit", "-m", "local")
    const result = await service.pull(b)
    expect(result).toMatchObject({
      success: true,
      pulled: 1,
      worktreeChanged: true,
    })
    expect(await fs.readFile(path.join(b, "remote.json"), "utf8")).toBe(
      "remote"
    )
    expect(await fs.readFile(path.join(b, "local.json"), "utf8")).toBe("local")
  })

  it("pulling a branch absent remotely never pushes it", async () => {
    const { TauriGitService } = await import("../tauri-git")
    git(b, "checkout", "-b", "private")
    expect((await new TauriGitService().pull(b)).success).toBe(true)
    expect(git(root, "ls-remote", "--heads", remote, "private")).toBe("")
  })

  it("keeps the successful pull result when push is rejected", async () => {
    const { TauriGitService } = await import("../tauri-git")
    await fs.writeFile(path.join(a, "remote.json"), "remote")
    git(a, "add", ".")
    git(a, "commit", "-m", "remote")
    git(a, "push")
    await fs.writeFile(path.join(b, "local.json"), "local")
    git(remote, "config", "core.hooksPath", path.join(remote, "hooks"))
    const hook = path.join(remote, "hooks", "pre-receive")
    await fs.writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 })
    const result = await new TauriGitService().sync(b)
    expect(result).toMatchObject({
      success: false,
      pulled: 1,
      worktreeChanged: true,
    })
    expect(await fs.readFile(path.join(b, "remote.json"), "utf8")).toBe(
      "remote"
    )
  })

  it("retains the initial marker across instances and backs up before remote replacement", async () => {
    const { TauriGitService } = await import("../tauri-git")
    const local = path.join(root, "initial")
    await fs.mkdir(local)
    await fs.writeFile(path.join(local, "request.json"), "local-only")
    await fs.writeFile(path.join(local, ".gitignore"), "private/\n")
    const service = new TauriGitService()
    await service.init(local, "main")
    expect(await new TauriGitService().isInitialSyncPending(local)).toBe(true)
    expect(await fs.readFile(path.join(local, ".gitignore"), "utf8")).toContain(
      "private/"
    )
    await service.setRemote(local, "origin", remote)
    await service.fetch(local)
    await service.resetToRemoteBranch(local, "main")
    const backup = git(
      local,
      "for-each-ref",
      "--format=%(refname)",
      "refs/auk/backups"
    )
    expect(git(local, "show", `${backup}:request.json`)).toBe("local-only")
    expect(
      await fs.readFile(path.join(local, "request.json"), "utf8")
    ).toContain("initial")
    await service.completeInitialSync(local)
    expect(await new TauriGitService().isInitialSyncPending(local)).toBe(false)
  })
})

/** Full v2 files + the production repository + real Git transport (isolated bare remote). */
async function v2Pair() {
  const { WorkspaceRepository } =
    await import("../../workspace-storage/repository")
  const { TauriGitService } = await import("../tauri-git")
  const exists = async (p: string, directory: boolean) => {
    try {
      const stat = await fs.stat(p)
      return directory ? stat.isDirectory() : stat.isFile()
    } catch (error: any) {
      if (error.code === "ENOENT") return false
      throw error
    }
  }
  const write = async (p: string, content: string) => {
    await fs.mkdir(path.dirname(p), { recursive: true })
    await fs.writeFile(p + ".tmp", content)
    await fs.rename(p + ".tmp", p)
  }
  const repo = new WorkspaceRepository(
    {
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
    },
    async () => path.join(root, "local-recovery")
  )
  const service = new TauriGitService()
  await fs.cp(path.resolve("../../examples/workspace-v2"), a, {
    recursive: true,
  })
  expect(
    (
      await service.sync(a, undefined, async () => {
        await repo.read(a)
      })
    ).success
  ).toBe(true)
  expect((await service.pull(b)).success).toBe(true)
  const sync = (dir: string) =>
    service.sync(dir, undefined, async () => {
      await repo.read(dir)
    })
  const edit = async (dir: string, index: number, endpoint: string) => {
    const data = await repo.read(dir)
    data.collections.rest[0].requests[index].endpoint = endpoint
    await repo.saveCollections(dir, data.collections)
  }
  return { repo, service, sync, edit }
}

describe("personal v2 Git workflow", () => {
  it("alternates edits between real clones, merges independent requests and keeps no-op saves clean", async () => {
    const { repo, service, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/a")
    await edit(b, 1, "https://example.test/b")
    expect((await sync(a)).success).toBe(true)
    expect((await sync(b)).success).toBe(true)
    expect((await sync(a)).success).toBe(true)
    const snapshot = await repo.read(a)
    expect(snapshot).toEqual(await repo.read(b))
    expect(
      snapshot.collections.rest[0].requests.map((r) => r.endpoint)
    ).toEqual(["https://example.test/a", "https://example.test/b"])
    expect(await service.getHead(a)).toBe(await service.getHead(b))
    await repo.saveCollections(a, snapshot.collections)
    await repo.saveEnvironments(a, snapshot.environments)
    expect(git(a, "status", "--porcelain")).toBe("")
    const { inspectWorkspace } =
      await import("../../../../scripts/workspace-tool")
    expect((await inspectWorkspace(a, true)).unformatted).toEqual([])
  })

  it("keeps conflict state until explicit resolution and continues safely", async () => {
    const { repo, service, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/remote")
    await edit(b, 0, "https://example.test/local")
    expect((await sync(a)).success).toBe(true)
    const conflict = await sync(b)
    expect(conflict.success).toBe(false)
    expect(conflict.conflicts).toHaveLength(1)
    const head = await service.getHead(b)
    expect((await sync(b)).conflicts).toEqual(conflict.conflicts)
    expect(await service.getHead(b)).toBe(head)
    await service.resolveConflict(b, conflict.conflicts[0], "ours")
    await repo.read(b)
    await service.continueRebase(b)
    expect((await sync(b)).success).toBe(true)
    expect((await sync(a)).success).toBe(true)
    expect((await repo.read(a)).collections.rest[0].requests[0].endpoint).toBe(
      "https://example.test/local"
    )
  })

  it("can explicitly abort conflict and retry after offline failure without losing edits", async () => {
    const { repo, service, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/remote")
    await edit(b, 0, "https://example.test/local")
    await sync(a)
    expect((await sync(b)).conflicts).toHaveLength(1)
    await service.abortRebase(b)
    expect((await repo.read(b)).collections.rest[0].requests[0].endpoint).toBe(
      "https://example.test/local"
    )
    await service.setRemote(b, "origin", path.join(root, "offline.git"))
    const before = await service.getHead(b)
    expect((await sync(b)).success).toBe(false)
    expect(await service.getHead(b)).toBe(before)
    await service.setRemote(b, "origin", remote)
    const retry = await sync(b)
    expect(retry.conflicts).toHaveLength(1)
    await service.resolveConflict(b, retry.conflicts[0], "theirs")
    await service.continueRebase(b)
    expect((await sync(b)).success).toBe(true)
  })

  it("applies and validates pulled files even when publication fails, then retries", async () => {
    const { repo, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/remote")
    await sync(a)
    await edit(b, 1, "https://example.test/local")
    const hook = path.join(remote, "hooks/pre-receive")
    git(remote, "config", "core.hooksPath", path.join(remote, "hooks"))
    await fs.writeFile(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 })
    expect(await sync(b)).toMatchObject({
      success: false,
      pulled: 1,
      pendingPush: true,
    })
    expect((await repo.read(b)).collections.rest[0].requests[0].endpoint).toBe(
      "https://example.test/remote"
    )
    expect(git(b, "rev-list", "--count", "origin/main..HEAD")).toBe("1")
    await fs.unlink(hook)
    expect((await sync(b)).success).toBe(true)
    expect(git(b, "rev-parse", "HEAD")).toBe(git(remote, "rev-parse", "main"))
  })

  it("fetch changes refs only, and invalid remote data never causes a push", async () => {
    const { repo, service, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/new")
    await sync(a)
    const before = await repo.scan(b),
      head = await service.getHead(b)
    await service.fetch(b)
    expect(await repo.scan(b)).toEqual(before)
    expect(await service.getHead(b)).toBe(head)
    expect(git(b, "rev-parse", "origin/main")).not.toBe(head)
    const manifestPath = path.join(a, "auk-workspace.json")
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"))
    await fs.writeFile(
      manifestPath,
      JSON.stringify({ ...manifest, version: 999 })
    )
    git(a, "add", ".")
    git(a, "commit", "-m", "future protocol")
    git(a, "push")
    await edit(b, 1, "https://example.test/local")
    const remoteHead = git(remote, "rev-parse", "main")
    expect(await sync(b)).toMatchObject({
      success: false,
      error: expect.stringContaining("auk-workspace.json"),
    })
    expect(git(remote, "rev-parse", "main")).toBe(remoteHead)
    await expect(repo.read(b)).rejects.toThrow("WORKSPACE_INVALID_FILE")
  })

  it("clones and validates existing repositories and initializes an empty remote", async () => {
    const { repo, service } = await v2Pair()
    const clone = path.join(root, "new-clone")
    await service.clone(remote, clone)
    expect(await repo.read(clone)).toEqual(await repo.read(a))
    const empty = path.join(root, "empty.git"),
      local = path.join(root, "new-local")
    git(root, "init", "--bare", "--initial-branch=main", empty)
    await fs.cp(path.resolve("../../examples/workspace-v2"), local, {
      recursive: true,
    })
    await service.init(local, "main")
    await service.setRemote(local, "origin", empty)
    expect(
      (
        await service.sync(local, undefined, async () => {
          await repo.read(local)
        })
      ).success
    ).toBe(true)
    expect(git(empty, "rev-parse", "main")).toBe(await service.getHead(local))
  })
})

describe("conflict resolution edge cases", () => {
  it("rejects malformed custom JSON and path escapes without touching the conflict", async () => {
    const { service, sync, edit } = await v2Pair()
    await edit(a, 0, "https://example.test/remote")
    await edit(b, 0, "https://example.test/local")
    await sync(a)
    const result = await sync(b),
      file = result.conflicts[0]
    const before = await fs.readFile(path.join(b, file), "utf8")
    await expect(
      service.resolveConflictWithContent(b, file, "{invalid")
    ).rejects.toThrow("WORKSPACE_INVALID_FILE")
    await expect(
      service.resolveConflictWithContent(b, "../escape.json", "{}")
    ).rejects.toThrow("INVALID_CONFLICT_PATH")
    expect(await fs.readFile(path.join(b, file), "utf8")).toBe(before)
    expect(await service.getConflicts(b)).toContain(file)
  })

  it("resolves delete/modify by selecting the deleted side and validates references", async () => {
    const { repo, service, sync, edit } = await v2Pair()
    const remoteData = await repo.read(a)
    remoteData.collections.rest[0].requests.splice(0, 1)
    await repo.saveCollections(a, remoteData.collections)
    await edit(b, 0, "https://example.test/local")
    await sync(a)
    const result = await sync(b)
    expect(result.conflicts).toHaveLength(1)
    await service.resolveConflict(b, result.conflicts[0], "theirs")
    await repo.read(b)
    await service.continueRebase(b)
    expect((await sync(b)).success).toBe(true)
    expect((await repo.read(b)).collections.rest[0].requests).toHaveLength(1)
  })
})

it("reports offline fetch as failure instead of successful stale refs", async () => {
  const { TauriGitService } = await import("../tauri-git")
  const service = new TauriGitService()
  await service.setRemote(b, "origin", path.join(root, "unreachable.git"))
  await expect(service.fetch(b)).rejects.toThrow()
})
