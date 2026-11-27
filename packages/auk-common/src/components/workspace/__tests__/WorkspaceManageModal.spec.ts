import { beforeEach, describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { shallowMount } from "@vue/test-utils"

vi.mock("~/services/workspace-migration.service", () => ({
  WorkspaceMigrationService: class {
    static ID = "TEST_MIGRATION"
  },
}))

async function setup() {
  const migration = {
    preview: vi.fn(async () => ({
      before: { "old.json": "{}" },
      after: { "auk-workspace.json": "{}" },
      alreadyMigrated: false,
    })),
    migrate: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
  }
  vi.doMock("~/modules/dioc", () => ({ getService: () => migration }))
  const deleteWorkspace = vi.fn(async () => {})
  const toast = { success: vi.fn(), error: vi.fn() }

  const workspaces = ref([
    { id: "ws-1", name: "Workspace 1", path: "/tmp/ws-1", version: 1 },
  ])
  const currentWorkspace = ref(workspaces.value[0])

  vi.doMock("~/store/workspace", () => ({
    useWorkspaceStore: () => ({
      workspaces,
      currentWorkspace,
      deleteWorkspace,
    }),
  }))

  vi.doMock("~/composables/toast", () => ({
    useToast: () => toast,
  }))

  vi.doMock("@composables/i18n", () => ({
    useI18n: () => (key: string) => key,
  }))

  vi.doMock("../WorkspaceEditModal.vue", () => ({
    default: {
      name: "WorkspaceEditModal",
      template: "<div />",
    },
  }))

  const component = (await import("../WorkspaceManageModal.vue")).default

  const wrapper = shallowMount(component, {
    global: {
      stubs: {
        AukSmartModal: {
          template: '<div><slot name="body" /><slot name="footer" /></div>',
        },
        AukButtonSecondary: true,
        AukSmartConfirmModal: { template: '<div><slot name="body" /></div>' },
        WorkspaceEditModal: true,
      },
      directives: {
        tippy: () => {},
      },
    },
  })

  return { wrapper, deleteWorkspace, toast, workspaces, migration }
}

describe("WorkspaceManageModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
  })

  it("deletes selected workspace and shows success toast", async () => {
    const { wrapper, deleteWorkspace, toast, workspaces } = await setup()

    ;(wrapper.vm as any).confirmDelete(workspaces.value[0])
    await (wrapper.vm as any).handleDelete()

    expect(deleteWorkspace).toHaveBeenCalledWith("ws-1")
    expect(toast.success).toHaveBeenCalledWith("workspace.deleted")
    expect((wrapper.vm as any).deletingWorkspace).toBeNull()
  })

  it("shows error toast when delete fails", async () => {
    const { wrapper, deleteWorkspace, toast, workspaces } = await setup()

    deleteWorkspace.mockRejectedValueOnce(new Error("delete failed"))
    ;(wrapper.vm as any).confirmDelete(workspaces.value[0])
    await (wrapper.vm as any).handleDelete()

    expect(toast.error).toHaveBeenCalledWith("delete failed")
    expect((wrapper.vm as any).deletingWorkspace).toBeNull()
  })
  it("previews before applying migration and exposes recovery without automatic migration", async () => {
    const { wrapper, migration, toast } = await setup()
    expect(migration.migrate).not.toHaveBeenCalled()
    await (wrapper.vm as any).previewMigration()
    expect(migration.preview).toHaveBeenCalledOnce()
    expect(migration.migrate).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain("auk-workspace.json")
    await (wrapper.vm as any).applyMigration()
    expect(migration.migrate).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith("workspace.migration_done")
    await (wrapper.vm as any).recoverMigration()
    expect(migration.recover).toHaveBeenCalledOnce()
  })
  it("shows migration failure and releases its busy state", async () => {
    const { wrapper, migration } = await setup()
    migration.preview.mockRejectedValueOnce(
      new Error("MIGRATION_UNKNOWN_FIELDS")
    )
    await (wrapper.vm as any).previewMigration()
    expect((wrapper.vm as any).migrationError).toContain(
      "MIGRATION_UNKNOWN_FIELDS"
    )
    expect((wrapper.vm as any).migrationBusy).toBe(false)
    expect(migration.migrate).not.toHaveBeenCalled()
  })
})
