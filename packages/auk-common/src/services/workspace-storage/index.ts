/**
 * Workspace Storage Service Implementation
 * Git-friendly file structure for collections and environments
 */

import type {
  WorkspaceStorageService,
  WorkspaceList,
  Workspace,
  FileSystemOps,
} from "./types"
import { WorkspaceListSchema } from "./types"
import { getFileSystem } from "./filesystem"
import { WorkspaceRepository } from "./repository"
import { Store } from "~/kernel/store"
import * as E from "fp-ts/Either"

// Constants for file/directory names
const WORKSPACE_LIST_KEY = "workspaces"
const WORKSPACE_NAMESPACE = "workspace.v1"
const COLLECTIONS_DIR = "collections"
const ENVIRONMENTS_DIR = "environments"
const GITIGNORE_FILE = ".gitignore"
const AUK_GITIGNORE_START = "# --- AUK managed: workspace sync (start) ---"
const AUK_GITIGNORE_END = "# --- AUK managed: workspace sync (end) ---"
const AUK_GITIGNORE_LINES = [
  "# Secrets (never commit)",
  "*.secret.json",
  "secrets/",
  "",
  "# Local state",
  ".local/",
  "*.local.json",
  "",
  "# System files",
  ".DS_Store",
  "Thumbs.db",
]

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

// Store initialization state
let storeInitialized = false
let storeInitPromise: Promise<void> | null = null

/**
 * Initialize the Store (must be called before using Store operations)
 */
async function ensureStoreInit(): Promise<void> {
  if (storeInitialized) return

  if (!storeInitPromise) {
    storeInitPromise = (async () => {
      const result = await Store.init()
      if (E.isLeft(result)) throw new Error("WORKSPACE_REGISTRY_INIT_FAILED")
      storeInitialized = true
    })().catch((error) => {
      storeInitPromise = null
      throw error
    })
  }

  await storeInitPromise
}

/**
 * Generate a unique ID
 */
function generateId(): string {
  return crypto.randomUUID()
}

/**
 * Get current ISO timestamp
 */
function now(): string {
  return new Date().toISOString()
}

/**
 * Workspace Storage Service Implementation
 */
export class WorkspaceStorageServiceImpl implements WorkspaceStorageService {
  private fs: FileSystemOps
  private workspaceListCache: WorkspaceList | null = null

  constructor(fs?: FileSystemOps) {
    this.fs = fs || getFileSystem()
  }

  private getManagedGitignoreBlock(): string {
    return [
      AUK_GITIGNORE_START,
      ...AUK_GITIGNORE_LINES,
      AUK_GITIGNORE_END,
    ].join("\n")
  }

  private mergeGitignoreContent(existingContent: string): string {
    const normalizedExisting = existingContent.replace(/\r\n/g, "\n")
    const managedBlock = this.getManagedGitignoreBlock()
    const managedBlockRegex = new RegExp(
      `${escapeRegExp(AUK_GITIGNORE_START)}[\\s\\S]*?${escapeRegExp(AUK_GITIGNORE_END)}`,
      "m"
    )

    if (managedBlockRegex.test(normalizedExisting)) {
      return `${normalizedExisting.replace(managedBlockRegex, managedBlock).trimEnd()}\n`
    }

    const trimmed = normalizedExisting.trimEnd()
    if (!trimmed) return `${managedBlock}\n`
    return `${trimmed}\n\n${managedBlock}\n`
  }

  private async ensureWorkspaceGitignore(workspacePath: string): Promise<void> {
    const gitignorePath = this.fs.joinPath(workspacePath, GITIGNORE_FILE)
    const managedBlock = `${this.getManagedGitignoreBlock()}\n`

    try {
      const exists = await this.fs.fileExists(gitignorePath)
      if (!exists) {
        await this.fs.writeFile(gitignorePath, managedBlock)
        return
      }

      const currentContent = await this.fs.readFile(gitignorePath)
      const mergedContent = this.mergeGitignoreContent(currentContent)
      if (mergedContent !== currentContent.replace(/\r\n/g, "\n")) {
        await this.fs.writeFile(gitignorePath, mergedContent)
      }
    } catch (error) {
      console.warn("Failed to ensure workspace .gitignore:", error)
    }
  }

  // ==================== Workspace Management ====================

