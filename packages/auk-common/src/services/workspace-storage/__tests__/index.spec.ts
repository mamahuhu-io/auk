import { beforeEach, describe, expect, it, vi } from "vitest"
import * as E from "fp-ts/Either"
import type { FileSystemOps } from "../types"

function createFsMock(overrides?: Partial<FileSystemOps>) {
  const base: FileSystemOps = {
    readFile: vi.fn(async () => ""),
    writeFile: vi.fn(async () => {}),
    writeFileAtomic: vi.fn(async () => {}),
    deleteFile: vi.fn(async () => {}),
    fileExists: vi.fn(async () => true),
    rename: vi.fn(async () => {}),
    watch: vi.fn(async () => () => {}),
    readDir: vi.fn(async () => []),
    createDir: vi.fn(async () => {}),
    deleteDir: vi.fn(async () => {}),
    dirExists: vi.fn(async () => true),
    joinPath: vi.fn((...parts: string[]) => parts.join("/")),
    getBaseName: vi.fn((path: string) => path.split("/").pop() ?? ""),
    getDirName: vi.fn((path: string) => path.split("/").slice(0, -1).join("/")),
  }

  return {
    ...base,
    ...overrides,
  }
}

const baseWorkspace = {
  version: 1 as const,
  id: "ws-1",
  name: "Workspace 1",
  path: "/tmp/ws-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

async function setupWorkspaceStorageTest(args?: {
  storeGetResult?: E.Either<unknown, unknown>
  storeSetResult?: E.Either<unknown, void>
  fs?: FileSystemOps
}) {
  const Store = {
    init: vi.fn(async () => E.right(undefined)),
    get: vi.fn(async () => args?.storeGetResult ?? E.right(undefined)),
    set: vi.fn(async () => args?.storeSetResult ?? E.right(undefined)),
  }

  vi.doMock("~/kernel/store", () => ({ Store }))
  vi.doMock("../repository", () => ({
    WorkspaceRepository: class {
      initializeBlank = vi.fn(async () => {})
    },
  }))

  const module = await import("../index")
  const fs = args?.fs ?? createFsMock()
  const service = new module.WorkspaceStorageServiceImpl(fs)

  return { module, service, fs, Store }
}

describe("workspace storage service (P1)", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it("getWorkspaceList caches store result", async () => {
    const list = {
      version: 1 as const,
      currentWorkspaceId: "ws-1",
      workspaces: [baseWorkspace],
    }

    const { service, Store } = await setupWorkspaceStorageTest({
      storeGetResult: E.right(list),
    })

    const first = await service.getWorkspaceList()
    const second = await service.getWorkspaceList()

    expect(first).toEqual({
      ...list,
      workspaces: list.workspaces.map((workspace) => ({
        ...workspace,
        instanceId: workspace.id,
      })),
    })
    expect(second).toBe(first)
    expect(Store.get).toHaveBeenCalledTimes(1)
  })

  it("getWorkspaceList refuses invalid registry instead of replacing it with an empty list", async () => {
    const { service } = await setupWorkspaceStorageTest({
      storeGetResult: E.right({ version: 999 }),
    })

    await expect(service.getWorkspaceList()).rejects.toThrow(
      "WORKSPACE_REGISTRY_INVALID"
    )
  })

  it("createWorkspace creates dirs, .gitignore and sets current workspace", async () => {
    const fs = createFsMock({
      fileExists: vi.fn(async () => false),
    })
    const { service, Store } = await setupWorkspaceStorageTest({
      fs,
      storeGetResult: E.right({
        version: 1,
        currentWorkspaceId: undefined,
        workspaces: [],
      }),
    })

    const created = await service.createWorkspace("My WS", "/tmp/my-ws")

    expect(created.name).toBe("My WS")
    expect(fs.createDir).toHaveBeenCalledWith("/tmp/my-ws")
    expect(fs.createDir).toHaveBeenCalledWith("/tmp/my-ws/collections")
    expect(fs.createDir).toHaveBeenCalledWith("/tmp/my-ws/environments")

    const writeCall = (
      fs.writeFile as ReturnType<typeof vi.fn>
    ).mock.calls.find((x) => x[0] === "/tmp/my-ws/.gitignore")
    expect(writeCall).toBeTruthy()
    expect(writeCall?.[1]).toContain(
      "# --- AUK managed: workspace sync (start) ---"
    )
    expect(writeCall?.[1]).toContain("*.secret.json")

    expect(Store.set).toHaveBeenCalledTimes(1)
    const savedList = (Store.set as ReturnType<typeof vi.fn>).mock.calls[0][2]
    expect(savedList.currentWorkspaceId).toBe(created.id)
    expect(savedList.workspaces).toHaveLength(1)
  })

  it("createWorkspace merges managed rules into existing .gitignore", async () => {
    const existing = "node_modules/\n.env\n"
    const fs = createFsMock({
      fileExists: vi.fn(async () => true),
      readFile: vi.fn(async () => existing),
    })
    const { service } = await setupWorkspaceStorageTest({
      fs,
      storeGetResult: E.right({
        version: 1,
        currentWorkspaceId: undefined,
        workspaces: [],
      }),
    })

    await service.createWorkspace("My WS", "/tmp/my-ws")

    const writeCall = (
      fs.writeFile as ReturnType<typeof vi.fn>
    ).mock.calls.find((x) => x[0] === "/tmp/my-ws/.gitignore")
    expect(writeCall).toBeTruthy()
    expect(writeCall?.[1]).toContain("node_modules/")
    expect(writeCall?.[1]).toContain(".env")
    expect(writeCall?.[1]).toContain(
      "# --- AUK managed: workspace sync (start) ---"
    )
    expect(writeCall?.[1]).toContain(
      "# --- AUK managed: workspace sync (end) ---"
    )
  })

  it("createWorkspace updates existing managed .gitignore block instead of duplicating", async () => {
    const existing = `node_modules/
# --- AUK managed: workspace sync (start) ---
# old
*.tmp
# --- AUK managed: workspace sync (end) ---
`
    const fs = createFsMock({
      fileExists: vi.fn(async () => true),
      readFile: vi.fn(async () => existing),
    })
    const { service } = await setupWorkspaceStorageTest({
      fs,
      storeGetResult: E.right({
        version: 1,
        currentWorkspaceId: undefined,
        workspaces: [],
      }),
    })

    await service.createWorkspace("My WS", "/tmp/my-ws")

    const writeCall = (
      fs.writeFile as ReturnType<typeof vi.fn>
    ).mock.calls.find((x) => x[0] === "/tmp/my-ws/.gitignore")
    expect(writeCall).toBeTruthy()
    const content = String(writeCall?.[1])
    expect(
      content.match(/AUK managed: workspace sync \(start\)/g)?.length
    ).toBe(1)
    expect(content).toContain("*.secret.json")
    expect(content).not.toContain("*.tmp")
  })

  it("setCurrentWorkspace throws for missing workspace", async () => {
    const { service } = await setupWorkspaceStorageTest({
      storeGetResult: E.right({
        version: 1,
        currentWorkspaceId: "ws-1",
        workspaces: [baseWorkspace],
      }),
    })

    await expect(service.setCurrentWorkspace("ws-404")).rejects.toThrow(
      "Workspace not found: ws-404"
    )
  })

  it("deleteWorkspace updates current workspace when deleting active one", async () => {
    const list = {
      version: 1 as const,
      currentWorkspaceId: "ws-1",
      workspaces: [
        baseWorkspace,
        {
          ...baseWorkspace,
          id: "ws-2",
          name: "Workspace 2",
          path: "/tmp/ws-2",
        },
      ],
    }

    const { service, Store } = await setupWorkspaceStorageTest({
      storeGetResult: E.right(list),
    })

    await service.deleteWorkspace("ws-1")

    expect(Store.set).toHaveBeenCalledTimes(1)
    const savedList = (Store.set as ReturnType<typeof vi.fn>).mock.calls[0][2]
    expect(savedList.currentWorkspaceId).toBe("ws-2")
    expect(savedList.workspaces.map((w: { id: string }) => w.id)).toEqual([
      "ws-2",
    ])
  })
})

