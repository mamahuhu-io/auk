import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref, reactive, nextTick } from "vue"
import { shallowMount } from "@vue/test-utils"
async function setup() {
  const workspace = ref({ id: "a", instanceId: "a", name: "A", path: "/a" })
  const environment = {
    id: "env",
    name: "Development",
    variables: [
      { id: "token", key: "token", secret: true, secretRef: "token" },
    ],
  }
  const stored = reactive(new Map<string, any[]>())
  const key = (scope: string) => workspace.value.instanceId + ":" + scope
  const secrets = {
    getSecretEnvironmentVariable: (scope: string, index: number, id?: string) =>
      stored
        .get(key(scope))
        ?.find((entry) =>
          id ? entry.variableId === id : entry.varIndex === index
        ),
    getSecretEnvironment: (scope: string) => stored.get(key(scope)),
    addSecretEnvironment: vi.fn((scope: string, values: any[]) =>
      stored.set(key(scope), values)
    ),
  }
  const wait = vi.fn(async () => {}),
    retry = vi.fn(async () => {})
  vi.doMock("~/composables/i18n", () => ({
    useI18n: () => (message: string) => message,
  }))
  vi.doMock("~/composables/stream", () => ({
    useReadonlyStream: (stream: string) =>
      ref(stream === "env" ? [environment] : []),
  }))
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({ currentWorkspace: workspace }),
  }))
  vi.doMock("~/store/environments", () => ({ environments$: "env" }))
  vi.doMock("~/store/collections", () => ({
    restCollections$: "rest",
    graphqlCollections$: "graphql",
  }))
  vi.doMock("~/services/secret-environment.service", () => ({
    SecretEnvironmentService: class {},
  }))
  vi.doMock("dioc/vue", () => ({ useService: () => secrets }))
  vi.doMock("~/services/workspace-storage/reliability", () => ({
    waitForPersistence: wait,
  }))
  vi.doMock("~/services/workspace-storage/local-writes", () => ({
    retryLocalValues: retry,
  }))
  vi.doMock("~/services/workspace-usability", () => ({
    importReport: ref(undefined),
  }))
  const { default: Component } = await import("../WorkspaceReadiness.vue")
  const wrapper = shallowMount(Component, {
    global: {
      stubs: {
        AukSmartModal: {
          template: '<div><slot name="body"/><slot name="footer"/></div>',
        },
        AukButtonSecondary: true,
        AukButtonPrimary: true,
        ImportResult: true,
      },
    },
  })
  ;(wrapper.vm as any).open()
  await nextTick()
  return { wrapper, workspace, environment, secrets, stored, wait, retry }
}
beforeEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})
describe("local secret setup", () => {
  it("uses password inputs and writes only to the local binding service", async () => {
    const { wrapper, environment, stored } = await setup()
    const original = JSON.stringify(environment)
    expect(wrapper.find("input").attributes("type")).toBe("password")
    await wrapper.find("input").setValue("local-test-value")
    await (wrapper.vm as any).save()
    expect(stored.get("a:env")?.[0]).toMatchObject({
      variableId: "token",
      value: "local-test-value",
    })
    expect(JSON.stringify(environment)).toBe(original)
    expect((wrapper.vm as any).saved).toBe(true)
    wrapper.unmount()
  })
  it("clears typed values when switching workspace", async () => {
    const { wrapper, workspace, secrets } = await setup()
    await wrapper.find("input").setValue("private-draft")
    workspace.value = { id: "b", instanceId: "b", name: "B", path: "/b" }
    await nextTick()
    expect((wrapper.vm as any).values).toEqual({})
    expect((wrapper.vm as any).show).toBe(false)
    expect(secrets.addSecretEnvironment).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it("retries persistence even after the in-memory binding no longer appears missing", async () => {
    const { wrapper, wait, retry } = await setup()
    wait.mockRejectedValueOnce(new Error("disk"))
    await wrapper.find("input").setValue("local-test-value")
    await (wrapper.vm as any).save()
    expect((wrapper.vm as any).error).toBe(true)
    expect((wrapper.vm as any).saved).toBe(false)
    await (wrapper.vm as any).save()
    expect(retry).toHaveBeenCalledWith("/a")
    expect((wrapper.vm as any).saved).toBe(true)
    wrapper.unmount()
  })
})
