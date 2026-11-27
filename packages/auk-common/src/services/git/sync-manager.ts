import { ref, computed, watch, type WatchStopHandle } from "vue"
import { Service } from "dioc"
import type { GitService, SyncResult, GitStatus, GitCredentials } from "./types"
import { getGitService } from "./tauri-git"
import { addSyncHistoryEntry } from "./history-store"
import { useWorkspaceStore } from "~/store/workspace"
import type { Workspace } from "~/services/workspace-storage/types"
import { WorkspaceCollectionsService } from "~/services/workspace-collections.service"
import { WorkspaceEnvironmentsService } from "~/services/workspace-environments.service"
import { workspaceRuntime } from "~/services/workspace-storage/runtime"
import { workspaceDataErrors } from "~/services/workspace-storage/data-session"
import { useToast } from "~/composables/toast"
import { getI18n } from "~/modules/i18n"

export function getIsGitSyncInProgress(path?: string) {
  return workspaceRuntime.isPaused(path)
}
export interface SyncState {
  isSyncing: boolean
  lastSyncTime: Date | null
  lastSyncResult: SyncResult | null
  status: GitStatus | null
  error: string | null
  showConflictModal: boolean
  bannerDismissedForWorkspace: string | null
}
const emptyState = (): SyncState => ({
  isSyncing: false,
  lastSyncTime: null,
  lastSyncResult: null,
  status: null,
  error: null,
  showConflictModal: false,
  bannerDismissedForWorkspace: null,
})
const failure = (error: unknown): SyncResult => ({
  success: false,
  pulled: 0,
  pushed: 0,
  conflicts: [],
  error: String(error),
})
const success = (): SyncResult => ({
  success: true,
  pulled: 0,
  pushed: 0,
  conflicts: [],
})

export class GitSyncManager extends Service {
  public static readonly ID = "GIT_SYNC_MANAGER"
  private gitService: GitService = getGitService()
  private states = ref<Record<string, SyncState>>({})
  private notified = new Map<string, Set<string>>()
  private stop?: WatchStopHandle
  private timer?: ReturnType<typeof setInterval>
  private collections = this.bind(WorkspaceCollectionsService)
  private environments = this.bind(WorkspaceEnvironmentsService)

  private capture(): Workspace | null {
    const workspace = useWorkspaceStore().currentWorkspace.value
    return workspace ? JSON.parse(JSON.stringify(workspace)) : null
  }
  private key(workspace: Workspace) {
    return workspace.instanceId ?? workspace.id
  }
  private forWorkspace(workspace: Workspace): SyncState {
    return (this.states.value[this.key(workspace)] ??= emptyState())
  }
  public state = computed({
    get: () => {
      const workspace = useWorkspaceStore().currentWorkspace.value
      return workspace ? this.forWorkspace(workspace) : emptyState()
    },
    set: (value: SyncState) => {
      const workspace = useWorkspaceStore().currentWorkspace.value
      if (workspace) this.states.value[this.key(workspace)] = value
    },
  })
  public isSyncing = computed(() => this.state.value.isSyncing)
  public lastSyncTime = computed(() => this.state.value.lastSyncTime)
  public lastSyncResult = computed(() => this.state.value.lastSyncResult)
  public gitStatus = computed(() => this.state.value.status)
  public error = computed(() => {
    const path = useWorkspaceStore().currentWorkspace.value?.path
    return (
      this.state.value.error ??
      Object.entries(workspaceDataErrors.value).find(([key]) =>
        key.startsWith(`${path}:`)
      )?.[1] ??
      null
    )
  })
  public hasChanges = computed(() => {
    const status = this.gitStatus.value
    return (
      !!status &&
      !!(
        status.modified.length +
        status.untracked.length +
        status.staged.length
      )
    )
  })
  public hasConflicts = computed(
    () => !!this.gitStatus.value?.conflicted.length
  )
  public showConflictModal = computed({
    get: () => this.state.value.showConflictModal,
    set: (value: boolean) => {
      this.state.value.showConflictModal = value
    },
  })
  public isBannerDismissed = computed(
    () =>
      this.state.value.bannerDismissedForWorkspace ===
      useWorkspaceStore().currentWorkspace.value?.id
  )
  public dismissBanner() {
    this.state.value.bannerDismissedForWorkspace =
      useWorkspaceStore().currentWorkspace.value?.id ?? null
  }

