import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { missingSecretFields } from "../../workspace-readiness"
async function setup() {
  const currentWorkspace = ref<any>({
    id: "a",
    instanceId: "clone-a",
    name: "Alpha",
    path: "/a",
  })
  const flush = vi.fn(async () => {})
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({ currentWorkspace }),
  }))
  vi.doMock("../runtime", () => ({
    workspaceRuntime: {
      run: async (_path: string, action: () => Promise<void>) => action(),
      flush,
    },
  }))
  const module = await import("../../workspace-usability")
  return { ...module, currentWorkspace, flush }
}
beforeEach(() => vi.resetModules())
describe("workspace usage context", () => {
  it("allows temporary requests and rejects unconfirmed historical save contexts", async () => {
    const api = await setup()
    expect(api.documentWorkspaceMatches({ saveContext: null })).toBe(true)
    expect(api.documentWorkspaceMatches({ saveContext: {} })).toBe(false)
  })
  it("binds new requests to an instance and retains identity across workspace switches", async () => {
    const api = await setup(),
      doc = { saveContext: {} as { workspaceInstanceId?: string } }
    api.bindDocumentWorkspace(doc)
    expect(doc.saveContext.workspaceInstanceId).toBe("clone-a")
    api.currentWorkspace.value = { id: "b", instanceId: "clone-b" }
    api.bindDocumentWorkspace(doc)
    expect(doc.saveContext.workspaceInstanceId).toBe("clone-a")
    expect(api.documentWorkspaceMatches(doc)).toBe(false)
    api.currentWorkspace.value = { id: "a", instanceId: "clone-a" }
    expect(api.documentWorkspaceMatches(doc)).toBe(true)
  })
  it("counts nested imports and reports disk failure without claiming successful saving", async () => {
    const api = await setup()
    const collections = [
      { requests: [{}, {}], folders: [{ requests: [{}], folders: [] }] },
    ] as any
    expect(api.countImported(collections)).toEqual({
      collections: 2,
      requests: 3,
    })
    api.flush.mockRejectedValueOnce(new Error("disk"))
    await api.reportImport(collections, 2)
    expect(api.importReport.value).toMatchObject({
      workspace: "Alpha",
      collections: 2,
      requests: 3,
      environments: 2,
      saved: false,
    })
  })
  it("reports successful persistence against the captured destination", async () => {
    const api = await setup()
    let done!: () => void
    api.flush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          done = resolve
        })
    )
    const task = api.reportImport()
    api.currentWorkspace.value = { id: "b", name: "Beta", path: "/b" }
    done()
    await task
    expect(api.importReport.value).toMatchObject({
      instance: "clone-a",
      workspace: "Alpha",
      saved: true,
    })
  })
  it("does not let an earlier import overwrite a newer result", async () => {
    const api = await setup()
    let done!: () => void
    api.flush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          done = resolve
        })
    )
    const first = api.reportImport([], 1)
    await api.reportImport([], 2)
    done()
    await first
    expect(api.importReport.value?.environments).toBe(2)
  })
})
describe("missing local secrets", () => {
  const scope = {
    id: "env",
    name: "Development",
    variables: [
      { id: "one", key: "token", secret: true, secretRef: "one" },
      {
        id: "two",
        key: "base",
        secret: false,
        initialValue: "https://example.test",
      },
    ],
  } as any
  it("lists only unbound secrets and preserves variable identity", () => {
    expect(missingSecretFields([scope], () => false)).toEqual([
      {
        scope: "env",
        name: "Development",
        key: "token",
        index: 0,
        variableId: "one",
        unsupported: false,
      },
    ])
  })
  it("accepts an explicitly bound empty value", () => {
    expect(missingSecretFields([scope], () => true)).toEqual([])
  })
  it("does not offer local input for unsupported references", () => {
    const other = structuredClone(scope)
    other.variables[0].secretRef = "external:key"
    expect(missingSecretFields([other], () => true)[0].unsupported).toBe(true)
  })
})

it("keeps an import result dismissed while the save finishes", async () => {
  const api = await setup()
  let done!: () => void
  api.flush.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        done = resolve
      })
  )
  const task = api.reportImport([], 1)
  api.importReport.value = undefined
  done()
  await task
  expect(api.importReport.value).toBeUndefined()
})
