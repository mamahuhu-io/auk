import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { shallowMount } from "@vue/test-utils"
async function setup() {
  const currentWorkspace = ref({
    id: "b",
    instanceId: "b",
    name: "Beta",
    path: "/b",
  })
  const workspaces = ref([
    { id: "a", instanceId: "a", name: "Alpha", path: "/a" },
    currentWorkspace.value,
  ])
  const switchWorkspace = vi.fn(async (id: string) => {
    currentWorkspace.value = workspaces.value.find((item) => item.id === id)!
  })
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({
      currentWorkspace,
      workspaces,
      switchWorkspace,
    }),
  }))
  vi.doMock("~/composables/i18n", () => ({
    useI18n: () => (key: string, params?: { name: string }) =>
      params ? key + ":" + params.name : key,
  }))
  vi.doMock("~/composables/stream", () => ({
    useReadonlyStream: () => ref({}),
  }))
  vi.doMock("~/store/environments", () => ({
    environmentsStore: { subject$: {}, value: {} },
    getCurrentEnvironment: () => ({ name: "Development" }),
  }))
  vi.doMock("~/services/workspace-storage/runtime", () => ({
    workspaceRuntime: {},
  }))
  const { default: Component } = await import("../RequestContext.vue")
  const wrapper = shallowMount(Component, {
    props: {
      document: { saveContext: { workspaceInstanceId: "a" }, isDirty: true },
    },
    global: { stubs: { AukButtonSecondary: true } },
  })
  return { wrapper, switchWorkspace }
}
beforeEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})
describe("request workspace context", () => {
  it("identifies a tab from another workspace and switches back explicitly", async () => {
    const { wrapper, switchWorkspace } = await setup()
    expect((wrapper.vm as any).matches).toBe(false)
    expect((wrapper.vm as any).origin.name).toBe("Alpha")
    expect(wrapper.text()).toContain("usability.saved_workspace_context:Alpha")
    await (wrapper.vm as any).switchOrigin()
    expect(switchWorkspace).toHaveBeenCalledWith("a")
    expect((wrapper.vm as any).matches).toBe(true)
    wrapper.unmount()
  })
  it("requires confirmation before detaching a request", async () => {
    const { wrapper } = await setup()
    vi.spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
    ;(wrapper.vm as any).detach()
    expect(wrapper.emitted("detach")).toBeUndefined()
    ;(wrapper.vm as any).detach()
    expect(wrapper.emitted("detach")).toHaveLength(1)
    wrapper.unmount()
  })
  it("retains context and reports a failed workspace switch", async () => {
    const { wrapper, switchWorkspace } = await setup()
    switchWorkspace.mockRejectedValueOnce(new Error("disk"))
    await (wrapper.vm as any).switchOrigin()
    expect((wrapper.vm as any).error).toBe(true)
    expect((wrapper.vm as any).matches).toBe(false)
    await (wrapper.vm as any).switchOrigin()
    expect((wrapper.vm as any).error).toBe(false)
    wrapper.unmount()
  })
})