it("does not create a replacement registry when reading persisted workspaces fails", async () => {
  vi.resetModules()
  const { service, Store } = await setupWorkspaceStorageTest({
    storeGetResult: E.left("offline"),
  })
  await expect(service.getWorkspaceList()).rejects.toThrow(
    "WORKSPACE_REGISTRY_READ_FAILED"
  )
  expect(Store.set).not.toHaveBeenCalled()
})

it("retries registry initialization after failure", async () => {
  vi.resetModules()
  const { service, Store } = await setupWorkspaceStorageTest()
  Store.init.mockResolvedValueOnce(E.left("unavailable") as any)
  await expect(service.getWorkspaceList()).rejects.toThrow(
    "WORKSPACE_REGISTRY_INIT_FAILED"
  )
  expect((await service.getWorkspaceList()).workspaces).toEqual([])
  expect(Store.init).toHaveBeenCalledTimes(2)
})

it("rejects duplicate local instance identities before loading secret namespaces", async () => {
  vi.resetModules()
  const { service } = await setupWorkspaceStorageTest({
    storeGetResult: E.right({
      version: 1,
      workspaces: [
        { ...baseWorkspace, instanceId: "same" },
        { ...baseWorkspace, id: "ws-2", path: "/tmp/ws-2", instanceId: "same" },
      ],
    }),
  })
  await expect(service.getWorkspaceList()).rejects.toThrow(
    "WORKSPACE_REGISTRY_INVALID"
  )
})
