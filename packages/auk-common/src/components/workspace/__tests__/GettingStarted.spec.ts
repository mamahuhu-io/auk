import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { shallowMount } from "@vue/test-utils"
async function setup(completed = false) {
  const dismissed = ref(completed),
    invoke = vi.fn(),
    openWorkspace = vi.fn(),
    push = vi.fn(async () => {})
  vi.doMock("~/composables/i18n", () => ({
    useI18n: () => (key: string) => key,
  }))
  vi.doMock("~/store/localstate", () => ({ useLocalState: () => dismissed }))
  vi.doMock("vue-router", () => ({ useRouter: () => ({ push }) }))
  vi.doMock("~/helpers/actions", () => ({ invokeAction: invoke }))
  vi.doMock("~/services/workspace-usability", () => ({
    openWorkspaceTask: openWorkspace,
  }))
  const { default: Component } =
    await import("../../onboarding/FirstRunWizard.vue")
  const wrapper = shallowMount(Component, {
    global: {
      stubs: {
        AukSmartModal: {
          template: '<div><slot name="body"/><slot name="footer"/></div>',
        },
        AukButtonSecondary: true,
        AukButtonPrimary: true,
      },
    },
  })
  return { wrapper, dismissed, invoke, openWorkspace, push }
}
beforeEach(() => vi.resetModules())
describe("task-based getting started", () => {
  it("dismisses without creating a collection or sending a request", async () => {
    const { wrapper, dismissed, invoke, openWorkspace } = await setup()
    ;(wrapper.vm as any).dismiss()
    expect(dismissed.value).toBe(true)
    expect(invoke).not.toHaveBeenCalled()
    expect(openWorkspace).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it("opens a temporary tab without sending it", async () => {
    const { wrapper, invoke, push } = await setup()
    await (wrapper.vm as any).choose("try")
    expect(push).toHaveBeenCalledWith("/")
    expect(invoke).toHaveBeenCalledExactlyOnceWith("tab.open-new")
    wrapper.unmount()
  })
  it("routes existing and Git tasks through the workspace wizard", async () => {
    const { wrapper, openWorkspace } = await setup()
    await (wrapper.vm as any).choose("existing")
    await (wrapper.vm as any).choose("git")
    expect(openWorkspace.mock.calls).toEqual([["existing"], ["git"]])
    wrapper.unmount()
  })
  it("can reopen the guide after it was dismissed", async () => {
    const { wrapper } = await setup(true)
    expect((wrapper.vm as any).show).toBe(false)
    window.dispatchEvent(new CustomEvent("auk:getting-started"))
    expect((wrapper.vm as any).show).toBe(true)
    wrapper.unmount()
  })
})