  override onServiceInit() {
    // Bind storage participants before any Git operation can flush or reload.
    void this.collections
    void this.environments
    const { currentWorkspace, isInitialized } = useWorkspaceStore()
    this.stop = watch(
      () =>
        [
          isInitialized.value,
          currentWorkspace.value?.id,
          currentWorkspace.value?.git,
        ] as const,
      () => {
        clearInterval(this.timer)
        const workspace = this.capture()
        if (!isInitialized.value || !workspace?.git?.enabled) return
        void this.refreshStatus(workspace)
        if (workspace.git.autoSync !== false)
          this.timer = setInterval(
            () => {
              if (
                useWorkspaceStore().currentWorkspace.value?.id ===
                  workspace.id &&
                !this.forWorkspace(workspace).isSyncing
              )
                void this.sync({ initialStrategy: "ask" })
            },
            Math.max(10, workspace.git.syncInterval || 300) * 1000
          )
      },
      { immediate: true, deep: true }
    )
  }
  onServiceDestroy() {
    this.stop?.()
    clearInterval(this.timer)
  }

  private credentials(workspace: Workspace): GitCredentials | undefined {
    if (workspace.git?.authMethod === "https" && workspace.git.token)
      return { type: "https", token: workspace.git.token }
    if (workspace.git?.authMethod === "oauth" && workspace.git.oauthAccountId)
      return { type: "oauth", oauthAccountId: workspace.git.oauthAccountId }
    return undefined
  }

  async refreshStatus(workspace = this.capture()): Promise<void> {
    if (!workspace?.git?.enabled) return
    const state = this.forWorkspace(workspace)
    try {
      state.status = (await this.gitService.isRepo(workspace.path))
        ? await this.gitService.status(workspace.path)
        : null
    } catch (error) {
      state.error = String(error)
    }
  }

  private notify(workspace: Workspace, conflicts: string[]) {
    const previous = this.notified.get(this.key(workspace)) ?? new Set<string>()
    this.notified.set(this.key(workspace), new Set(conflicts))
    if (
      !conflicts.some((file) => !previous.has(file)) ||
      useWorkspaceStore().currentWorkspace.value?.id !== workspace.id
    )
      return
    useToast().error(
      getI18n()("workspace.git_conflict_toast_with_name", {
        name: workspace.name,
        count: conflicts.length,
      }),
      { duration: 5000 }
    )
  }

  private async perform(
    operation: "sync" | "pull" | "push" | "fetch",
    workspace: Workspace,
    action: () => Promise<SyncResult>,
    flush = true,
    reload = true
  ): Promise<SyncResult> {
    const state = this.forWorkspace(workspace)
    if (state.isSyncing) return failure("Sync already in progress")
    state.isSyncing = true
    state.error = null
    let result: SyncResult = failure("Operation interrupted")
    try {
      result = await workspaceRuntime.mutate(
        workspace.path,
        async () => {
          let outcome: SyncResult
          try {
            outcome = await action()
          } catch (error) {
            outcome = failure(error)
            try {
              outcome.conflicts = (
                await this.gitService.status(workspace.path)
              ).conflicted
            } catch {
              /* Keep the original failure if status is unavailable offline. */
            }
          }
          if (outcome.conflicts.length)
            workspaceRuntime.block(
              workspace.path,
              outcome.error ?? "Git conflicts require resolution"
            )
          if (
            reload &&
            outcome.conflicts.length === 0 &&
            (outcome.success || outcome.pulled > 0 || outcome.worktreeChanged)
          ) {
            try {
              ;(await workspaceRuntime.prepare(workspace.path))()
              outcome.dataApplied = true
              outcome.appliedCommit =
                (await this.gitService.getHead(workspace.path)) ?? undefined
            } catch (error) {
              return { ...outcome, success: false, error: String(error) }
            }
          }
          return outcome
        },
        false,
        flush
      )
      return result
    } catch (error) {
      result = failure(error)
      return result
    } finally {
      state.isSyncing = false
      state.lastSyncResult = result
      state.error = result.error ?? null
      if (result.success && operation !== "fetch")
        state.lastSyncTime = new Date()
      await this.refreshStatus(workspace)
      result.pendingPush = result.pendingPush || !!state.status?.ahead
      this.notify(workspace, result.conflicts)
      addSyncHistoryEntry({
        operation,
        result: result.success
          ? "success"
          : result.conflicts.length
            ? "conflicts"
            : "failed",
        pulled: result.pulled,
        pushed: result.pushed,
        conflicts: result.conflicts,
        error: result.error,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        appliedCommit: result.appliedCommit,
        dataApplied: result.dataApplied,
        pendingPush: result.pendingPush,
      })
    }
  }

