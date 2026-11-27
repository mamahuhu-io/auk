/**
 * Workspace Store
 * Reactive state management for workspaces
 */

import { BehaviorSubject } from "rxjs"
import { ref, computed } from "vue"
import type {
  Workspace,
  WorkspaceList,
  GitConfig,
} from "~/services/workspace-storage/types"
import { getWorkspaceStorageService } from "~/services/workspace-storage"
import {
  getAppDataDirectory,
  isDesktopPlatform,
  joinPath,
  invokeDesktopCommand,
} from "~/platform/capabilities"

import { workspaceRuntime } from "~/services/workspace-storage/runtime"
import { AsyncLockImpl } from "~/services/workspace-storage/async-lock"
const registryLock = new AsyncLockImpl()

// ==================== State ====================

const workspaceList$ = new BehaviorSubject<WorkspaceList>({
  version: 1,
  currentWorkspaceId: undefined,
  workspaces: [],
})

// Vue reactive refs for component usage
const workspaces = ref<Workspace[]>([])
const currentWorkspaceId = ref<string | undefined>(undefined)
const isInitialized = ref(false)
const isLoading = ref(false)

// ==================== Computed ====================

const currentWorkspace = computed(() => {
  if (!currentWorkspaceId.value) return null
  return workspaces.value.find((w) => w.id === currentWorkspaceId.value) || null
})

const hasWorkspaces = computed(() => workspaces.value.length > 0)

// ==================== Actions ====================

/**
 * Initialize the workspace store
 * Creates a default workspace if none exists
 */
async function initializeWorkspaceStoreInternal(): Promise<void> {
  if (isInitialized.value) return

  isLoading.value = true
  try {
    const storage = getWorkspaceStorageService()
    let list = await storage.getWorkspaceList()

    // Create default workspace if none exists
    if (list.workspaces.length === 0) {
      let workspacePath = "/auk/default"

      if (isDesktopPlatform()) {
        try {
          const baseDir = await getAppDataDirectory()
          workspacePath = await joinPath(baseDir, "workspaces", "default")
        } catch (e) {
          console.error("Failed to resolve desktop path:", e)
        }
      }

      const defaultWorkspace = await storage.createWorkspace(
        "Default Workspace",
        workspacePath,
        {
          description: "Your default workspace for API collections",
        }
      )
      list = {
        ...list,
        workspaces: [defaultWorkspace],
        currentWorkspaceId: defaultWorkspace.id,
      }
    }

    workspaces.value = list.workspaces
    currentWorkspaceId.value = list.currentWorkspaceId

    workspaceList$.next(list)
    isInitialized.value = true
  } finally {
    isLoading.value = false
  }
}

let initialization: Promise<void> | undefined
function initializeWorkspaceStore(): Promise<void> {
  if (isInitialized.value) return Promise.resolve()
  return (initialization ??= initializeWorkspaceStoreInternal().finally(() => {
    initialization = undefined
  }))
}

/**
 * Create a new workspace
 */
async function createWorkspaceInternal(
  name: string,
  path: string,
  options?: {
    description?: string
    git?: GitConfig
  }
): Promise<Workspace> {
  // Check for existing workspace with same name and path
  const normalizedPath = await normalizePath(path)
  const existingWorkspace = workspaces.value.find(
    (w) => w.name === name && w.path === path
  )

  if (existingWorkspace) {
    return existingWorkspace
  }

  const existingPaths = await Promise.all(
    workspaces.value.map((w) => normalizePath(w.path))
  )
  const pathTaken = existingPaths.includes(normalizedPath)
  if (pathTaken) {
    throw new Error("WORKSPACE_PATH_IN_USE")
  }

  const storage = getWorkspaceStorageService()
  const workspace = await storage.createWorkspace(name, path, options)

  // Update local state by fetching the latest list from storage
  // This prevents duplicate entries if storage modifies the list in place
  const list = await storage.getWorkspaceList()
  workspaces.value = list.workspaces

  // Switch to the new workspace
  await switchWorkspaceInternal(workspace.id)

  return workspace
}

/**
 * Switch to a different workspace
 */
async function switchWorkspaceInternal(workspaceId: string): Promise<void> {
  const workspace = workspaces.value.find((w) => w.id === workspaceId)
  if (!workspace) {
    throw new Error(`Workspace not found: ${workspaceId}`)
  }

  if (currentWorkspaceId.value === workspaceId) return
  const storage = getWorkspaceStorageService()
  await workspaceRuntime.switch(
    currentWorkspace.value?.path,
    workspace.path,
    async () => {
      await storage.setCurrentWorkspace(workspaceId)
      currentWorkspaceId.value = workspaceId
    }
  )

  workspaceList$.next({
    version: 1,
    currentWorkspaceId: workspaceId,
    workspaces: workspaces.value,
  })
}

