import { md5 } from "js-md5"
import type { FileSystemOps, EnvironmentFile } from "./types"
import { LegacyWorkspaceAdapter, type Collections } from "./legacy"
import {
  canonicalJSON,
  decodeWorkspace,
  encodeWorkspace,
  newID,
  safeRelativePath,
  type FileTree,
  type Snapshot,
  type Manifest,
} from "./protocol"
import { getFileSystem } from "./filesystem"

export interface LocalMigrationState {
  snapshot(): unknown
  apply(snapshot: Snapshot): Promise<void>
  restore(value: unknown): Promise<void>
}
export interface MigrationPreview {
  path: string
  before: FileTree
  after: FileTree
  snapshot: Snapshot
  warnings: string[]
  alreadyMigrated: boolean
}
export type BackupSource = "initialize" | "save" | "migration" | "restore"
export interface BackupInfo {
  format: "v2" | "legacy" | "empty" | "unknown"
  source: BackupSource | "unknown"
  id: string
  updated: string | null
  bytes: number
  files: number
  valid: boolean
  pinned: boolean
  localState: boolean
}
export interface RestorePreview {
  id: string
  before: FileTree
  after: FileTree
  added: string[]
  modified: string[]
  deleted: string[]
}
interface Journal {
  source?: BackupSource
  version: 1
  workspace: string
  before: FileTree
  after: FileTree
  local?: unknown
  backup: string
}
const roots = ["collections", "graphql-collections", "environments"]

/** Filesystem-injected shared data repository; caller holds its workspace operation queue. */
export class WorkspaceRepository {
  private legacy: LegacyWorkspaceAdapter
  constructor(
    private fs: FileSystemOps,
    private recoveryRoot: (path: string) => Promise<string>
  ) {
    this.legacy = new LegacyWorkspaceAdapter(fs)
  }
  private async recovery(path: string) {
    const root = this.fs.joinPath(await this.recoveryRoot(path), md5(path))
    const normalize = (value: string) =>
      value.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
    if (
      normalize(root) === normalize(path) ||
      normalize(root).startsWith(normalize(path) + "/")
    )
      throw new Error("WORKSPACE_RECOVERY_LOCATION_UNSAFE")
    return root
  }
  private async journalPath(path: string) {
    return this.fs.joinPath(await this.recovery(path), "pending.json")
  }
  private async assertReady(path: string) {
    if (await this.fs.fileExists(await this.journalPath(path)))
      throw new Error("WORKSPACE_RECOVERY_REQUIRED")
  }
  async initializeBlank(path: string, name: string): Promise<void> {
    await this.assertReady(path)
    const before = await this.scan(path)
    if (Object.keys(before).length) throw new Error("WORKSPACE_EXTERNAL_EDIT")
    const after = encodeWorkspace(
      { collections: { rest: [], graphql: [] }, environments: [] },
      {
        version: 2,
        id: newID(),
        name,
        collectionOrder: { rest: [], graphql: [] },
      }
    )
    await this.transaction(
      path,
      before,
      after,
      undefined,
      undefined,
      "initialize"
    )
  }

