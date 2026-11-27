import { md5 } from "js-md5"
import type { FileSystemOps } from "./types"
import { getFileSystem } from "./filesystem"
import { trackPersistence } from "./reliability"

export interface DraftRecord<T = unknown> {
  version: 1
  instance: string
  path: string
  kind: string
  updated: string
  base: T
  local: T
}
/** App-local only. Never writes request drafts into the shared workspace. */
export class DraftStore {
  private queue = new Map<string, Promise<unknown>>()
  constructor(
    private fs: FileSystemOps,
    private root: () => Promise<string>
  ) {}
  private async file(instance: string, path: string, kind: string) {
    return this.fs.joinPath(
      await this.root(),
      md5(JSON.stringify([instance, path, kind])) + ".json"
    )
  }
  async read<T>(
    instance: string,
    path: string,
    kind: string
  ): Promise<DraftRecord<T> | undefined> {
    const file = await this.file(instance, path, kind)
    if (!(await this.fs.fileExists(file))) return
    const value = JSON.parse(await this.fs.readFile(file))
    if (
      value.version !== 1 ||
      value.instance !== instance ||
      value.path !== path ||
      value.kind !== kind ||
      !("base" in value) ||
      !("local" in value)
    )
      throw new Error("WORKSPACE_INVALID_DRAFT")
    return value
  }
  write<T>(
    instance: string,
    path: string,
    kind: string,
    data?: { base: T; local: T }
  ) {
    const key = JSON.stringify([instance, path, kind])
    const task = (this.queue.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const file = await this.file(instance, path, kind)
        if (!data) {
          if (await this.fs.fileExists(file)) await this.fs.deleteFile(file)
        } else {
          await this.fs.createDir(await this.root())
          await this.fs.writeFileAtomic(
            file,
            JSON.stringify({
              version: 1,
              instance,
              path,
              kind,
              updated: new Date().toISOString(),
              ...data,
            })
          )
        }
      })
    this.queue.set(key, task)
    void task
      .finally(() => {
        if (this.queue.get(key) === task) this.queue.delete(key)
      })
      .catch(() => {})
    return trackPersistence(task)
  }
}
let store: DraftStore | undefined
export function getDraftStore() {
  return (store ??= new DraftStore(getFileSystem(), async () => {
    const { appLocalDataDir } = await import("@tauri-apps/api/path")
    return getFileSystem().joinPath(await appLocalDataDir(), "workspace-drafts")
  }))
}
export interface SessionDrafts {
  read<T>(path: string): Promise<DraftRecord<T> | undefined>
  write<T>(path: string, data?: { base: T; local: T }): Promise<void>
}
export function sessionDrafts(
  kind: string,
  identity: (path: string) => string | undefined
): SessionDrafts {
  const instance = (path: string) => {
    const id = identity(path)
    if (!id) throw new Error("WORKSPACE_INSTANCE_REQUIRED")
    return id
  }
  return {
    read: (path) => getDraftStore().read(instance(path), path, kind),
    write: (path, data) =>
      getDraftStore().write(instance(path), path, kind, data),
  }
}
