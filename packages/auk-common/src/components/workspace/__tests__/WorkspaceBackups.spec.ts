import { beforeEach, describe, expect, it, vi } from "vitest"
import { shallowMount, flushPromises } from "@vue/test-utils"
import { ref } from "vue"
async function setup() {
  const currentWorkspace = ref({ id: "a", instanceId: "a", path: "/a" })
  const repository = {
    listBackups: vi.fn(async () => [
      { id: "backup-one.json", valid: true, format: "v2", source: "save" },
    ]),
    previewRestore: vi.fn(async () => ({
      id: "backup-one.json",
      before: {},
      after: {},
      added: [],
      modified: [],
      deleted: [],
    })),
    restoreBackup: vi.fn(async () => {}),
    pinBackup: vi.fn(async () => {}),
    deleteBackup: vi.fn(async () => {}),
  }
  const apply = vi.fn(),
    prepare = vi.fn(async () => apply)
  vi.doMock("~/composables/i18n", () => ({
    useI18n: () => (key: string) => key,
  }))
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({ currentWorkspace }),
  }))
  vi.doMock("~/services/workspace-storage/repository", () => ({
    getWorkspaceRepository: () => repository,
  }))
  vi.doMock("~/services/workspace-storage/runtime", () => ({
    workspaceRuntime: {
      run: async (_path: string, action: () => Promise<void>) => action(),
      flush: async () => {},
      prepare,
    },
  }))
  vi.doMock("~/services/workspace-storage/filesystem", () => ({
    getFileSystem: () => ({
      fileExists: async () => false,
      dirExists: async () => false,
      joinPath: (...p: string[]) => p.join("/"),
    }),
  }))
  vi.doMock("~/services/git/tauri-git", () => ({
    getGitService: () => ({ getConflicts: async () => [] }),
  }))
  vi.spyOn(window, "confirm").mockReturnValue(true)
  const { default: Component } = await import("../WorkspaceBackups.vue")
  const wrapper = shallowMount(Component)
  return { wrapper, repository, currentWorkspace, apply }
}
beforeEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})
describe("workspace backup recovery", () => {
  it("retains the preview and error after a failed restore", async () => {
    const { wrapper, repository, apply } = await setup()
    await (wrapper.vm as any).preview("backup-one.json")
    repository.restoreBackup.mockRejectedValueOnce(new Error("disk"))
    await (wrapper.vm as any).restore()
    expect((wrapper.vm as any).error).toBe(true)
    expect((wrapper.vm as any).selected).toBeDefined()
    expect(apply).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it("applies data only after restoration succeeds", async () => {
    const { wrapper, apply } = await setup()
    await (wrapper.vm as any).preview("backup-one.json")
    await (wrapper.vm as any).restore()
    expect(apply).toHaveBeenCalledOnce()
    expect((wrapper.vm as any).selected).toBeUndefined()
    wrapper.unmount()
  })
  it("clears a preview when switching workspace", async () => {
    const { wrapper, currentWorkspace } = await setup()
    await (wrapper.vm as any).preview("backup-one.json")
    currentWorkspace.value = { id: "b", instanceId: "b", path: "/b" }
    await flushPromises()
    expect((wrapper.vm as any).selected).toBeUndefined()
    expect((wrapper.vm as any).items).toEqual([])
    wrapper.unmount()
  })
})