  async getWorkspaceList(): Promise<WorkspaceList> {
    if (this.workspaceListCache) {
      return this.workspaceListCache
    }

    await ensureStoreInit()

    const result = await Store.get<WorkspaceList>(
      WORKSPACE_NAMESPACE,
      WORKSPACE_LIST_KEY
    )
    if (E.isLeft(result)) throw new Error("WORKSPACE_REGISTRY_READ_FAILED")
    if (result.right !== undefined && result.right !== null) {
      const parsed = WorkspaceListSchema.safeParse(result.right)
      if (!parsed.success) throw new Error("WORKSPACE_REGISTRY_INVALID")
      const ids = parsed.data.workspaces.map((workspace) => workspace.id)
      if (new Set(ids).size !== ids.length)
        throw new Error("WORKSPACE_REGISTRY_INVALID")
      parsed.data.workspaces = parsed.data.workspaces.map((workspace) => ({
        ...workspace,
        instanceId: workspace.instanceId ?? workspace.id,
      }))
      const instances = parsed.data.workspaces.map(
        (workspace) => workspace.instanceId
      )
      if (new Set(instances).size !== instances.length)
        throw new Error("WORKSPACE_REGISTRY_INVALID")
      this.workspaceListCache = parsed.data
      return parsed.data
    }

    // Return default empty list
    const defaultList: WorkspaceList = {
      version: 1,
      currentWorkspaceId: undefined,
      workspaces: [],
    }
    return defaultList
  }

  async saveWorkspaceList(list: WorkspaceList): Promise<void> {
    await ensureStoreInit()

    const validated = WorkspaceListSchema.parse(list)
    try {
      const result = await Store.set(
        WORKSPACE_NAMESPACE,
        WORKSPACE_LIST_KEY,
        validated
      )
      if (E.isLeft(result)) {
        throw new Error(`Failed to save workspace list: ${String(result.left)}`)
      }
    } catch (error) {
      throw error
    }
    this.workspaceListCache = validated
  }

  async getCurrentWorkspace(): Promise<Workspace | null> {
    const list = await this.getWorkspaceList()
    if (!list.currentWorkspaceId) return null
    return list.workspaces.find((w) => w.id === list.currentWorkspaceId) || null
  }

  async setCurrentWorkspace(workspaceId: string): Promise<void> {
    const list = await this.getWorkspaceList()
    const workspace = list.workspaces.find((w) => w.id === workspaceId)
    if (!workspace) {
      throw new Error(`Workspace not found: ${workspaceId}`)
    }
    await this.saveWorkspaceList({ ...list, currentWorkspaceId: workspaceId })
  }

  async createWorkspace(
    name: string,
    path: string,
    options?: Partial<Workspace>
  ): Promise<Workspace> {
    const workspace: Workspace = {
      version: 1,
      id: generateId(),
      name,
      path,
      description: options?.description,
      git: options?.git,
      settings: options?.settings,
      createdAt: now(),
      updatedAt: now(),
    }

    workspace.instanceId = workspace.id

    // Only genuinely empty directories are initialized; existing formats are never upgraded here.
    const entries = (await this.fs.dirExists(path))
      ? await this.fs.readDir(path)
      : []
    const blank = entries.every(
      (entry) => entry === ".git" || entry === ".gitignore"
    )

    // Create workspace directory structure
    await this.fs.createDir(path)
    await this.fs.createDir(this.fs.joinPath(path, COLLECTIONS_DIR))
    await this.fs.createDir(this.fs.joinPath(path, ENVIRONMENTS_DIR))

    // Create or merge .gitignore managed section without overwriting user content
    await this.ensureWorkspaceGitignore(path)

    if (blank) {
      const repository = new WorkspaceRepository(this.fs, async () => {
        const { appLocalDataDir } = await import("@tauri-apps/api/path")
        return this.fs.joinPath(await appLocalDataDir(), "workspace-recovery")
      })
      await repository.initializeBlank(path, name)
    }

    // Add to workspace list
    const list = await this.getWorkspaceList()
    await this.saveWorkspaceList({
      ...list,
      workspaces: [...list.workspaces, workspace],
      currentWorkspaceId: list.currentWorkspaceId ?? workspace.id,
    })

    return workspace
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    const list = await this.getWorkspaceList()
    const index = list.workspaces.findIndex((w) => w.id === workspaceId)
    if (index === -1) {
      throw new Error(`Workspace not found: ${workspaceId}`)
    }

    if (list.workspaces.length <= 1) {
      throw new Error("Cannot delete the last workspace")
    }

    const remaining = list.workspaces.filter((item) => item.id !== workspaceId)
    await this.saveWorkspaceList({
      ...list,
      workspaces: remaining,
      currentWorkspaceId:
        list.currentWorkspaceId === workspaceId
          ? remaining[0]?.id
          : list.currentWorkspaceId,
    })
  }
}

// Singleton instance
let storageServiceInstance: WorkspaceStorageServiceImpl | null = null

export function getWorkspaceStorageService(): WorkspaceStorageServiceImpl {
  if (!storageServiceInstance) {
    storageServiceInstance = new WorkspaceStorageServiceImpl()
  }
  return storageServiceInstance
}
