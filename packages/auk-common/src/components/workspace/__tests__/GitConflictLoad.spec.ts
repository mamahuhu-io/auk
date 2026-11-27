import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
beforeEach(() => vi.resetModules())
describe("conflict reads", () => {
  it("does not replace the selected file with a slower previous read", async () => {
    const currentWorkspace = ref({
      id: "a",
      path: "/a",
      git: { enabled: true },
    })
    const resolves = new Map<string, (content: any) => void>()
    vi.doMock("~/store/workspace", () => ({
      useWorkspaceStore: () => ({ currentWorkspace }),
    }))
    vi.doMock("~/services/git/tauri-git", () => ({
      getGitService: () => ({
        getConflictContent: (_path: string, file: string) =>
          new Promise((resolve) => resolves.set(file, resolve)),
      }),
    }))
    const { useGitDiff } = await import("~/composables/useGitDiff")
    const state = useGitDiff(),
      first = state.loadConflictContent("one"),
      second = state.loadConflictContent("two")
    resolves.get("two")!({ file: "two", ours: "2", theirs: "2" })
    await second
    resolves.get("one")!({ file: "one", ours: "1", theirs: "1" })
    await first
    expect(state.conflictContent.value?.file).toBe("two")
    const third = state.loadConflictContent("three")
    currentWorkspace.value = { id: "b", path: "/b", git: { enabled: true } }
    resolves.get("three")!({ file: "three", ours: "3", theirs: "3" })
    await third
    expect(state.conflictContent.value).toBeNull()
  })
})
