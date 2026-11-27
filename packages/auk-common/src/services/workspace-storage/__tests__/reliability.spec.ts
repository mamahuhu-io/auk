import { afterEach, describe, expect, it, vi } from "vitest"
import { WorkspaceDataSession, sessionRecovery } from "../data-session"
import {
  localSavePhase,
  saveStates,
  syncPhase,
  describeWorkspaceError,
  waitForPersistence,
} from "../reliability"
import { DraftStore } from "../drafts"
import type { FileSystemOps } from "../types"

afterEach(() => {
  vi.useRealTimers()
  sessionRecovery.clear()
  Object.keys(saveStates).forEach((key) => delete saveStates[key])
})
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
function draftStore() {
  const files = new Map<string, string>()
  const fs = {
    joinPath: (...p: string[]) => p.join("/"),
    fileExists: async (p: string) => files.has(p),
    readFile: async (p: string) => files.get(p)!,
    createDir: async () => {},
    writeFileAtomic: vi.fn(async (p: string, value: string) => {
      files.set(p, value)
    }),
    deleteFile: async (p: string) => {
      files.delete(p)
    },
  } as unknown as FileSystemOps
  return { store: new DraftStore(fs, async () => "/app/drafts"), fs, files }
}
describe("personal reliability", () => {
  it("keeps drafts isolated by instance and serializes write/delete", async () => {
    const { store, files } = draftStore()
    await Promise.all([
      store.write("a", "/ws", "git:file", { base: "b", local: "one" }),
      store.write("a", "/ws", "git:file", { base: "b", local: "two" }),
    ])
    expect((await store.read("a", "/ws", "git:file"))?.local).toBe("two")
    expect(await store.read("b", "/ws", "git:file")).toBeUndefined()
    await store.write("a", "/ws", "git:file")
    expect(files.size).toBe(0)
  })
  it("rejects corrupt drafts instead of silently dropping them", async () => {
    const { store, files } = draftStore()
    await store.write("a", "/ws", "collections", { base: [], local: [] })
    files.set([...files.keys()][0], "{}")
    await expect(store.read("a", "/ws", "collections")).rejects.toThrow(
      "WORKSPACE_INVALID_DRAFT"
    )
  })
  it("reports failed draft writes and allows retry", async () => {
    const { store, fs } = draftStore()
    vi.mocked(fs.writeFileAtomic).mockRejectedValueOnce(new Error("disk"))
    await expect(
      store.write("a", "/ws", "collections", { base: [], local: [] })
    ).rejects.toThrow("disk")
    await store.write("a", "/ws", "collections", { base: [], local: [1] })
    await waitForPersistence()
    expect((await store.read("a", "/ws", "collections"))?.local).toEqual([1])
  })
  it("cleans a reverted edit without rewriting disk or leaving a pending state", async () => {
    const { store } = draftStore()
    const write = vi.fn(async () => {})
    const session = new WorkspaceDataSession(
      "collections",
      async () => ({ a: 0 }),
      write,
      () => {},
      {
        read: (p) => store.read("a", p, "collections"),
        write: (p, data) => store.write("a", p, "collections", data),
      }
    )
    await session.activate("/ws")
    session.changed({ a: 1 })
    session.changed({ a: 0 })
    await waitForPersistence()
    await session.flush("/ws")
    expect(localSavePhase("/ws")).toBe("saved")
    expect(await store.read("a", "/ws", "collections")).toBeUndefined()
    expect(write).not.toHaveBeenCalled()
    session.dispose()
  })
  it("preserves edits made while cleaning an unchanged snapshot", async () => {
    let release!: () => void
    let clearing = false
    const session = new WorkspaceDataSession(
      "collections",
      async () => ({ a: 0 }),
      async () => {},
      () => {},
      {
        read: async () => undefined,
        write: async (_p, data) => {
          if (!data && clearing)
            await new Promise<void>((done) => {
              release = done
            })
        },
      }
    )
    await session.activate("/ws")
    clearing = true
    const task = session.flush("/ws")
    session.changed({ a: 1 })
    release()
    await task
    expect(localSavePhase("/ws")).toBe("pending")
    expect(sessionRecovery.get("/ws:collections")?.snapshot()).toMatchObject({
      local: { a: 1 },
    })
    session.dispose()
  })
  it("does not mark later edits saved after a slow write", async () => {
    vi.useFakeTimers()
    let disk = { a: 0, b: 0 }
    const gate = deferred()
    const session = new WorkspaceDataSession(
      "collections",
      async () => disk,
      async (dataPath, value) => {
        void dataPath
        await gate.promise
        disk = value
      },
      () => {}
    )
    await session.activate("/ws")
    session.changed({ a: 1, b: 0 })
    const saving = session.flush("/ws")
    await Promise.resolve()
    session.changed({ a: 1, b: 2 })
    gate.resolve()
    await saving
    expect(localSavePhase("/ws")).toBe("pending")
    await session.flush("/ws")
    expect(localSavePhase("/ws")).toBe("saved")
    expect(disk).toEqual({ a: 1, b: 2 })
    session.dispose()
  })
  it("recovers persisted local edits in a new session", async () => {
    vi.useFakeTimers()
    const { store } = draftStore(),
      disk = { a: 0 }
    const drafts = {
      read: <T>(p: string) => store.read<T>("a", p, "collections"),
      write: <T>(p: string, data?: { base: T; local: T }) =>
        store.write("a", p, "collections", data),
    }
    const first = new WorkspaceDataSession(
      "collections",
      async () => disk,
      async () => {},
      () => {},
      drafts
    )
    await first.activate("/ws")
    first.changed({ a: 1 })
    await waitForPersistence()
    first.dispose()
    let recovered: unknown
    const second = new WorkspaceDataSession(
      "collections",
      async () => disk,
      async () => {},
      (value) => {
        recovered = value
      },
      drafts
    )
    await second.activate("/ws")
    expect(recovered).toEqual({ a: 1 })
    second.dispose()
  })
  it("retains a conflicted draft for export without overwriting disk", async () => {
    vi.useFakeTimers()
    const { store } = draftStore()
    await store.write("a", "/ws", "collections", {
      base: { a: 0 },
      local: { a: 1 },
    })
    const write = vi.fn()
    const session = new WorkspaceDataSession(
      "collections",
      async () => ({ a: 2 }),
      write,
      () => {},
      {
        read: <T>(p: string) => store.read<T>("a", p, "collections"),
        write: <T>(p: string, data?: { base: T; local: T }) =>
          store.write("a", p, "collections", data),
      }
    )
    await expect(session.activate("/ws")).rejects.toThrow()
    expect(write).not.toHaveBeenCalled()
    expect(sessionRecovery.get("/ws:collections")?.snapshot()).toEqual({
      base: { a: 0 },
      local: { a: 1 },
    })
    session.dispose()
  })
  it("distinguishes pending upload and fresh local edits from historical sync success", () => {
    const base = {
      enabled: true,
      error: null,
      conflicts: false,
      busy: false,
      changes: false,
      checked: true,
    }
    expect(syncPhase({ ...base, changes: true })).toBe("changes")
    expect(syncPhase({ ...base, pendingPush: true })).toBe("pending_push")
    expect(syncPhase(base)).toBe("synced")
    expect(syncPhase({ ...base, busy: true })).toBe("syncing")
  })
  it("maps recovery actions without echoing sensitive error details", () => {
    expect(describeWorkspaceError("401 token=secret")).toEqual({
      category: "auth",
      action: "auth",
    })
    expect(describeWorkspaceError("WORKSPACE_EDIT_CONFLICT").action).toBe(
      "local"
    )
    expect(describeWorkspaceError("WORKSPACE_INVALID_DRAFT").action).toBe(
      "reload"
    )
  })
})

