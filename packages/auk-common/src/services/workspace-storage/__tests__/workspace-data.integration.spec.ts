import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { tmpdir } from "node:os"
import { TestContainer } from "dioc/testing"

vi.mock("@tauri-apps/api/path", async () => ({
  appLocalDataDir: async () => root + "-local",
}))

vi.mock("~/kernel/store", async () => ({
  Store: { set: vi.fn(async () => ({ _tag: "Right", right: undefined })) },
}))

vi.mock("~/platform/desktop/tauri", async () => {
  const fs = await import("node:fs/promises")
  const path = await import("node:path")
  return {
    pathAPI: path,
    fsAPI: {
      lstat: async (p: string) => ({
        isSymlink: (await fs.lstat(p)).isSymbolicLink(),
      }),
      readTextFile: (p: string) => fs.readFile(p, "utf8"),
      writeTextFile: fs.writeFile,
      rename: fs.rename,
      mkdir: fs.mkdir,
      remove: (p: string, options: any) => fs.rm(p, options),
      exists: async (p: string) => {
        try {
          await fs.access(p)
          return true
        } catch (e: any) {
          if (e.code === "ENOENT") return false
          throw e
        }
      },
      stat: async (p: string) => {
        const info = await fs.stat(p)
        return { isFile: info.isFile(), isDirectory: info.isDirectory() }
      },
      readDir: async (p: string) =>
        (await fs.readdir(p)).map((name) => ({ name })),
      watch: async () => () => {},
    },
  }
})
vi.mock("~/store/workspace", async () => {
  const { ref } = await import("vue")
  const currentWorkspace = ref<any>(null),
    isInitialized = ref(false)
  return {
    useWorkspaceStore: () => ({
      currentWorkspace,
      isInitialized,
      workspaces: {
        get value() {
          return [
            { id: "a", instanceId: "a", path: root },
            { id: "b", instanceId: "b", path: root + "/clone-b" },
            { id: "b", path: root + "/selection-b" },
            { id: "empty", instanceId: "empty", path: root + "/empty" },
            ...(currentWorkspace.value ? [currentWorkspace.value] : []),
          ]
        },
      },
    }),
    initializeWorkspaceStore: async () => {},
    updateWorkspace: vi.fn(async () => {}),
  }
})
vi.mock("~/store/collections", async () => {
  const { BehaviorSubject } = await import("rxjs")
  const make = () => {
    const store = {
      value: { state: [] as any[] },
      subject$: new BehaviorSubject<any[]>([]),
    }
    return store
  }
  const restCollectionStore = make(),
    graphqlCollectionStore = make()
  return {
    restCollectionStore,
    graphqlCollectionStore,
    setRESTCollections: (data: any[]) => {
      restCollectionStore.value.state = data
      restCollectionStore.subject$.next(data)
    },
    setGraphqlCollections: (data: any[]) => {
      graphqlCollectionStore.value.state = data
      graphqlCollectionStore.subject$.next(data)
    },
  }
})
vi.mock("~/store/environments", async () => {
  const { BehaviorSubject } = await import("rxjs")
  const environments$ = new BehaviorSubject<any[]>([])
  const selectedEnvironmentIndex$ = new BehaviorSubject<any>({
    type: "NO_ENV_SELECTED",
  })
  const environmentsStore = {
    value: {
      environments: [] as any[],
      selectedEnvironmentIndex: selectedEnvironmentIndex$.value,
    },
  }
  return {
    environments$,
    environmentsStore,
    selectedEnvironmentIndex$,
    setSelectedEnvironmentIndex: (selection: any) => {
      environmentsStore.value.selectedEnvironmentIndex = selection
      selectedEnvironmentIndex$.next(selection)
    },
    replaceEnvironments: (data: any[]) => {
      environmentsStore.value.environments = data
      environments$.next(data)
    },
  }
})

let root: string
let services: Array<{ onServiceDestroy(): void }> = []
const fixture = path.resolve(
  "src/services/workspace-storage/__tests__/fixtures/legacy"
)
const requestFile = "collections/Users/requests/000-Get user.json"
const envFile = "environments/development-env-dev0.json"
const readJSON = async (file: string) =>
  JSON.parse(await fs.readFile(file, "utf8"))

