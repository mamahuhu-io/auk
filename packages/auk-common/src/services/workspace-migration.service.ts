import { Service } from "dioc"
import { Store } from "~/kernel/store"
import * as E from "fp-ts/Either"
import { useWorkspaceStore } from "~/store/workspace"
import { getFileSystem } from "./workspace-storage/filesystem"
import {
  getWorkspaceRepository,
  type MigrationPreview,
  type LocalMigrationState,
} from "./workspace-storage/repository"
import { workspaceRuntime } from "./workspace-storage/runtime"
import { SecretEnvironmentService } from "./secret-environment.service"
import { CurrentValueService } from "./current-environment-value.service"
import { WorkspaceCollectionsService } from "./workspace-collections.service"
import { WorkspaceEnvironmentsService } from "./workspace-environments.service"
import { getGitService } from "./git/tauri-git"

export class WorkspaceMigrationService extends Service {
  public static readonly ID = "WORKSPACE_MIGRATION_SERVICE"
  private secrets = this.bind(SecretEnvironmentService)
  private values = this.bind(CurrentValueService)
  override onServiceInit() {
    this.bind(WorkspaceCollectionsService)
    this.bind(WorkspaceEnvironmentsService)
  }
  private repository = getWorkspaceRepository()
  private current() {
    const workspace = useWorkspaceStore().currentWorkspace.value
    if (!workspace) throw new Error("WORKSPACE_REQUIRED")
    return JSON.parse(JSON.stringify(workspace)) as typeof workspace
  }
  private async checkGit(path: string) {
    const fs = getFileSystem()
    // A .git indirection can refer outside the directory; refuse migration of linked worktrees for now.
    if (await fs.fileExists(fs.joinPath(path, ".git")))
      throw new Error("MIGRATION_LINKED_WORKTREE_UNSUPPORTED")
    if (!(await fs.dirExists(fs.joinPath(path, ".git")))) return
    for (const marker of [
      "rebase-merge",
      "rebase-apply",
      "MERGE_HEAD",
      "CHERRY_PICK_HEAD",
      "REVERT_HEAD",
      "index.lock",
    ]) {
      const file = fs.joinPath(path, ".git", marker)
      if ((await fs.dirExists(file)) || (await fs.fileExists(file)))
        throw new Error("MIGRATION_GIT_OPERATION_IN_PROGRESS")
    }
    if ((await getGitService().getConflicts(path)).length)
      throw new Error("MIGRATION_GIT_CONFLICTS")
  }
  private local(instanceId: string): LocalMigrationState {
    const prefix = `workspace:${encodeURIComponent(instanceId)}:`
    const snapshot = () =>
      JSON.parse(
        JSON.stringify({
          secrets: Object.fromEntries(
            [...this.secrets.secretEnvironments].filter(
              ([k]) => k.startsWith(prefix) || !k.startsWith("workspace:")
            )
          ),
          values: Object.fromEntries(
            [...this.values.environments].filter(
              ([k]) => k.startsWith(prefix) || !k.startsWith("workspace:")
            )
          ),
        })
      )
    const persist = async () => {
      for (const [key, value] of [
        [
          "secretEnvironments",
          this.secrets.persistableSecretEnvironments.value,
        ],
        ["currentEnvironmentValue", this.values.persistableEnvironments.value],
      ] as const) {
        const result = await Store.set("persistence.v1", key, value)
        if (E.isLeft(result))
          throw new Error("WORKSPACE_LOCAL_STATE_SAVE_FAILED")
      }
    }
    return {
      snapshot,
      apply: async ({ environments, collections }) => {
        const scopes: Array<{
          id: string
          aliases?: string[]
          variables: Array<{
            id?: string
            key: string
            secret: boolean
            initialValue?: string
            currentValue?: string
          }>
        }> = [...environments]
        const collect = (
          items: typeof collections.rest,
          parent: number[] = []
        ) =>
          items.forEach((c, index) => {
            const indices = [...parent, index]
            // Old numeric collection keys are ambiguous between nested folders and protocols.
            for (const alias of [indices.join("/"), String(index)])
              if (
                this.secrets.secretEnvironments.has(prefix + alias) ||
                this.values.environments.has(prefix + alias) ||
                this.secrets.secretEnvironments.has(alias) ||
                this.values.environments.has(alias)
              )
                throw new Error("MIGRATION_AMBIGUOUS_COLLECTION_BINDING")
            scopes.push({
              id: c._ref_id!,
              aliases: c.id && c.id !== c._ref_id ? [c.id] : [],
              variables: c.variables,
            })
            collect(c.folders, indices)
          })
        collect(collections.rest)
        collect(collections.graphql)
        for (const env of scopes) {
          const secretKey = prefix + env.id
          if (
            !this.secrets.secretEnvironments.has(secretKey) &&
            !this.secrets.secretEnvironments.has(env.id)
          ) {
            const embedded = env.variables.flatMap((v, varIndex) =>
              v.secret && (v.currentValue || v.initialValue)
                ? [
                    {
                      variableId: v.id,
                      key: v.key,
                      varIndex,
                      value: v.currentValue ?? v.initialValue ?? "",
                      initialValue: v.initialValue,
                    },
                  ]
                : []
            )
            if (embedded.length)
              this.secrets.secretEnvironments.set(secretKey, embedded)
          }
          if (
            !this.values.environments.has(secretKey) &&
            !this.values.environments.has(env.id)
          ) {
            const local = env.variables.flatMap((v, varIndex) =>
              !v.secret &&
              v.currentValue !== undefined &&
              v.currentValue !== v.initialValue
                ? [
                    {
                      variableId: v.id,
                      key: v.key,
                      varIndex,
                      currentValue: v.currentValue,
                      isSecret: false,
                    },
                  ]
                : []
            )
            if (local.length) this.values.environments.set(secretKey, local)
          }

          for (const map of [
            this.secrets.secretEnvironments,
            this.values.environments,
          ]) {
            const key = prefix + env.id
            const sourceKeys = [
              ...new Set([
                key,
                env.id,
                ...(env.aliases ?? []).flatMap((id) => [prefix + id, id]),
              ]),
            ].filter((id) => map.has(id))
            const source = sourceKeys.length
              ? map.get(sourceKeys[0])
              : undefined
            if (!source) continue
            if (
              sourceKeys.some(
                (id) => JSON.stringify(map.get(id)) !== JSON.stringify(source)
              )
            )
              throw new Error("MIGRATION_AMBIGUOUS_LOCAL_BINDING")
            const bindings = source.map((value) => {
              const variable = env.variables[value.varIndex]
              if (value.variableId) return value
              if (!variable || variable.key !== value.key)
                throw new Error("MIGRATION_AMBIGUOUS_LOCAL_BINDING")
              return { ...value, variableId: variable.id }
            })
            ;(map as Map<string, any[]>).set(key, bindings)
            for (const original of sourceKeys)
              if (original !== key) map.delete(original)
          }
        }
        await persist()
      },
      restore: async (value) => {
        const saved = value as ReturnType<typeof snapshot>
        for (const [map, records] of [
          [this.secrets.secretEnvironments, saved.secrets],
          [this.values.environments, saved.values],
        ] as const) {
          for (const key of map.keys())
            if (key.startsWith(prefix) || !key.startsWith("workspace:"))
              map.delete(key)
          for (const [key, values] of Object.entries(records))
            (map as Map<string, any>).set(key, values)
        }
        await persist()
      },
    }
  }
  async preview() {
    const workspace = this.current()
    return workspaceRuntime.run(workspace.path, async () => {
      await this.checkGit(workspace.path)
      await workspaceRuntime.flush(workspace.path)
      return this.repository.previewMigration(workspace.path, workspace.name)
    })
  }
  async migrate(preview: MigrationPreview) {
    const workspace = this.current()
    if (workspace.path !== preview.path)
      throw new Error("MIGRATION_WORKSPACE_CHANGED")
    return workspaceRuntime.mutate(workspace.path, async () => {
      await this.checkGit(workspace.path)
      return this.repository.migrate(
        preview,
        this.local(workspace.instanceId ?? workspace.id)
      )
    })
  }
  async recover() {
    const workspace = this.current()
    await workspaceRuntime.mutate(
      workspace.path,
      async () => {
        await this.checkGit(workspace.path)
        await this.repository.recover(
          workspace.path,
          this.local(workspace.instanceId ?? workspace.id)
        )
      },
      true,
      false
    )
    await this.bind(WorkspaceCollectionsService).resumeWorkspace(workspace.path)
    await this.bind(WorkspaceEnvironmentsService).resumeWorkspace(
      workspace.path
    )
  }
}