  async scan(path: string): Promise<FileTree> {
    const tree: FileTree = {}
    const checkLink = async (relative: string) => {
      if (await this.fs.isSymlink?.(this.fs.joinPath(path, relative)))
        throw new Error(`WORKSPACE_SYMLINK: ${relative}`)
    }
    const walk = async (relative: string) => {
      const full = this.fs.joinPath(path, relative)
      await checkLink(relative)
      if (!(await this.fs.dirExists(full))) return
      for (const name of (await this.fs.readDir(full)).sort()) {
        if (name.startsWith(".")) continue
        const next = `${relative}/${name}`,
          file = this.fs.joinPath(path, next)
        safeRelativePath(next)
        await checkLink(next)
        if (await this.fs.dirExists(file)) await walk(next)
        else if (name.endsWith(".json"))
          tree[next] = await this.fs.readFile(file)
      }
    }
    for (const root of roots) await walk(root)
    await checkLink("auk-workspace.json")
    const manifest = this.fs.joinPath(path, "auk-workspace.json")
    if (await this.fs.fileExists(manifest))
      tree["auk-workspace.json"] = await this.fs.readFile(manifest)
    return tree
  }
  async read(path: string): Promise<Snapshot> {
    await this.assertReady(path)
    const tree = await this.scan(path)
    if ("auk-workspace.json" in tree) {
      await this.assertReady(path)
      return decodeWorkspace(tree).snapshot
    }
    return {
      collections: await this.legacy.readCollectionsSnapshot(path),
      environments: await this.legacy.readEnvironments(path),
    }
  }
  async saveCollections(path: string, collections: Collections) {
    await this.assertReady(path)
    const tree = await this.scan(path)
    if (!("auk-workspace.json" in tree))
      return this.saveLegacy(path, tree, (stage) =>
        this.legacy.writeCollectionsSnapshot(stage, collections)
      )
    await this.assertReady(path)
    const old = decodeWorkspace(tree)
    await this.transaction(
      path,
      tree,
      encodeWorkspace({ ...old.snapshot, collections }, old.manifest, old.index)
    )
  }
  async saveEnvironments(path: string, environments: EnvironmentFile[]) {
    await this.assertReady(path)
    const tree = await this.scan(path)
    if (!("auk-workspace.json" in tree))
      return this.saveLegacy(path, tree, (stage) =>
        this.legacy.writeEnvironments(stage, environments)
      )
    await this.assertReady(path)
    const old = decodeWorkspace(tree)
    await this.transaction(
      path,
      tree,
      encodeWorkspace(
        { ...old.snapshot, environments },
        old.manifest,
        old.index
      )
    )
  }
  private async validateCandidate(path: string) {
    const tree = await this.scan(path)
    if ("auk-workspace.json" in tree) decodeWorkspace(tree)
    else {
      await this.legacy.readCollectionsSnapshot(path)
      await this.legacy.readEnvironments(path)
    }
  }

  /** Compatibility writes also use the recoverable batch transaction, without upgrading format. */
  private async saveLegacy(
    path: string,
    before: FileTree,
    edit: (stage: string) => Promise<void>
  ) {
    await this.validateCandidate(path)
    const stage = this.fs.joinPath(
      await this.recovery(path),
      `legacy-${newID()}`
    )
    await this.fs.createDir(stage)
    try {
      await this.writeTree(stage, {}, before)
      await edit(stage)
      await this.validateCandidate(stage)
      return await this.transaction(path, before, await this.scan(stage))
    } finally {
      await this.fs.deleteDir(stage).catch(() => {})
    }
  }

