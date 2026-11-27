import { sessionDrafts } from "./workspace-storage/drafts"
import { Service } from "dioc"
import { watch, type WatchStopHandle } from "vue"
import { Subscription } from "rxjs"
import { getWorkspaceRepository } from "./workspace-storage/repository"
import type { AukCollection } from "@auk/data"
import type { Collections } from "./workspace-storage/legacy"
import {
  restCollectionStore,
  graphqlCollectionStore,
  setRESTCollections,
  setGraphqlCollections,
} from "~/store/collections"
import { useWorkspaceStore, initializeWorkspaceStore } from "~/store/workspace"
import { getFileSystem } from "./workspace-storage/filesystem"
import type { FileSystemOps } from "./workspace-storage/types"
import { workspaceRuntime } from "./workspace-storage/runtime"
import { WorkspaceDataSession } from "./workspace-storage/data-session"

/** Workspace collections use the shared repository, preserving legacy compatibility. */
export class WorkspaceCollectionsService extends Service {
  public static readonly ID = "WORKSPACE_COLLECTIONS_SERVICE"
  private fs: FileSystemOps = getFileSystem()
  private subscriptions: Subscription[] = []
  private watches: Array<() => void> = []
  private stop?: WatchStopHandle
  private unregister?: () => void
  private watchGeneration = 0
  private session = new WorkspaceDataSession<Collections>(
    "collections",
    (path) => this.readAll(path),
    (path, data) => this.writeAll(path, data),
    (data) => {
      setRESTCollections(data.rest)
      setGraphqlCollections(data.graphql)
    },
    sessionDrafts("collections", (path) => {
      const workspace = useWorkspaceStore().workspaces.value.find(
        (w) => w.path === path
      )
      return workspace?.instanceId ?? workspace?.id
    })
  )

  override onServiceInit() {
    this.unregister = workspaceRuntime.register("collections", this.session)
    const changed = () => {
      if (this.session.isApplying) return
      const identify = (values: AukCollection[]) =>
        values.forEach((c) => {
          c._ref_id ??= c.id ?? crypto.randomUUID()
          c.variables.forEach((v) => {
            v.id ??= crypto.randomUUID()
          })
          c.requests.forEach((r) => {
            r._ref_id ??= crypto.randomUUID()
          })
          identify(c.folders)
        })
      identify(restCollectionStore.value.state)
      identify(graphqlCollectionStore.value.state)
      this.session.changed({
        rest: restCollectionStore.value.state,
        graphql: graphqlCollectionStore.value.state,
      })
    }
    this.subscriptions = [
      restCollectionStore.subject$.subscribe(changed),
      graphqlCollectionStore.subject$.subscribe(changed),
    ]
    const { currentWorkspace, isInitialized } = useWorkspaceStore()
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
            await this.setupWatchers(path)
        } catch (error) {
          this.session.report(path, error)
          if (currentWorkspace.value?.path === path)
            await this.setupWatchers(path).catch((failure) =>
              this.session.report(path, failure)
            )
        }
      },
      { immediate: true }
    )
    void initializeWorkspaceStore().catch(console.error)
  }

  onServiceDestroy() {
    this.stop?.()
    this.unregister?.()
    this.session.dispose()
    this.watchGeneration++
    this.watches.forEach((stop) => stop())
    this.subscriptions.forEach((subscription) => subscription.unsubscribe())
  }

  private async setupWatchers(path: string) {
    const generation = ++this.watchGeneration
    this.watches.forEach((stop) => stop())
    this.watches = []
    const stop = await this.fs.watch(path, (event) => {
      if (generation !== this.watchGeneration) return
      if (
        event.paths.length &&
        event.paths.every((file) => /[/\\]\.git(?:[/\\]|$)/.test(file))
      )
        return
      workspaceRuntime.scheduleReload(path, (error) =>
        this.session.report(path, error)
      )
    })
    if (generation !== this.watchGeneration) stop()
    else this.watches.push(stop)
  }

  private async readAll(path: string) {
    return (await getWorkspaceRepository().read(path)).collections
  }
  private async writeAll(path: string, data: Collections) {
    await getWorkspaceRepository().saveCollections(path, data)
  }

  async saveAllCollectionsToWorkspace(path: string) {
    await workspaceRuntime.run(path, () => this.session.flush(path))
  }
  async saveCollectionsToWorkspace(path: string, _type: keyof Collections) {
    await this.saveAllCollectionsToWorkspace(path)
  }
  async loadAllCollectionsFromWorkspace(path: string) {
    await this.session.activate(path)
  }
  async loadCollectionsFromWorkspace(path: string, _type: keyof Collections) {
    await this.loadAllCollectionsFromWorkspace(path)
  }
  async resumeWorkspace(path: string) {
    if (useWorkspaceStore().currentWorkspace.value?.path !== path) return
    this.session.select(path)
    await this.setupWatchers(path)
  }
  async forceSave(path = this.session.path) {
    if (path) await this.saveAllCollectionsToWorkspace(path)
  }
  async forceReload(path = this.session.path) {
    if (path)
      await workspaceRuntime.run(path, async () => {
        ;(await workspaceRuntime.prepare(path))()
      })
  }
}
