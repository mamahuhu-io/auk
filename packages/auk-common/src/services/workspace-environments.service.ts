import { sessionDrafts } from "./workspace-storage/drafts"
import { Service } from "dioc"
import { watch, type WatchStopHandle } from "vue"
import type { Subscription } from "rxjs"
import type { Environment } from "@auk/data"
import {
  environmentsStore,
  environments$,
  replaceEnvironments,
  selectedEnvironmentIndex$,
  setSelectedEnvironmentIndex,
} from "~/store/environments"
import {
  initializeWorkspaceStore,
  updateWorkspace,
  useWorkspaceStore,
} from "~/store/workspace"
import { getFileSystem } from "./workspace-storage/filesystem"
import type { EnvironmentFile } from "./workspace-storage/types"
import { getWorkspaceRepository } from "./workspace-storage/repository"
import { WorkspaceDataSession } from "./workspace-storage/data-session"
import { workspaceRuntime } from "./workspace-storage/runtime"
import { SecretEnvironmentService } from "./secret-environment.service"
import { CurrentValueService } from "./current-environment-value.service"

export class WorkspaceEnvironmentsService extends Service {
  public static readonly ID = "WORKSPACE_ENVIRONMENTS_SERVICE"
  private fs = getFileSystem()
  private secrets = this.bind(SecretEnvironmentService)
  private currentValues = this.bind(CurrentValueService)
  private subscription?: Subscription
  private selectionSubscription?: Subscription
  private displayedPath?: string
  private modernPaths = new Set<string>()
  private stop?: WatchStopHandle
  private unwatch?: () => void
  private unregister?: () => void
  private generation = 0
  private metadata = new Map<string, EnvironmentFile>()
  private session = new WorkspaceDataSession<EnvironmentFile[]>(
    "environments",
    (path) => this.read(path),
    (path, data) => this.write(path, data),
    (data) => this.applyEnvironments(data),
    sessionDrafts("environments", (path) => {
      const workspace = useWorkspaceStore().workspaces.value.find(
        (w) => w.path === path
      )
      return workspace?.instanceId ?? workspace?.id
    })
  )

  get hasWorkspace() {
    return !!this.session.path
  }
  get isLoading() {
    return this.session.isApplying
  }

  override onServiceInit() {
    this.unregister = workspaceRuntime.register("environments", this.session)
    this.subscription = environments$.subscribe(() => {
      if (this.session.isApplying) return
      this.session.changed(
        environmentsStore.value.environments.map((env) => this.toFile(env))
      )
    })
    const { currentWorkspace, isInitialized } = useWorkspaceStore()
    this.selectionSubscription = selectedEnvironmentIndex$.subscribe(
      (selection) => {
        const workspace = currentWorkspace.value
        if (
          !workspace ||
          workspace.path !== this.session.path ||
          this.session.isApplying
        )
          return
        const id =
          selection.type === "WORKSPACE_ENV"
            ? environmentsStore.value.environments[selection.index]?.id
            : undefined
        if (workspace.settings?.defaultEnvironment === id) return
        void updateWorkspace(workspace.id, {
          settings: { ...workspace.settings, defaultEnvironment: id },
        }).catch((error) => this.session.report(workspace.path, error))
      }
    )

    this.stop = watch(
      () => [isInitialized.value, currentWorkspace.value?.path] as const,
      async ([ready, path]) => {
        if (!ready || !path) return
        try {
          if (this.session.path !== path)
            await this.session.activate(
              path,
              () => currentWorkspace.value?.path === path
            )
          if (currentWorkspace.value?.path === path)
            await this.setupWatcher(path)
        } catch (error) {
          this.session.report(path, error)
          if (currentWorkspace.value?.path === path)
            await this.setupWatcher(path).catch((failure) =>
              this.session.report(path, failure)
            )
        }
      },
      { immediate: true }
    )
    void initializeWorkspaceStore().catch(console.error)
  }

  onServiceDestroy() {
    this.generation++
    this.stop?.()
    this.unwatch?.()
    this.unregister?.()
    this.subscription?.unsubscribe()
    this.selectionSubscription?.unsubscribe()
    this.session.dispose()
  }

