import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { TestContainer } from "dioc/testing"
import { Service } from "dioc"

const status = {
  branch: "main",
  ahead: 0,
  behind: 0,
  staged: [],
  modified: [],
  untracked: [],
  conflicted: [],
}
const ok = { success: true, pulled: 0, pushed: 0, conflicts: [] }
const workspace = (id = "a") => ({
  version: 1 as const,
  id,
  instanceId: id,
  path: `/tmp/${id}`,
  name: id,
  createdAt: "",
  updatedAt: "",
  git: {
    enabled: true,
    autoSync: false,
    remote: "https://example.test/repo",
    branch: "main",
    authMethod: "https" as const,
    token: `token-${id}`,
  },
})

async function setup() {
  const currentWorkspace = ref(workspace())
  const history = vi.fn()
  let pending = false
  const git = {
    isAvailable: vi.fn(async () => ({ available: true })),
    getHead: vi.fn(async () => "validated-head"),
    continueRebase: vi.fn(async () => {}),
    isRepo: vi.fn(async () => true),
    init: vi.fn(async () => {
      pending = true
    }),
    isInitialSyncPending: vi.fn(async () => pending),
    completeInitialSync: vi.fn(async () => {
      pending = false
    }),
    getRemote: vi.fn(async () => "origin"),
    setRemote: vi.fn(async () => {}),
    fetch: vi.fn(async () => {}),
    remoteBranchExists: vi.fn(async () => true),
    resetToRemoteBranch: vi.fn(async () => {}),
    status: vi.fn(async () => status),
    sync: vi.fn(async () => ({ ...ok })),
    pull: vi.fn(async () => ({ ...ok })),
    push: vi.fn(async () => ({ ...ok, pushed: 1 })),
    addAll: vi.fn(async () => {}),
    commit: vi.fn(async () => "commit"),
  }
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({ currentWorkspace, isInitialized: ref(true) }),
  }))
  vi.doMock("~/services/git/tauri-git", () => ({ getGitService: () => git }))
  vi.doMock("~/services/git/history-store", () => ({
    addSyncHistoryEntry: history,
  }))
  vi.doMock("~/composables/toast", () => ({
    useToast: () => ({ error: vi.fn() }),
  }))
  vi.doMock("~/modules/i18n", () => ({ getI18n: () => (key: string) => key }))
  vi.doMock("~/services/workspace-collections.service", () => ({
    WorkspaceCollectionsService: class extends Service {
      static readonly ID = "COLLECTIONS_TEST"
    },
  }))
  vi.doMock("~/services/workspace-environments.service", () => ({
    WorkspaceEnvironmentsService: class extends Service {
      static readonly ID = "ENVIRONMENTS_TEST"
    },
  }))
  const { workspaceRuntime } =
    await import("~/services/workspace-storage/runtime")
  const flush = vi.fn(async () => {})
  const apply = vi.fn()
  const prepare = vi.fn(async () => () => apply)
  workspaceRuntime.register("test", { flush, prepare })
  const { GitSyncManager } = await import("../sync-manager")
  const manager = new TestContainer().bind(GitSyncManager)
  return {
    manager,
    git,
    history,
    currentWorkspace,
    flush,
    prepare,
    apply,
    workspaceRuntime,
  }
}