/**
 * Update a workspace
 */
async function updateWorkspaceInternal(
  workspaceId: string,
  updates: Partial<Omit<Workspace, "id" | "version" | "createdAt">>
): Promise<void> {
  const index = workspaces.value.findIndex((w) => w.id === workspaceId)
  if (index === -1) {
    throw new Error(`Workspace not found: ${workspaceId}`)
  }

  if (updates.path && updates.path !== workspaces.value[index].path) {
    throw new Error(
      "WORKSPACE_PATH_IMMUTABLE: register a new workspace instead"
    )
  }
  const updatedWorkspace: Workspace = {
    ...workspaces.value[index],
    ...updates,
    updatedAt: new Date().toISOString(),
  }

  const newWorkspaces = [...workspaces.value]
  newWorkspaces[index] = updatedWorkspace

  // Save to storage
  const storage = getWorkspaceStorageService()
  await storage.saveWorkspaceList({
    version: 1,
    currentWorkspaceId: currentWorkspaceId.value,
    workspaces: newWorkspaces,
  })

  workspaces.value = newWorkspaces
  workspaceList$.next({
    version: 1,
    currentWorkspaceId: currentWorkspaceId.value,
    workspaces: newWorkspaces,
  })
}

/**
 * Delete a workspace
 */
async function deleteWorkspaceInternal(workspaceId: string): Promise<void> {
  if (workspaces.value.length <= 1) {
    throw new Error("Cannot delete the last workspace")
  }

  const storage = getWorkspaceStorageService()
  const target = workspaces.value.find((w) => w.id === workspaceId)
  if (!target) throw new Error(`Workspace not found: ${workspaceId}`)
  if (currentWorkspaceId.value === workspaceId) {
    await switchWorkspaceInternal(
      workspaces.value.find((w) => w.id !== workspaceId)!.id
    )
  }
  await workspaceRuntime.run(target.path, async () => {
    await workspaceRuntime.flush(target.path)
    await storage.deleteWorkspace(workspaceId)
  })

  // Update local state
  workspaces.value = workspaces.value.filter((w) => w.id !== workspaceId)

  // Update current workspace if needed
  if (currentWorkspaceId.value === workspaceId) {
    currentWorkspaceId.value = workspaces.value[0]?.id
  }

  workspaceList$.next({
    version: 1,
    currentWorkspaceId: currentWorkspaceId.value,
    workspaces: workspaces.value,
  })
}

/**
 * Get workspace by ID
 */
function getWorkspaceById(workspaceId: string): Workspace | undefined {
  return workspaces.value.find((w) => w.id === workspaceId)
}

/**
 * Check if this is the first run (no workspaces)
 */
function isFirstRun(): boolean {
  return isInitialized.value && workspaces.value.length === 0
}

// Vue composable
export function useWorkspaceStore() {
  return {
    // State
    workspaces,
    currentWorkspaceId,
    currentWorkspace,
    hasWorkspaces,
    isInitialized,
    isLoading,

    // Actions
    initializeWorkspaceStore,
    createWorkspace,
    switchWorkspace,
    updateWorkspace,
    deleteWorkspace,
    getWorkspaceById,
    isFirstRun,
  }
}

async function normalizePath(value: string): Promise<string> {
  if (isDesktopPlatform())
    return invokeDesktopCommand<string>("canonical_workspace_path", {
      path: value,
    })
  const parts: string[] = []
  for (const part of value.trim().replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue
    if (part === "..") parts.pop()
    else parts.push(part)
  }
  return `${value.startsWith("/") ? "/" : ""}${parts.join("/")}`
}

const createWorkspace: typeof createWorkspaceInternal = (...args) =>
  registryLock.withLock("registry", () => createWorkspaceInternal(...args))
const switchWorkspace = (id: string) =>
  registryLock.withLock("registry", () => switchWorkspaceInternal(id))
const updateWorkspace: typeof updateWorkspaceInternal = (...args) =>
  registryLock.withLock("registry", () => updateWorkspaceInternal(...args))
const deleteWorkspace = (id: string) =>
  registryLock.withLock("registry", () => deleteWorkspaceInternal(id))

// Direct exports for non-Vue usage
export {
  initializeWorkspaceStore,
  createWorkspace,
  switchWorkspace,
  updateWorkspace,
  deleteWorkspace,
  getWorkspaceById,
  isFirstRun,
}

// Re-export types
export type {
  Workspace,
  WorkspaceList,
  GitConfig,
} from "~/services/workspace-storage/types"