async function setup() {
  const { WorkspaceCollectionsService } =
    await import("~/services/workspace-collections.service")
  const { WorkspaceEnvironmentsService } =
    await import("~/services/workspace-environments.service")
  const { SecretEnvironmentService } =
    await import("~/services/secret-environment.service")
  const { CurrentValueService } =
    await import("~/services/current-environment-value.service")
  const { workspaceRuntime } = await import("../runtime")
  const { useWorkspaceStore } = await import("~/store/workspace")
  const collections = await import("~/store/collections")
  const environments = await import("~/store/environments")
  const { registerEnvironmentLookup } = await import("../variable-identity")
  registerEnvironmentLookup(
    () => environments.environmentsStore.value.environments
  )
  const container = new TestContainer()
  const cs = container.bind(WorkspaceCollectionsService),
    es = container.bind(WorkspaceEnvironmentsService)
  services.push(cs, es)
  useWorkspaceStore().currentWorkspace.value = {
    id: "a",
    name: "Workspace A",
    instanceId: "a",
    path: root,
  } as any
  await cs.loadAllCollectionsFromWorkspace(root)
  await es.loadEnvironmentsFromWorkspace(root)
  return {
    container,
    cs,
    es,
    collections,
    environments,
    workspaceRuntime,
    currentWorkspace: useWorkspaceStore().currentWorkspace,
    secrets: container.bind(SecretEnvironmentService),
    currentValues: container.bind(CurrentValueService),
  }
}

beforeEach(async () => {
  vi.resetModules()
  root = await fs.mkdtemp(path.join(tmpdir(), "auk-batch-a-data-"))
  await fs.cp(fixture, root, { recursive: true })
})
afterEach(async () => {
  services.forEach((service) => service.onServiceDestroy())
  services = []
  await fs.rm(root, { recursive: true, force: true })
  await fs.rm(root + "-local", { recursive: true, force: true })
})