describe("workspace-bound Git operations", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it("rejects disabled Git", async () => {
    const { manager, currentWorkspace, git } = await setup()
    currentWorkspace.value.git.enabled = false
    expect((await manager.sync()).error).toBe(
      "Git not enabled for this workspace"
    )
    expect(git.sync).not.toHaveBeenCalled()
  })

  it("flushes pending data before Git and releases the queue on failure", async () => {
    const { manager, git, flush, workspaceRuntime } = await setup()
    git.sync.mockImplementation(async () => {
      expect(flush).toHaveBeenCalledOnce()
      throw new Error("offline")
    })
    expect((await manager.sync()).error).toContain("offline")
    expect(manager.isSyncing.value).toBe(false)
    expect(workspaceRuntime.isPaused("/tmp/a")).toBe(false)
    await expect(
      workspaceRuntime.run("/tmp/a", async () => "available")
    ).resolves.toBe("available")
  })

  it("ask -> remote survives the repository already existing on the second call", async () => {
    const { manager, git } = await setup()
    git.isRepo.mockResolvedValueOnce(false)
    expect((await manager.sync({ initialStrategy: "ask" })).error).toBe(
      "INITIAL_SYNC_REQUIRED"
    )
    expect(git.resetToRemoteBranch).not.toHaveBeenCalled()
    const result = await manager.sync({ initialStrategy: "remote" })
    expect(result.success).toBe(true)
    expect(git.resetToRemoteBranch).toHaveBeenCalledWith("/tmp/a", "main", {
      type: "https",
      token: "token-a",
    })
    expect(git.completeInitialSync).toHaveBeenCalledOnce()
  })

  it("does not merge or push unrelated local data into a non-empty initial remote", async () => {
    const { manager, git } = await setup()
    git.isRepo.mockResolvedValueOnce(false)
    expect((await manager.sync({ initialStrategy: "local" })).error).toContain(
      "INITIAL_SYNC_LOCAL_REQUIRES_EMPTY_REMOTE"
    )
    expect(git.sync).not.toHaveBeenCalled()
  })

  it("reloads successful pull even when the later push fails", async () => {
    const { manager, git, apply } = await setup()
    git.sync.mockResolvedValue({
      ...ok,
      success: false,
      pulled: 1,
      error: "push rejected",
    } as any)
    const result = await manager.sync()
    expect(apply).toHaveBeenCalledOnce()
    expect(result.error).toBe("push rejected")
  })

  it("retains counts and reports data validation failure rather than sync success", async () => {
    const { manager, git, prepare } = await setup()
    git.sync.mockResolvedValue({ ...ok, pulled: 1 })
    prepare.mockRejectedValue(new Error("broken request.json"))
    expect(await manager.sync()).toMatchObject({
      success: false,
      pulled: 1,
      error: expect.stringContaining("broken request.json"),
    })
  })

  it("does not apply incomplete conflict data", async () => {
    const { manager, git, prepare } = await setup()
    git.sync.mockResolvedValue({
      ...ok,
      success: false,
      conflicts: ["request.json"],
    } as any)
    await manager.sync()
    expect(prepare).not.toHaveBeenCalled()
  })

  it("switching selection while A runs does not redirect credentials, history or status to B", async () => {
    const { manager, git, currentWorkspace, history } = await setup()
    let finish!: (value: typeof ok) => void
    let started!: () => void
    const entered = new Promise<void>((resolve) => {
      started = resolve
    })
    git.sync.mockImplementation(() => {
      started()
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    const running = manager.sync()
    await entered
    currentWorkspace.value = workspace("b")
    expect(manager.isSyncing.value).toBe(false)
    finish({ ...ok, pulled: 1 })
    await running
    expect(git.sync).toHaveBeenCalledWith(
      "/tmp/a",
      {
        type: "https",
        token: "token-a",
      },
      expect.any(Function)
    )
    expect(history).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "a" })
    )
    expect(manager.lastSyncResult.value).toBeNull()
    currentWorkspace.value = workspace("a")
    expect(manager.lastSyncResult.value?.pulled).toBe(1)
  })
})

describe("batch C synchronization boundaries", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })
  it("fetch never flushes, applies, commits or pushes", async () => {
    const { manager, git, flush, prepare } = await setup()
    const previousSyncTime = manager.lastSyncTime.value
    expect((await manager.fetch()).success).toBe(true)
    expect(manager.lastSyncTime.value).toBe(previousSyncTime)
    expect(git.fetch).toHaveBeenCalledOnce()
    expect(flush).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(git.commit).not.toHaveBeenCalled()
    expect(git.push).not.toHaveBeenCalled()
  })
  it("records the applied baseline and pending publication separately", async () => {
    const { manager, git, history } = await setup()
    git.pull.mockResolvedValue({ ...ok, pulled: 1 })
    expect(await manager.pull()).toMatchObject({
      dataApplied: true,
      appliedCommit: "validated-head",
    })
    expect(history).toHaveBeenLastCalledWith(
      expect.objectContaining({
        dataApplied: true,
        appliedCommit: "validated-head",
      })
    )
  })
  it("does not publish a malformed resolution or complete the rebase", async () => {
    const { manager, git, prepare } = await setup()
    prepare.mockRejectedValue(new Error("WORKSPACE_INVALID_FILE"))
    expect(
      (await manager.continueRebaseAfterConflictResolution()).success
    ).toBe(false)
    expect(git.continueRebase).not.toHaveBeenCalled()
    expect(git.push).not.toHaveBeenCalled()
  })
  it("validates again after rebase before publication", async () => {
    const { manager, git, prepare } = await setup()
    prepare
      .mockResolvedValueOnce(() => () => {})
      .mockRejectedValueOnce(new Error("WORKSPACE_INVALID_REFERENCE"))
    expect(
      (await manager.continueRebaseAfterConflictResolution()).success
    ).toBe(false)
    expect(git.continueRebase).toHaveBeenCalledOnce()
    expect(git.push).not.toHaveBeenCalled()
  })
  it("a network failure leaves the workspace usable for a retry", async () => {
    const { manager, git, workspaceRuntime } = await setup()
    const block = vi.fn()
    workspaceRuntime.register("block-observer", {
      block,
      flush: async () => {},
      prepare: async () => () => () => {},
    })
    git.sync.mockRejectedValueOnce(new Error("offline"))
    expect((await manager.sync()).success).toBe(false)
    expect(block).not.toHaveBeenCalled()
    expect((await manager.sync()).success).toBe(true)
  })
})

it("does not treat an absent branch in a nonempty remote as an empty repository", async () => {
  vi.resetModules()
  const { manager, git } = await setup()
  git.isRepo.mockResolvedValueOnce(false)
  git.remoteBranchExists
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true)
  expect((await manager.sync({ initialStrategy: "local" })).error).toContain(
    "INITIAL_SYNC_BRANCH_MISSING"
  )
  expect(git.completeInitialSync).not.toHaveBeenCalled()
  expect(git.sync).not.toHaveBeenCalled()
})
