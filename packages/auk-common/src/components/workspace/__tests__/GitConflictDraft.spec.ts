import { beforeEach, describe, expect, it, vi } from "vitest"
import { shallowMount, flushPromises } from "@vue/test-utils"
import { ref } from "vue"
async function setup() {
  const records = new Map<string, { base: string; local: string }>()
  vi.doMock("~/composables/i18n", () => ({
    useI18n: () => (key: string) => key,
  }))
  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({
      currentWorkspace: ref({ id: "a", path: "/a" }),
    }),
  }))
  vi.doMock("~/services/git/tauri-git", () => ({
    getGitService: () => ({
      getCurrentBranch: async () => "main",
      getHead: async () => "head-a",
    }),
  }))
  vi.doMock("~/services/workspace-storage/drafts", () => ({
    getDraftStore: () => ({
      read: async (_id: string, _path: string, key: string) => records.get(key),
      write: async (
        _id: string,
        _path: string,
        key: string,
        data?: { base: string; local: string }
      ) => {
        if (data) records.set(key, data)
        else records.delete(key)
      },
    }),
  }))
  vi.doMock("~/helpers/editor/themes/baseTheme", () => ({
    basicSetup: [],
    baseTheme: [],
  }))
  vi.doMock("@codemirror/view", () => ({
    EditorView: { updateListener: { of: (listener: unknown) => listener } },
  }))
  vi.doMock("@codemirror/merge", () => ({
    MergeView: class {
      a: any
      b: any
      constructor(options: any) {
        const editor = (config: any) => {
          const view: any = {
            state: {
              doc: { length: config.doc.length, toString: () => config.doc },
            },
          }
          view.dispatch = ({ changes }: any) => {
            const text = changes.insert
            view.state.doc = { length: text.length, toString: () => text }
            for (const listener of config.extensions)
              if (typeof listener === "function")
                listener({ docChanged: true, state: view.state })
          }
          return view
        }
        this.a = editor(options.a)
        this.b = editor(options.b)
      }
      destroy() {}
    },
  }))
  const { default: Component } = await import("../GitConflictMergeView.vue")
  const content = {
    file: "collections/a.json",
    ours: "ours",
    theirs: "theirs",
    base: "base",
  }
  const mount = (ours = "ours") =>
    shallowMount(Component, {
      global: { stubs: { AukButtonSecondary: true } },
      props: {
        file: content.file,
        conflictContent: { ...content, ours },
        isLoading: false,
        isSaving: false,
        error: null,
      },
    })
  return { mount, records }
}
beforeEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})
describe("conflict editor persisted drafts", () => {
  it("restores the matching draft after the editor is recreated", async () => {
    const { mount, records } = await setup()
    const first = mount()
    await flushPromises()
    ;(first.vm as any).setEditorContent("manual resolution")
    await flushPromises()
    expect(records.get("git:collections/a.json")?.local).toBe(
      "manual resolution"
    )
    first.unmount()
    const second = mount()
    await flushPromises()
    expect((second.vm as any).getContent()).toBe("manual resolution")
    second.unmount()
  })
  it("shows an older draft as a copy when the conflict baseline changes", async () => {
    const { mount } = await setup()
    const first = mount()
    await flushPromises()
    ;(first.vm as any).setEditorContent("old draft")
    await flushPromises()
    first.unmount()
    const second = mount("new local baseline")
    await flushPromises()
    expect((second.vm as any).getContent()).toBe("new local baseline")
    expect(second.find("textarea").element.value).toBe("old draft")
    second.unmount()
  })
})