vi.mock("~/kernel/store", () => ({
  Store: { set: vi.fn(async () => ({ _tag: "Right", right: undefined })) },
}))
vi.mock("~/store/workspace", () => ({
  useWorkspaceStore: () => ({
    currentWorkspace: { value: { id: "a", path: "/ws" } },
    workspaces: { value: [{ id: "a", path: "/ws" }] },
  }),
}))

describe("local values and close barriers", () => {
  it("reports local-value failure, retries and preserves the newest queued dictionary", async () => {
    const { Store } = await import("~/kernel/store")
    const { persistLocalValues, retryLocalValues } =
      await import("../local-writes")
    vi.mocked(Store.set).mockResolvedValueOnce({
      _tag: "Left",
      left: "disk",
    } as any)
    await persistLocalValues("test", "secrets", { a: "old" })
    expect(localSavePhase("/ws")).toBe("failed")
    await retryLocalValues("/ws")
    expect(localSavePhase("/ws")).toBe("saved")
    const gate = deferred()
    vi.mocked(Store.set).mockImplementationOnce(async () => {
      await gate.promise
      return { _tag: "Right", right: undefined }
    })
    const first = persistLocalValues("test", "secrets", { a: "one" })
    const second = persistLocalValues("test", "secrets", { a: "two" })
    gate.resolve()
    await Promise.all([first, second])
    expect(vi.mocked(Store.set).mock.calls.at(-1)?.[2]).toEqual({ a: "two" })
  })
  it("close waits for draft persistence and refuses a failed save", async () => {
    const { prepareWorkspaceClose } = await import("../close-guard")
    const { trackPersistence } = await import("../reliability")
    const gate = deferred()
    trackPersistence(gate.promise)
    let closed = false
    const closing = prepareWorkspaceClose().then(() => {
      closed = true
    })
    await Promise.resolve()
    expect(closed).toBe(false)
    gate.resolve()
    await closing
    saveStates["/ws:collections"] = "failed"
    await expect(prepareWorkspaceClose()).rejects.toThrow(
      "WORKSPACE_SAVE_FAILED"
    )
  })
  it("checkpoint saves healthy participants while retaining protected conflicts", async () => {
    const { WorkspaceRuntime } = await import("../runtime")
    const runtime = new WorkspaceRuntime(),
      blocked = vi.fn(),
      healthy = vi.fn(async () => {})
    runtime.register("blocked", {
      isBlocked: () => true,
      flush: blocked,
      prepare: async () => () => () => {},
    })
    runtime.register("healthy", {
      flush: healthy,
      prepare: async () => () => () => {},
    })
    await runtime.checkpoint("/ws")
    expect(blocked).not.toHaveBeenCalled()
    expect(healthy).toHaveBeenCalledWith("/ws")
  })
})