  async sync(options?: {
    initialStrategy?: "ask" | "remote" | "local"
  }): Promise<SyncResult> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled)
      return failure("Git not enabled for this workspace")
    const available = await this.gitService.isAvailable()
    if (!available.available)
      return failure(available.error ?? "Git not available")
    const credentials = this.credentials(workspace)
    const strategy = options?.initialStrategy ?? "ask"
    return this.perform("sync", workspace, async () => {
      const path = workspace.path
      if (!(await this.gitService.isRepo(path)))
        await this.gitService.init(path, workspace.git!.branch)
      if (
        !(await this.gitService.getRemote(path, "origin")) &&
        workspace.git!.remote
      )
        await this.gitService.setRemote(path, "origin", workspace.git!.remote)
      let initializedFromRemote = false
      if (
        (await this.gitService.isInitialSyncPending(path)) &&
        (await this.gitService.getRemote(path, "origin"))
      ) {
        await this.gitService.fetch(path, credentials)
        const branch = workspace.git!.branch || "main"
        if (
          await this.gitService.remoteBranchExists(path, branch, credentials)
        ) {
          if (strategy === "ask") return failure("INITIAL_SYNC_REQUIRED")
          if (strategy === "local")
            return failure(
              "INITIAL_SYNC_LOCAL_REQUIRES_EMPTY_REMOTE: clone into a new workspace or select remote"
            )
          // resetToRemoteBranch records a durable local backup ref before replacing files.
          await this.gitService.resetToRemoteBranch(path, branch, credentials)
          initializedFromRemote = true
          // Do not mark initialization complete until the replacement is valid.
          await workspaceRuntime.prepare(path)
        } else if (
          await this.gitService.remoteBranchExists(path, "*", credentials)
        ) {
          return failure(
            "INITIAL_SYNC_BRANCH_MISSING: clone the existing repository or select an existing remote branch"
          )
        }
        await this.gitService.completeInitialSync(path)
      }
      if (!(await this.gitService.getRemote(path, "origin"))) {
        const status = await this.gitService.status(path)
        if (
          status.modified.length +
          status.untracked.length +
          status.staged.length
        ) {
          await this.gitService.addAll(path)
          await this.gitService.commit(
            path,
            "Auto-sync: Update collections and environments"
          )
        }
        return success()
      }
      const result = await this.gitService.sync(path, credentials, async () => {
        ;(await workspaceRuntime.prepare(path))()
      })
      if (initializedFromRemote) {
        result.pulled = Math.max(1, result.pulled)
        result.worktreeChanged = true
      }
      return result
    })
  }

  /** Fetch updates refs only: no save, commit, worktree application or push. */
  async fetch(): Promise<SyncResult> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled)
      return failure("Git not enabled for this workspace")
    return this.perform(
      "fetch",
      workspace,
      async () => {
        await this.gitService.fetch(workspace.path, this.credentials(workspace))
        return success()
      },
      false,
      false
    )
  }

  async pull(): Promise<SyncResult> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled)
      return failure("Git not enabled for this workspace")
    return this.perform("pull", workspace, () =>
      this.gitService.pull(workspace.path, this.credentials(workspace))
    )
  }
  async push(): Promise<SyncResult> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled)
      return failure("Git not enabled for this workspace")
    return this.perform(
      "push",
      workspace,
      async () => {
        await workspaceRuntime.prepare(workspace.path)
        return this.gitService.push(workspace.path, this.credentials(workspace))
      },
      true,
      false
    )
  }

  /** Shared entry point for checkout, stash and other mutations. The path is captured once. */
  async runWorkspaceOperation<T>(
    action: (path: string) => Promise<T>,
    reload = true
  ): Promise<T> {
    const workspace = this.capture()
    if (!workspace) throw new Error("No workspace selected")
    return workspaceRuntime.mutate(
      workspace.path,
      action.bind(null, workspace.path),
      reload
    )
  }
  async reloadWorkspaceData(): Promise<void> {
    const workspace = this.capture()
    if (!workspace) return
    try {
      await workspaceRuntime.run(workspace.path, async () => {
        ;(await workspaceRuntime.prepare(workspace.path))()
      })
      await this.collections.resumeWorkspace(workspace.path)
      await this.environments.resumeWorkspace(workspace.path)
      this.forWorkspace(workspace).error = null
    } catch (error) {
      this.forWorkspace(workspace).error = String(error)
    }
  }
  async initRepo(): Promise<boolean> {
    const workspace = this.capture()
    if (!workspace) return false
    try {
      await workspaceRuntime.mutate(
        workspace.path,
        () => this.gitService.init(workspace.path, workspace.git?.branch),
        false
      )
      await this.refreshStatus(workspace)
      return true
    } catch (error) {
      this.forWorkspace(workspace).error = String(error)
      return false
    }
  }
  async isRepo(): Promise<boolean> {
    const workspace = this.capture()
    return !!workspace && this.gitService.isRepo(workspace.path)
  }
  async commit(message: string): Promise<string | null> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled) return null
    try {
      const hash = await workspaceRuntime.mutate(
        workspace.path,
        async () => {
          await workspaceRuntime.prepare(workspace.path)
          await this.gitService.addAll(workspace.path)
          return this.gitService.commit(workspace.path, message)
        },
        false
      )
      await this.refreshStatus(workspace)
      return hash
    } catch (error) {
      this.forWorkspace(workspace).error = String(error)
      return null
    }
  }
  async setRemote(url: string): Promise<boolean> {
    const workspace = this.capture()
    if (!workspace) return false
    try {
      await workspaceRuntime.run(workspace.path, () =>
        this.gitService.setRemote(workspace.path, "origin", url)
      )
      return true
    } catch (error) {
      this.forWorkspace(workspace).error = String(error)
      return false
    }
  }

  private async resolve(
    file: string,
    resolution: "ours" | "theirs" | { content: string },
    continueAfter: boolean
  ): Promise<boolean> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled) return false
    const result = await this.perform(
      "sync",
      workspace,
      async () => {
        if (typeof resolution === "string")
          await this.gitService.resolveConflict(
            workspace.path,
            file,
            resolution
          )
        else
          await this.gitService.resolveConflictWithContent(
            workspace.path,
            file,
            resolution.content
          )
        const status = await this.gitService.status(workspace.path)
        if (status.conflicted.length)
          return {
            ...failure("Conflicts remain"),
            conflicts: status.conflicted,
          }
        if (!continueAfter) return success()
        await workspaceRuntime.prepare(workspace.path)
        await this.gitService.continueRebase(workspace.path)
        ;(await workspaceRuntime.prepare(workspace.path))()
        this.forWorkspace(workspace).showConflictModal = false
        const pushed = await this.gitService.push(
          workspace.path,
          this.credentials(workspace)
        )
        return { ...pushed, worktreeChanged: true }
      },
      false,
      continueAfter
    )
    return result.success
  }
  resolveConflict(file: string, resolution: "ours" | "theirs") {
    return this.resolve(file, resolution, false)
  }
  resolveConflictWithContent(file: string, content: string) {
    return this.resolve(file, { content }, false)
  }
  resolveConflictAndContinue(file: string, resolution: "ours" | "theirs") {
    return this.resolve(file, resolution, true)
  }
  resolveConflictWithContentAndContinue(file: string, content: string) {
    return this.resolve(file, { content }, true)
  }
  async continueRebaseAfterConflictResolution(): Promise<SyncResult> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled)
      return failure("Git not enabled for this workspace")
    return this.perform(
      "sync",
      workspace,
      async () => {
        await workspaceRuntime.prepare(workspace.path)
        await this.gitService.continueRebase(workspace.path)
        ;(await workspaceRuntime.prepare(workspace.path))()
        return {
          ...(await this.gitService.push(
            workspace.path,
            this.credentials(workspace)
          )),
          worktreeChanged: true,
        }
      },
      false
    )
  }
  async abortRebase(): Promise<boolean> {
    const workspace = this.capture()
    if (!workspace?.git?.enabled) return false
    return (
      await this.perform(
        "sync",
        workspace,
        async () => {
          await this.gitService.abortRebase(workspace.path)
          return { ...success(), worktreeChanged: true }
        },
        false
      )
    ).success
  }
}