  async previewMigration(
    path: string,
    name: string
  ): Promise<MigrationPreview> {
    await this.assertReady(path)
    const before = await this.scan(path)
    if ("auk-workspace.json" in before)
      return {
        path,
        before,
        after: before,
        snapshot: decodeWorkspace(before).snapshot,
        warnings: [],
        alreadyMigrated: true,
      }
    // Do not silently drop old metadata that the legacy UI model cannot represent.
    const allowedMeta = new Set([
      "version",
      "v",
      "id",
      "_ref_id",
      "name",
      "description",
      "auth",
      "headers",
      "variables",
      "createdAt",
      "updatedAt",
    ])
    for (const [file, text] of Object.entries(before)) {
      if (
        !(
          file.endsWith("/_collection.json") ||
          /\/requests\/[^/]+\.json$/.test(file) ||
          /^environments\/[^/]+\.json$/.test(file)
        )
      )
        throw new Error(`MIGRATION_UNSUPPORTED_FILE: ${file}`)
      let raw: any
      try {
        raw = JSON.parse(text)
      } catch {
        throw new Error(`WORKSPACE_INVALID_FILE: ${file}`)
      }
      if (
        file.endsWith("/_collection.json") &&
        Object.keys(raw).some((k) => !allowedMeta.has(k))
      )
        throw new Error(`MIGRATION_UNKNOWN_FIELDS: ${file}`)
      if (
        file.endsWith("/_collection.json") &&
        raw.variables?.some((v: any) =>
          Object.keys(v).some(
            (key) =>
              ![
                "id",
                "secretRef",
                "key",
                "secret",
                "initialValue",
                "currentValue",
              ].includes(key)
          )
        )
      )
        throw new Error(`MIGRATION_UNKNOWN_FIELDS: ${file}`)
      if (
        file.startsWith("environments/") &&
        (Object.keys(raw).some(
          (k) =>
            ![
              "version",
              "id",
              "name",
              "variables",
              "createdAt",
              "updatedAt",
            ].includes(k)
        ) ||
          raw.variables?.some((v: any) =>
            Object.keys(v).some(
              (k) => !["id", "secretRef", "key", "value", "secret"].includes(k)
            )
          ))
      )
        throw new Error(`MIGRATION_UNKNOWN_FIELDS: ${file}`)
    }
    const snapshot = await this.read(path)
    const seen = new Set<string>()
    const preserve = (value?: string) => {
      if (value && /^[A-Za-z0-9_-]+$/.test(value) && !seen.has(value)) {
        seen.add(value)
        return value
      }
      if (value)
        throw new Error(
          "MIGRATION_AMBIGUOUS_ID: repair duplicate or invalid IDs before migrating"
        )
      const result = newID()
      seen.add(result)
      return result
    }
    const walk = (values: Collections["rest"]) =>
      values.forEach((c) => {
        c._ref_id = preserve(c._ref_id ?? c.id)
        c.variables.forEach((v) => {
          v.id = preserve(v.id)
          if (v.secret) v.secretRef ??= v.id
        })
        c.requests.forEach((r) => {
          r._ref_id = preserve(r._ref_id ?? (r as any).id)
        })
        walk(c.folders)
      })
    walk(snapshot.collections.rest)
    walk(snapshot.collections.graphql)
    snapshot.environments.forEach((e) => {
      e.id = preserve(e.id)
      e.variables.forEach((v) => {
        v.id = preserve(v.id)
        if (v.secret) v.secretRef ??= v.id
      })
    })
    const manifest: Manifest = {
      version: 2,
      id: preserve(),
      name,
      collectionOrder: { rest: [], graphql: [] },
    }
    const after = encodeWorkspace(snapshot, manifest)
    return {
      path,
      before,
      after,
      snapshot,
      warnings: [
        "Legacy order follows the currently visible filename order; historical manual order cannot be inferred.",
        "Literal credentials in request/auth/header fields remain shared. Use secret environment variables before publishing.",
      ],
      alreadyMigrated: false,
    }
  }
  async migrate(
    preview: MigrationPreview,
    local?: LocalMigrationState
  ): Promise<string | undefined> {
    if (preview.alreadyMigrated) return
    await this.assertReady(preview.path)
    if (
      canonicalJSON(await this.scan(preview.path)) !==
      canonicalJSON(preview.before)
    )
      throw new Error("MIGRATION_PREVIEW_STALE")
    decodeWorkspace(preview.after)
    return this.transaction(
      preview.path,
      preview.before,
      preview.after,
      local,
      preview.snapshot,
      "migration"
    )
  }
  private async writeTree(path: string, current: FileTree, target: FileTree) {
    // Manifest last. A pending journal blocks readers until all files are installed.
    const names = Object.keys(target).sort(
      (a, b) =>
        Number(a === "auk-workspace.json") -
          Number(b === "auk-workspace.json") || a.localeCompare(b)
    )
    for (const file of names) {
      safeRelativePath(file)
      if (current[file] !== target[file])
        await this.fs.writeFileAtomic(
          this.fs.joinPath(path, file),
          target[file]
        )
    }
    for (const file of Object.keys(current))
      if (!(file in target))
        await this.fs.deleteFile(this.fs.joinPath(path, safeRelativePath(file)))
    // Legacy readers recognize directory names. Remove only now-empty ancestors of
    // deleted JSON files, otherwise a rename resurrects an empty old collection.
    const emptyCandidates = new Set<string>()
    for (const file of Object.keys(current)) {
      if (file in target) continue
      let directory = file.slice(0, file.lastIndexOf("/"))
      while (directory.includes("/")) {
        emptyCandidates.add(directory)
        directory = directory.slice(0, directory.lastIndexOf("/"))
      }
    }
    for (const relative of [...emptyCandidates].sort(
      (a, b) => b.length - a.length
    )) {
      const directory = this.fs.joinPath(path, relative)
      if (
        (await this.fs.dirExists(directory)) &&
        !(await this.fs.readDir(directory)).length
      )
        await this.fs.deleteDir(directory)
    }
  }
  private async transaction(
    path: string,
    before: FileTree,
    after: FileTree,
    local?: LocalMigrationState,
    snapshot?: Snapshot,
    source: BackupSource = "save"
  ): Promise<string | undefined> {
    if (canonicalJSON(before) === canonicalJSON(after)) return
    await this.assertReady(path)
    if (canonicalJSON(await this.scan(path)) !== canonicalJSON(before))
      throw new Error("WORKSPACE_EXTERNAL_EDIT")
    const root = await this.recovery(path)
    await this.fs.createDir(root)
    const backup = this.fs.joinPath(root, `backup-${newID()}.json`)
    const journal: Journal = {
      version: 1,
      source,
      workspace: path,
      before,
      after,
      ...(local ? { local: local.snapshot() } : {}),
      backup,
    }
    await this.fs.writeFileAtomic(backup, canonicalJSON(journal))
    const stage = this.fs.joinPath(root, `stage-${newID()}`)
    const pending = await this.journalPath(path)
    try {
      await this.writeTree(stage, {}, after)
      await this.validateCandidate(stage)
      await this.fs.writeFileAtomic(pending, canonicalJSON(journal))
    } catch (error) {
      // Installation has not started. Clean candidates without touching live files.
      await this.fs.deleteDir(stage).catch(() => {})
      throw error
    }
    try {
      await this.writeTree(path, before, after)
      await this.validateCandidate(path)
      if (local && snapshot) await local.apply(snapshot)
      await this.fs.deleteFile(pending)
      // Maintenance is best effort; a successful data write must remain successful.
      await this.fs
        .writeFileAtomic(
          backup + ".meta",
          canonicalJSON({ updated: new Date().toISOString(), pinned: false })
        )
        .catch(() => {})
      await this.pruneBackups(path, this.fs.getBaseName(backup)).catch(() => {})
      return backup
    } catch (error) {
      try {
        await this.writeTree(path, await this.scan(path), before)
        if (local) await local.restore(journal.local)
        await this.fs.deleteFile(pending)
      } catch {
        throw new Error("WORKSPACE_RECOVERY_REQUIRED")
      }
      throw error
    } finally {
      // A failed cleanup cannot turn an installed, validated snapshot into a failed save.
      await this.fs.deleteDir(stage).catch(() => {})
    }
  }
  private validateBackupTree(tree: FileTree) {
    if (!tree || typeof tree !== "object" || Array.isArray(tree))
      throw new Error("WORKSPACE_INVALID_BACKUP")
    for (const [file, value] of Object.entries(tree)) {
      safeRelativePath(file)
      if (
        typeof value !== "string" ||
        (file !== "auk-workspace.json" &&
          !roots.some(
            (root) => file.startsWith(root + "/") && file.endsWith(".json")
          ))
      )
        throw new Error("WORKSPACE_INVALID_BACKUP")
    }
    if ("auk-workspace.json" in tree) decodeWorkspace(tree)
  }
  private backupFile(root: string, id: string) {
    if (!/^backup-[a-zA-Z0-9-]+\.json$/.test(id))
      throw new Error("WORKSPACE_INVALID_BACKUP")
    return this.fs.joinPath(root, id)
  }
  private async readBackup(path: string, id: string): Promise<Journal> {
    const record = JSON.parse(
      await this.fs.readFile(this.backupFile(await this.recovery(path), id))
    )
    if (record.version !== 1 || record.workspace !== path)
      throw new Error("WORKSPACE_INVALID_BACKUP")
    this.validateBackupTree(record.before)
    this.validateBackupTree(record.after)
    return record
  }
  async listBackups(path: string): Promise<BackupInfo[]> {
    const root = await this.recovery(path)
    if (!(await this.fs.dirExists(root))) return []
    const result: BackupInfo[] = []
    for (const id of await this.fs.readDir(root)) {
      if (!/^backup-[a-zA-Z0-9-]+\.json$/.test(id)) continue
      const item: BackupInfo = {
        id,
        format: "unknown",
        source: "unknown",
        updated: null,
        bytes: 0,
        files: 0,
        valid: false,
        pinned: false,
        localState: false,
      }
      try {
        const raw = await this.fs.readFile(this.backupFile(root, id))
        item.bytes = new TextEncoder().encode(raw).length
        const record = await this.readBackup(path, id)
        item.files = Object.keys(record.before).length
        item.localState = record.local !== undefined
        item.valid = true
        item.format =
          "auk-workspace.json" in record.before
            ? "v2"
            : Object.keys(record.before).length
              ? "legacy"
              : "empty"
        if (
          ["initialize", "save", "migration", "restore"].includes(
            record.source ?? ""
          )
        )
          item.source = record.source!
        if (await this.fs.fileExists(this.backupFile(root, id) + ".meta")) {
          const meta = JSON.parse(
            await this.fs.readFile(this.backupFile(root, id) + ".meta")
          )
          item.updated =
            typeof meta.updated === "string" &&
            Number.isFinite(Date.parse(meta.updated))
              ? meta.updated
              : null
          item.pinned = meta.pinned === true
        }
      } catch {
        /* A corrupt backup remains visible and is never automatically deleted. */
      }
      result.push(item)
    }
    return result.sort((a, b) =>
      (b.updated ?? "").localeCompare(a.updated ?? "")
    )
  }
  async pinBackup(path: string, id: string, pinned: boolean) {
    await this.assertReady(path)
    const item = (await this.listBackups(path)).find((entry) => entry.id === id)
    if (!item?.valid) throw new Error("WORKSPACE_INVALID_BACKUP")
    await this.fs.writeFileAtomic(
      this.backupFile(await this.recovery(path), id) + ".meta",
      canonicalJSON({ updated: item.updated, pinned })
    )
  }
  async deleteBackup(path: string, id: string) {
    await this.assertReady(path)
    const file = this.backupFile(await this.recovery(path), id)
    await this.fs.deleteFile(file)
    if (await this.fs.fileExists(file + ".meta"))
      await this.fs.deleteFile(file + ".meta")
  }
  async previewRestore(path: string, id: string): Promise<RestorePreview> {
    await this.assertReady(path)
    const record = await this.readBackup(path, id)
    const before = await this.scan(path),
      after = record.before
    return {
      id,
      before,
      after,
      added: Object.keys(after).filter((file) => !(file in before)),
      modified: Object.keys(after).filter(
        (file) => file in before && before[file] !== after[file]
      ),
      deleted: Object.keys(before).filter((file) => !(file in after)),
    }
  }
  async restoreBackup(path: string, preview: RestorePreview) {
    const record = await this.readBackup(path, preview.id)
    if (canonicalJSON(record.before) !== canonicalJSON(preview.after))
      throw new Error("WORKSPACE_EXTERNAL_EDIT")
    this.validateBackupTree(preview.after)
    return this.transaction(
      path,
      preview.before,
      preview.after,
      undefined,
      undefined,
      "restore"
    )
  }
  /** Keep at most 30 unpinned dated backups, and at most 30 days; never touch pending recovery. */
  async pruneBackups(path: string, preserve?: string, now = Date.now()) {
    await this.assertReady(path)
    let kept = 0
    for (const item of await this.listBackups(path)) {
      if (!item.valid || item.pinned || !item.updated) continue
      if (
        (++kept > 30 || now - Date.parse(item.updated) > 30 * 86400000) &&
        item.id !== preserve
      )
        await this.deleteBackup(path, item.id)
    }
  }
  async recover(path: string, local?: LocalMigrationState): Promise<void> {
    const pending = await this.journalPath(path)
    if (!(await this.fs.fileExists(pending))) return
    let journal: Journal
    try {
      journal = JSON.parse(await this.fs.readFile(pending))
      if (
        journal.version !== 1 ||
        journal.workspace !== path ||
        !journal.before ||
        !journal.after
      )
        throw new Error()
      for (const tree of [journal.before, journal.after])
        for (const [file, value] of Object.entries(tree)) {
          safeRelativePath(file)
          if (
            typeof value !== "string" ||
            (file !== "auk-workspace.json" &&
              !roots.some(
                (root) => file.startsWith(root + "/") && file.endsWith(".json")
              ))
          )
            throw new Error()
        }
    } catch {
      throw new Error("WORKSPACE_INVALID_RECOVERY_RECORD")
    }
    if (journal.local !== undefined && !local)
      throw new Error("WORKSPACE_LOCAL_RECOVERY_REQUIRED")
    // Refuse rollback over unrelated edits made after the interrupted transaction.
    const current = await this.scan(path)
    for (const [file, value] of Object.entries(current))
      if (value !== journal.before[file] && value !== journal.after[file])
        throw new Error("WORKSPACE_RECOVERY_EXTERNAL_EDIT")
    for (const file of Object.keys(journal.before))
      if (file in journal.after && !(file in current))
        throw new Error("WORKSPACE_RECOVERY_EXTERNAL_EDIT")
    await this.writeTree(path, current, journal.before)
    if (local && journal.local !== undefined) await local.restore(journal.local)
    await this.fs.deleteFile(pending)
  }
}
let repository: WorkspaceRepository | undefined
export function getWorkspaceRepository() {
  return (repository ??= new WorkspaceRepository(getFileSystem(), async () => {
    const { appLocalDataDir } = await import("@tauri-apps/api/path")
    return getFileSystem().joinPath(
      await appLocalDataDir(),
      "workspace-recovery"
    )
  }))
}
