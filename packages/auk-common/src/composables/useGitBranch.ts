/**
 * Composable for Git branch management
 * Provides access to branch operations
 */

import { ref, computed } from "vue"
import { useService } from "dioc/vue"
import { useWorkspaceStore } from "~/store/workspace"
import { GitSyncManager } from "~/services/git/sync-manager"
import { getGitService } from "~/services/git/tauri-git"
import type {
  GitBranch,
  BranchOperationResult,
  MergeResult,
  GitStatus,
} from "~/services/git/types"

export function useGitBranch() {
  const gitSyncManager = useService(GitSyncManager)
  const { currentWorkspace } = useWorkspaceStore()
  const gitService = getGitService()

  const makeState = () => ({
    branches: ref<GitBranch[]>([]),
    isLoading: ref(false),
    isOperating: ref(false),
    error: ref<string | null>(null),
    lastOperationResult: ref<BranchOperationResult | MergeResult | null>(null),
  })
  const states = new Map<string, ReturnType<typeof makeState>>()
  const stateFor = (id = currentWorkspace.value?.id ?? "") => {
    if (!states.has(id)) states.set(id, makeState())
    return states.get(id)!
  }
  const branches = computed(() => stateFor().branches.value)
  const isLoading = computed(() => stateFor().isLoading.value)
  const isOperating = computed(() => stateFor().isOperating.value)
  const error = computed(() => stateFor().error.value)
  const lastOperationResult = computed(
    () => stateFor().lastOperationResult.value
  )

  const isGitEnabled = computed(
    () => currentWorkspace.value?.git?.enabled ?? false
  )

  const currentBranch = computed(() => {
    return branches.value.find((b) => b.current)?.name ?? "main"
  })

  const localBranches = computed(() => {
    return branches.value.filter((b) => !b.remote)
  })

  const remoteBranches = computed(() => {
    return branches.value.filter((b) => b.remote)
  })

  const hasUnpushedCommits = computed(() => {
    const current = branches.value.find((b) => b.current)
    return current ? current.ahead > 0 : false
  })

  const hasPullableCommits = computed(() => {
    const current = branches.value.find((b) => b.current)
    return current ? current.behind > 0 : false
  })

  /**
   * Load all branches
   */
  async function loadBranches(): Promise<void> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { branches, isLoading, error } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      branches.value = []
      return
    }

    isLoading.value = true
    error.value = null

    try {
      const result = await gitService.listBranches(path)
      if (currentWorkspace.value?.id === workspace?.id) branches.value = result
    } catch (e) {
      error.value = e instanceof Error ? e.message : "Failed to load branches"
      console.error("[useGitBranch] Failed to load branches:", e)
    } finally {
      isLoading.value = false
    }
  }

  /**
   * Checkout a branch
   */
  async function checkout(branch: string): Promise<BranchOperationResult> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error, lastOperationResult } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return {
        success: false,
        error: "Git not enabled",
        branch,
      }
    }

    isOperating.value = true
    error.value = null

    try {
      const result = await gitSyncManager.runWorkspaceOperation(
        (operationPath) => gitService.checkoutBranch(operationPath, branch)
      )
      if (currentWorkspace.value?.id === workspace?.id)
        lastOperationResult.value = result

      if (result.success) {
        // Refresh branches after checkout
        if (currentWorkspace.value?.id === workspace?.id) await loadBranches()
        // Refresh git status
        await gitSyncManager.refreshStatus(workspace)
      } else {
        error.value = result.error || "Checkout failed"
      }

      return result
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : "Checkout failed"
      error.value = errorMsg
      return {
        success: false,
        error: errorMsg,
        branch,
      }
    } finally {
      isOperating.value = false
    }
  }

  async function getWorkingStatus(): Promise<GitStatus | null> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path

    if (!path || !isGitEnabled.value) {
      return null
    }

    try {
      return await gitService.status(path)
    } catch (e) {
      console.error("[useGitBranch] Failed to load status:", e)
      return null
    }
  }

  async function stashChanges(
    message?: string
  ): Promise<{ success: boolean; error?: string }> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return { success: false, error: "Git not enabled" }
    }

    isOperating.value = true
    error.value = null

    try {
      await gitSyncManager.runWorkspaceOperation((operationPath) =>
        gitService.stashChanges(
          operationPath,
          message ?? "Auto-stash before branch switch"
        )
      )
      await gitSyncManager.refreshStatus(workspace)
      return { success: true }
    } catch (e) {
      const errorMsg =
        e instanceof Error ? e.message : "Failed to stash changes"
      error.value = errorMsg
      return { success: false, error: errorMsg }
    } finally {
      isOperating.value = false
    }
  }

  async function discardChanges(): Promise<{
    success: boolean
    error?: string
  }> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return { success: false, error: "Git not enabled" }
    }

    isOperating.value = true
    error.value = null

    try {
      await gitSyncManager.runWorkspaceOperation((operationPath) =>
        gitService.discardChanges(operationPath)
      )
      await gitSyncManager.refreshStatus(workspace)
      return { success: true }
    } catch (e) {
      const errorMsg =
        e instanceof Error ? e.message : "Failed to discard changes"
      error.value = errorMsg
      return { success: false, error: errorMsg }
    } finally {
      isOperating.value = false
    }
  }

  /**
   * Create a new branch
   */
  async function createBranch(
    name: string,
    startPoint?: string
  ): Promise<BranchOperationResult> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error, lastOperationResult } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return {
        success: false,
        error: "Git not enabled",
        branch: name,
      }
    }

    isOperating.value = true
    error.value = null

    try {
      const result = await gitSyncManager.runWorkspaceOperation(
        (operationPath) =>
          gitService.createBranch(operationPath, name, startPoint)
      )
      if (currentWorkspace.value?.id === workspace?.id)
        lastOperationResult.value = result

      if (result.success) {
        // Refresh branches after creation
        if (currentWorkspace.value?.id === workspace?.id) await loadBranches()
        // Refresh git status
        await gitSyncManager.refreshStatus(workspace)
      } else {
        error.value = result.error || "Failed to create branch"
      }

      return result
    } catch (e) {
      const errorMsg =
        e instanceof Error ? e.message : "Failed to create branch"
      error.value = errorMsg
      return {
        success: false,
        error: errorMsg,
        branch: name,
      }
    } finally {
      isOperating.value = false
    }
  }

  /**
   * Delete a branch
   */
  async function deleteBranch(
    name: string,
    force: boolean = false
  ): Promise<BranchOperationResult> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error, lastOperationResult } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return {
        success: false,
        error: "Git not enabled",
        branch: name,
      }
    }

    isOperating.value = true
    error.value = null

    try {
      const result = await gitSyncManager.runWorkspaceOperation(
        (operationPath) => gitService.deleteBranch(operationPath, name, force)
      )
      if (currentWorkspace.value?.id === workspace?.id)
        lastOperationResult.value = result

      if (result.success) {
        // Refresh branches after deletion
        if (currentWorkspace.value?.id === workspace?.id) await loadBranches()
      } else {
        error.value = result.error || "Failed to delete branch"
      }

      return result
    } catch (e) {
      const errorMsg =
        e instanceof Error ? e.message : "Failed to delete branch"
      error.value = errorMsg
      return {
        success: false,
        error: errorMsg,
        branch: name,
      }
    } finally {
      isOperating.value = false
    }
  }

  /**
   * Merge a branch into current branch
   */
  async function mergeBranch(branch: string): Promise<MergeResult> {
    const workspace = currentWorkspace.value
      ? { ...currentWorkspace.value }
      : null
    const path = workspace?.path
    const { isOperating, error, lastOperationResult } = stateFor(workspace?.id)

    if (!path || !isGitEnabled.value) {
      return {
        success: false,
        merged: false,
        conflicts: [],
        error: "Git not enabled",
      }
    }

    isOperating.value = true
    error.value = null

    try {
      const result = await gitSyncManager.runWorkspaceOperation(
        (operationPath) => gitService.mergeBranch(operationPath, branch)
      )
      if (currentWorkspace.value?.id === workspace?.id)
        lastOperationResult.value = result

      if (result.success) {
        // Refresh branches after merge
        if (currentWorkspace.value?.id === workspace?.id) await loadBranches()
        // Refresh git status
        await gitSyncManager.refreshStatus(workspace)
      } else {
        error.value = result.error || "Merge failed"
      }

      return result
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : "Merge failed"
      error.value = errorMsg
      return {
        success: false,
        merged: false,
        conflicts: [],
        error: errorMsg,
      }
    } finally {
      isOperating.value = false
    }
  }

  /**
   * Refresh all branch data
   */
  async function refresh(): Promise<void> {
    await loadBranches()
  }

  return {
    // State
    branches,
    isLoading,
    isOperating,
    error,
    lastOperationResult,

    // Computed
    currentBranch,
    localBranches,
    remoteBranches,
    hasUnpushedCommits,
    hasPullableCommits,
    isGitEnabled,

    // Methods
    loadBranches,
    getWorkingStatus,
    checkout,
    stashChanges,
    discardChanges,
    createBranch,
    deleteBranch,
    mergeBranch,
    refresh,
  }
}