  private async setupWatcher(path: string) {
    const generation = ++this.generation
    this.unwatch?.()
    const stop = await this.fs.watch(path, (event) => {
      if (generation !== this.generation) return
      if (
        event.paths.length &&
        event.paths.every((file) => /[/\\]\.git(?:[/\\]|$)/.test(file))
      )
        return
      workspaceRuntime.scheduleReload(path, (error) =>
        this.session.report(path, error)
      )
    })
    if (generation !== this.generation) stop()
    else this.unwatch = stop
  }

  private applyEnvironments(data: EnvironmentFile[]) {
    const { currentWorkspace } = useWorkspaceStore()
    const selected = environmentsStore.value.selectedEnvironmentIndex
    const previousID =
      this.displayedPath === this.session.path &&
      selected.type === "WORKSPACE_ENV"
        ? environmentsStore.value.environments[selected.index]?.id
        : undefined
    const id =
      previousID ?? currentWorkspace.value?.settings?.defaultEnvironment
    replaceEnvironments(data.map((env) => this.toEnvironment(env)))
    const index = data.findIndex((env) => env.id === id)
    setSelectedEnvironmentIndex(
      index < 0 ? { type: "NO_ENV_SELECTED" } : { type: "WORKSPACE_ENV", index }
    )
    this.displayedPath = this.session.path
  }

  private toFile(env: Environment): EnvironmentFile {
    if (this.session.path && this.modernPaths.has(this.session.path))
      for (const variable of env.variables) variable.id ??= crypto.randomUUID()
    const previous = this.metadata.get(`${this.session.path}:${env.id}`)
    return {
      version: 1,
      id: env.id,
      name: env.name,
      variables: env.variables.map((v) => ({
        id: v.id,
        secretRef: v.secretRef,
        key: v.key,
        value: v.secret ? "" : v.initialValue,
        secret: v.secret,
      })),
      createdAt: previous?.createdAt ?? new Date().toISOString(),
      updatedAt: previous?.updatedAt ?? new Date().toISOString(),
    }
  }

  private toEnvironment(file: EnvironmentFile): Environment {
    this.metadata.set(`${this.session.path}:${file.id}`, file)
    const secrets = this.secrets.getSecretEnvironment(file.id)
    const values = this.currentValues.getEnvironment(file.id)
    return {
      v: 2,
      id: file.id,
      name: file.name,
      variables: file.variables.map((variable, index) => {
        // Stable IDs for v2; legacy files retain the key/index compatibility guard.
        if (variable.secret) {
          const secret = secrets?.find((v) =>
            variable.id
              ? v.variableId === variable.id
              : v.varIndex === index && v.key === variable.key
          )
          return {
            id: variable.id,
            secretRef: variable.secretRef,
            key: variable.key,
            secret: true as const,
            initialValue: secret?.initialValue ?? "",
            currentValue: secret?.value ?? "",
          }
        }
        const local = values?.find((v) =>
          variable.id
            ? v.variableId === variable.id
            : v.varIndex === index && v.key === variable.key
        )
        return {
          id: variable.id,
          secretRef: variable.secretRef,
          key: variable.key,
          secret: false as const,
          initialValue: variable.value,
          currentValue: local?.currentValue ?? variable.value,
        }
      }),
    }
  }

  private async read(path: string) {
    const data = await getWorkspaceRepository().read(path)
    if (await this.fs.fileExists(this.fs.joinPath(path, "auk-workspace.json")))
      this.modernPaths.add(path)
    else this.modernPaths.delete(path)
    return data.environments
  }
  private async write(path: string, data: EnvironmentFile[]) {
    await getWorkspaceRepository().saveEnvironments(path, data)
  }

  async saveEnvironmentsToWorkspace(path: string) {
    await workspaceRuntime.run(path, () => this.session.flush(path))
  }
  async loadEnvironmentsFromWorkspace(path: string) {
    await this.session.activate(path)
  }
  async resumeWorkspace(path: string) {
    if (useWorkspaceStore().currentWorkspace.value?.path !== path) return
    this.session.select(path)
    await this.setupWatcher(path)
  }
  async forceSave(path = this.session.path) {
    if (path) await this.saveEnvironmentsToWorkspace(path)
  }
  async forceReload(path = this.session.path) {
    if (path)
      await workspaceRuntime.run(path, async () => {
        ;(await workspaceRuntime.prepare(path))()
      })
  }
}