describe("legacy workspace real-file regressions", () => {
  it("persists repeated edits of an existing environment and reloads them", async () => {
    const { es, environments } = await setup()
    for (const value of ["first", "second"]) {
      const next = structuredClone(
        environments.environmentsStore.value.environments
      )
      next[0].variables[0].initialValue = value
      environments.replaceEnvironments(next)
      await es.forceSave()
      expect(
        (await readJSON(path.join(root, envFile))).variables[0].value
      ).toBe(value)
    }
    await es.forceReload()
    expect(
      environments.environmentsStore.value.environments[0].variables[0]
        .initialValue
    ).toBe("second")
  })

  it("flushes pending requests before a Git operation and does not write unchanged files", async () => {
    const { cs, collections, workspaceRuntime } = await setup()
    const next = structuredClone(collections.restCollectionStore.value.state)
    next[0].requests[0].endpoint = "https://example.test/edited"
    collections.setRESTCollections(next)
    await workspaceRuntime.mutate(root, async () => {
      expect((await readJSON(path.join(root, requestFile))).endpoint).toBe(
        "https://example.test/edited"
      )
    })
    const before = (await fs.stat(path.join(root, requestFile))).mtimeMs
    await cs.forceSave()
    expect((await fs.stat(path.join(root, requestFile))).mtimeMs).toBe(before)
  })

  it("keeps edits made during Git while applying independent incoming changes", async () => {
    const { cs, collections, workspaceRuntime } = await setup()
    await workspaceRuntime.mutate(root, async () => {
      const remote = await readJSON(path.join(root, requestFile))
      remote.endpoint = "https://remote.test"
      await fs.writeFile(path.join(root, requestFile), JSON.stringify(remote))
      const local = structuredClone(collections.restCollectionStore.value.state)
      local[0].requests[0].description = "edited while syncing"
      collections.setRESTCollections(local)
    })
    const request = collections.restCollectionStore.value.state[0].requests[0]
    expect(request.endpoint).toBe("https://remote.test")
    expect(request.description).toBe("edited while syncing")
    await cs.forceSave()
    expect((await readJSON(path.join(root, requestFile))).description).toBe(
      "edited while syncing"
    )
  })

  it("blocks overlapping edits without overwriting local memory or the remote file", async () => {
    const { cs, collections, workspaceRuntime } = await setup()
    await expect(
      workspaceRuntime.mutate(root, async () => {
        const remote = await readJSON(path.join(root, requestFile))
        remote.endpoint = "remote"
        await fs.writeFile(path.join(root, requestFile), JSON.stringify(remote))
        const local = structuredClone(
          collections.restCollectionStore.value.state
        )
        local[0].requests[0].endpoint = "local"
        collections.setRESTCollections(local)
      })
    ).rejects.toThrow("WORKSPACE_EDIT_CONFLICT")
    expect(
      collections.restCollectionStore.value.state[0].requests[0].endpoint
    ).toBe("local")
    await expect(cs.forceSave()).rejects.toThrow("WORKSPACE_RELOAD_REQUIRED")
    expect((await readJSON(path.join(root, requestFile))).endpoint).toBe(
      "remote"
    )
  })

  it("invalid JSON does not replace memory or get deleted by a later edit", async () => {
    const { cs, collections } = await setup()
    await fs.writeFile(path.join(root, requestFile), "{invalid")
    await expect(cs.forceReload()).rejects.toThrow("Cannot load request")
    const next = structuredClone(collections.restCollectionStore.value.state)
    expect(next[0].requests).toHaveLength(1)
    next[0].name = "Renamed"
    collections.setRESTCollections(next)
    await expect(cs.forceSave()).rejects.toThrow("WORKSPACE_RELOAD_REQUIRED")
    expect(await fs.readFile(path.join(root, requestFile), "utf8")).toBe(
      "{invalid"
    )
  })

  it("does not apply valid collections if an environment in the same reload is broken", async () => {
    const { cs, collections } = await setup()
    const remote = await readJSON(path.join(root, requestFile))
    remote.endpoint = "new"
    await fs.writeFile(path.join(root, requestFile), JSON.stringify(remote))
    await fs.writeFile(path.join(root, envFile), "invalid")
    await expect(cs.forceReload()).rejects.toThrow("Cannot load environment")
    expect(
      collections.restCollectionStore.value.state[0].requests[0].endpoint
    ).toBe("https://example.test/users/1")
  })

  it("rejects same-name legacy directories before writing anything", async () => {
    const { cs, collections } = await setup()
    const next = structuredClone(collections.restCollectionStore.value.state)
    next.push({ ...structuredClone(next[0]), _ref_id: "second" })
    collections.setRESTCollections(next)
    await expect(cs.forceSave()).rejects.toThrow("WORKSPACE_PATH_COLLISION")
    expect((await readJSON(path.join(root, requestFile))).endpoint).toBe(
      "https://example.test/users/1"
    )
  })

  it("keeps environment values and secret/current-value maps isolated between clones", async () => {
    const {
      cs,
      es,
      currentWorkspace,
      workspaceRuntime,
      secrets,
      currentValues,
      environments,
    } = await setup()
    secrets.addSecretEnvironment("env-dev00001", [
      { key: "token", varIndex: 1, value: "a-secret" },
    ])
    currentValues.addEnvironment("env-dev00001", [
      {
        key: "base_url",
        varIndex: 0,
        currentValue: "a-local",
        isSecret: false,
      },
    ])
    const b = path.join(root, "clone-b")
    await fs.cp(fixture, b, { recursive: true })
    await workspaceRuntime.switch(root, b, async () => {
      currentWorkspace.value = { id: "b", instanceId: "b", path: b } as any
    })
    expect(secrets.getSecretEnvironment("env-dev00001")).toBeUndefined()
    expect(currentValues.getEnvironment("env-dev00001")).toBeUndefined()
    const next = structuredClone(
      environments.environmentsStore.value.environments
    )
    next[0].variables[0].initialValue = "b-only"
    environments.replaceEnvironments(next)
    await es.forceSave()
    expect((await readJSON(path.join(root, envFile))).variables[0].value).toBe(
      "https://example.test"
    )
    expect((await readJSON(path.join(b, envFile))).variables[0].value).toBe(
      "b-only"
    )
    await workspaceRuntime.switch(b, root, async () => {
      currentWorkspace.value = { id: "a", instanceId: "a", path: root } as any
    })
    expect(secrets.getSecretEnvironment("env-dev00001")?.[0].value).toBe(
      "a-secret"
    )
    await cs.forceSave()
  })
  it("directory read errors cannot turn into an empty workspace", async () => {
    const { cs, collections } = await setup()
    const readDir = vi
      .spyOn((cs as any).fs, "readDir")
      .mockRejectedValue(new Error("permission denied"))
    await expect(cs.forceReload()).rejects.toThrow("permission denied")
    expect(
      collections.restCollectionStore.value.state[0].requests
    ).toHaveLength(1)
    readDir.mockRestore()
    await cs.forceReload()
    await cs.forceSave()
    expect((await readJSON(path.join(root, requestFile))).name).toBe("Get user")
  })

  it("an empty second workspace does not inherit the first workspace's environments", async () => {
    const { currentWorkspace, workspaceRuntime, environments } = await setup()
    const empty = path.join(root, "empty")
    await fs.mkdir(empty)
    await workspaceRuntime.switch(root, empty, async () => {
      currentWorkspace.value = { id: "empty", path: empty } as any
    })
    expect(environments.environmentsStore.value.environments).toEqual([])
  })
  it("restores each workspace's selected environment by ID", async () => {
    const { currentWorkspace, workspaceRuntime, environments, es } =
      await setup()
    currentWorkspace.value!.settings = {
      defaultEnvironment: "env-dev00001",
    } as any
    await es.forceReload()
    expect(
      environments.environmentsStore.value.selectedEnvironmentIndex
    ).toEqual({ type: "WORKSPACE_ENV", index: 0 })
    const b = path.join(root, "selection-b")
    await fs.cp(fixture, b, { recursive: true })
    await workspaceRuntime.switch(root, b, async () => {
      currentWorkspace.value = { id: "b", path: b } as any
    })
    expect(
      environments.environmentsStore.value.selectedEnvironmentIndex.type
    ).toBe("NO_ENV_SELECTED")
    await workspaceRuntime.switch(b, root, async () => {
      currentWorkspace.value = {
        id: "a",
        path: root,
        settings: { defaultEnvironment: "env-dev00001" },
      } as any
    })
    expect(
      environments.environmentsStore.value.selectedEnvironmentIndex
    ).toEqual({ type: "WORKSPACE_ENV", index: 0 })
  })
  it("migrates through the desktop service and retains stable local bindings after reorder and reload", async () => {
    const { container, es, secrets, currentValues, environments } =
      await setup()
    const { WorkspaceMigrationService } =
      await import("~/services/workspace-migration.service")
    const { WorkspaceExecutionService } =
      await import("~/services/workspace-execution.service")
    const migration = container.bind(WorkspaceMigrationService)
    secrets.addSecretEnvironment("env-dev00001", [
      { key: "token", varIndex: 1, value: "private-token" },
    ])
    currentValues.addEnvironment("env-dev00001", [
      {
        key: "base_url",
        varIndex: 0,
        currentValue: "local-url",
        isSecret: false,
      },
    ])
    const preview = await migration.preview()
    await migration.migrate(preview)
    const env = environments.environmentsStore.value.environments[0]
    const secretID = env.variables[1].id
    expect(secrets.getSecretEnvironment("env-dev00001")?.[0].variableId).toBe(
      secretID
    )
    const changed = structuredClone(env)
    changed.variables.reverse()
    changed.variables[0].key = "renamed-token"
    environments.replaceEnvironments([changed])
    await es.forceSave()
    await es.forceReload()
    const resolved = container
      .bind(WorkspaceExecutionService)
      .resolve(environments.environmentsStore.value.environments[0])
    expect(resolved.variables[0].currentValue).toBe("private-token")
    expect(resolved.variables[1].currentValue).toBe("local-url")
    const { getWorkspaceRepository } = await import("../repository")
    const tree = await getWorkspaceRepository().scan(root)
    expect(JSON.stringify(tree)).not.toContain("private-token")
    expect(JSON.stringify(tree)).not.toContain("local-url")
    expect((await migration.preview()).alreadyMigrated).toBe(true)
  })
  it("resolves only the selected collection tree and never binds a recreated variable to a deleted secret", async () => {
    const { container, secrets, collections } = await setup()
    const { WorkspaceExecutionService } =
      await import("~/services/workspace-execution.service")
    const current = structuredClone(
      collections.restCollectionStore.value.state[0]
    )
    current.variables = [
      {
        id: "collection-secret",
        key: "token",
        secret: true,
        initialValue: "",
        currentValue: "",
      },
    ]
    secrets.addSecretEnvironment(current._ref_id!, [
      {
        variableId: "collection-secret",
        key: "token",
        value: "collection-token",
        varIndex: 0,
      },
    ])
    const other = {
      ...structuredClone(current),
      _ref_id: "unselected",
      variables: [{ ...current.variables[0], id: "missing-secret" }],
    }
    const resolver = container.bind(WorkspaceExecutionService)
    const resolved = resolver.resolveCollectionSelection(
      [other, current],
      current._ref_id!
    )!
    expect(resolved.variables[0].currentValue).toBe("collection-token")
    expect(current.variables[0].currentValue).toBe("")
    current.variables[0].id = "recreated-variable"
    expect(() =>
      resolver.resolveCollectionSelection([current], current._ref_id!)
    ).toThrow("WORKSPACE_SECRET_MISSING")
  })
})
