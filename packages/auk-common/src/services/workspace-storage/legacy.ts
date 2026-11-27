import { md5 } from "js-md5"
import {
  type AukCollection,
  makeCollection,
  AukRESTRequest,
  AukGQLRequest,
} from "@auk/data"
import type { FileSystemOps, EnvironmentFile } from "./types"
import { EnvironmentFileSchema } from "./types"
export type Collections = { rest: AukCollection[]; graphql: AukCollection[] }
const directory = { rest: "collections", graphql: "graphql-collections" }
const sanitize = (name: string) =>
  name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .trim()
    .slice(0, 100) || "unnamed"

const sanitizeEnvironment = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "unnamed"
const content = (env: EnvironmentFile) =>
  JSON.stringify({ id: env.id, name: env.name, variables: env.variables })
// Keep legacy fields that a domain-version parser does not recognize. Migration must
// explicitly reject or map them, rather than erase them during a compatibility read.
function preserveUnknown(original: any, parsed: any): any {
  if (Array.isArray(original) && Array.isArray(parsed))
    return parsed.map((value, index) => preserveUnknown(original[index], value))
  if (
    original &&
    parsed &&
    typeof original === "object" &&
    typeof parsed === "object" &&
    !Array.isArray(original) &&
    !Array.isArray(parsed)
  ) {
    const result = { ...original }
    for (const [key, value] of Object.entries(parsed))
      result[key] = preserveUnknown(original[key], value)
    return result
  }
  return parsed
}
export class LegacyWorkspaceAdapter {
  constructor(private fs: FileSystemOps) {}
  async readCollectionsSnapshot(path: string): Promise<Collections> {
    return {
      rest: await this.readCollections(path, "rest"),
      graphql: await this.readCollections(path, "graphql"),
    }
  }

  private async containsData(path: string): Promise<boolean> {
    for (const name of await this.fs.readDir(path)) {
      if (name.startsWith(".")) continue
      const full = this.fs.joinPath(path, name)
      if (await this.fs.dirExists(full)) {
        if (await this.containsData(full)) return true
      } else if (name.endsWith(".json")) return true
    }
    return false
  }

  private async readCollections(
    path: string,
    type: keyof Collections
  ): Promise<AukCollection[]> {
    const root = this.fs.joinPath(path, directory[type])
    if (!(await this.fs.dirExists(root))) return []
    const collections: AukCollection[] = []
    for (const entry of (await this.fs.readDir(root)).sort()) {
      if (entry.startsWith(".")) continue
      const full = this.fs.joinPath(root, entry)
      if ((await this.fs.dirExists(full)) && (await this.containsData(full)))
        collections.push(await this.readCollection(full, type, entry))
    }
    return collections
  }

  private async readCollection(
    path: string,
    type: keyof Collections,
    identity: string
  ): Promise<AukCollection> {
    const metaPath = this.fs.joinPath(path, "_collection.json")
    const meta = (await this.fs.fileExists(metaPath))
      ? JSON.parse(await this.fs.readFile(metaPath))
      : { name: this.fs.getBaseName(path) }
    if (!meta || typeof meta !== "object" || typeof meta.name !== "string")
      throw new Error(`Invalid collection: ${metaPath}`)
    const requests: AukCollection["requests"] = []
    const requestsPath = this.fs.joinPath(path, "requests")
    if (await this.fs.dirExists(requestsPath)) {
      for (const file of (await this.fs.readDir(requestsPath)).sort()) {
        if (!file.endsWith(".json") || file.startsWith(".")) continue
        const full = this.fs.joinPath(requestsPath, file)
        try {
          const raw = JSON.parse(await this.fs.readFile(full))
          if (!raw || typeof raw !== "object" || typeof raw.name !== "string")
            throw new Error("Invalid request shape")
          raw._ref_id ??=
            raw.id ?? `legacy-${md5(`${type}/${identity}/${file}`)}`
          const parsed =
            type === "rest"
              ? AukRESTRequest.safeParse(raw)
              : AukGQLRequest.safeParse(raw)
          if (parsed.type !== "ok")
            throw new Error("Unsupported or invalid request schema")
          requests.push(preserveUnknown(raw, parsed.value))
        } catch (error) {
          throw new Error(`Cannot load request ${full}: ${String(error)}`)
        }
      }
    }
    const folders: AukCollection[] = []
    for (const entry of (await this.fs.readDir(path)).sort()) {
      if (
        entry.startsWith(".") ||
        entry === "requests" ||
        entry === "_collection.json"
      )
        continue
      const full = this.fs.joinPath(path, entry)
      if ((await this.fs.dirExists(full)) && (await this.containsData(full)))
        folders.push(
          await this.readCollection(full, type, `${identity}/${entry}`)
        )
    }
    return makeCollection({
      ...meta,
      _ref_id:
        meta._ref_id ?? meta.id ?? `legacy-${md5(`${type}/${identity}`)}`,
      name: meta.name,
      description: meta.description ?? null,
      auth: meta.auth ?? { authType: "inherit", authActive: false },
      headers: meta.headers ?? [],
      variables: meta.variables ?? [],
      requests,
      folders,
    })
  }

  private validateNames(
    collections: AukCollection[],
    parent: string,
    nested = false
  ) {
    const names = new Set<string>()
    for (const collection of collections) {
      const name = sanitize(collection.name).toLowerCase()
      if (
        names.has(name) ||
        (nested && ["requests", "_collection.json"].includes(name))
      )
        throw new Error(`WORKSPACE_PATH_COLLISION: ${parent}/${name}`)
      names.add(name)
      this.validateNames(collection.folders, `${parent}/${name}`, true)
    }
  }

  async writeCollectionsSnapshot(path: string, data: Collections) {
    // Preflight the whole snapshot and existing files before changing any file.
    this.validateNames(data.rest, directory.rest)
    this.validateNames(data.graphql, directory.graphql)
    await this.readCollectionsSnapshot(path)
    for (const type of ["rest", "graphql"] as const) {
      const root = this.fs.joinPath(path, directory[type])
      await this.fs.createDir(root)
      const keep = new Set<string>()
      for (const collection of data[type])
        keep.add(await this.writeCollection(root, collection))
      await this.cleanDirectories(root, keep)
    }
  }

  private async writeJSON(path: string, value: unknown) {
    const content = JSON.stringify(value, null, 2)
    if (
      (await this.fs.fileExists(path)) &&
      (await this.fs.readFile(path)) === content
    )
      return
    await this.fs.writeFileAtomic(path, content)
  }

  private async writeCollection(
    root: string,
    collection: AukCollection
  ): Promise<string> {
    const name = sanitize(collection.name)
    const path = this.fs.joinPath(root, name)
    await this.fs.createDir(path)
    const {
      requests: _requests,
      folders: _folders,
      v: _version,
      ...meta
    } = collection
    await this.writeJSON(this.fs.joinPath(path, "_collection.json"), meta)
    const requestsPath = this.fs.joinPath(path, "requests")
    await this.fs.createDir(requestsPath)
    const requests = new Set<string>()
    for (const [index, request] of collection.requests.entries()) {
      const file = `${String(index).padStart(3, "0")}-${sanitize(request.name)}.json`
      requests.add(file)
      await this.writeJSON(this.fs.joinPath(requestsPath, file), request)
    }
    for (const file of await this.fs.readDir(requestsPath)) {
      if (
        !file.startsWith(".") &&
        file.endsWith(".json") &&
        !requests.has(file)
      )
        await this.fs.deleteFile(this.fs.joinPath(requestsPath, file))
    }
    const folders = new Set(["requests"])
    for (const folder of collection.folders)
      folders.add(await this.writeCollection(path, folder))
    await this.cleanDirectories(path, folders)
    return name
  }

  private async cleanDirectories(path: string, keep: Set<string>) {
    for (const entry of await this.fs.readDir(path)) {
      if (entry.startsWith(".") || keep.has(entry)) continue
      const full = this.fs.joinPath(path, entry)
      if (await this.fs.dirExists(full)) await this.fs.deleteDir(full)
    }
  }

  async readEnvironments(path: string): Promise<EnvironmentFile[]> {
    const root = this.fs.joinPath(path, "environments")
    if (!(await this.fs.dirExists(root))) return []
    const result: EnvironmentFile[] = []
    const ids = new Set<string>()
    for (const entry of (await this.fs.readDir(root)).sort()) {
      if (entry.startsWith(".") || !entry.endsWith(".json")) continue
      const full = this.fs.joinPath(root, entry)
      try {
        const env = EnvironmentFileSchema.parse(
          JSON.parse(await this.fs.readFile(full))
        )
        if (ids.has(env.id))
          throw new Error(`Duplicate environment ID: ${env.id}`)
        if (env.variables.some((v) => v.secret && v.value))
          throw new Error("Secret value in shared environment file")
        ids.add(env.id)
        result.push(env)
      } catch (error) {
        throw new Error(`Cannot load environment ${full}: ${String(error)}`)
      }
    }
    return result
  }

  async writeEnvironments(path: string, environments: EnvironmentFile[]) {
    const root = this.fs.joinPath(path, "environments")
    const existing = await this.readEnvironments(path)
    const names = environments.map(
      (env) => `${sanitizeEnvironment(env.name)}-${env.id.slice(0, 8)}.json`
    )
    if (
      new Set(names).size !== names.length ||
      new Set(environments.map((env) => env.id)).size !== environments.length
    )
      throw new Error("WORKSPACE_PATH_COLLISION: environments")
    await this.fs.createDir(root)
    for (const [index, env] of environments.entries()) {
      EnvironmentFileSchema.parse(env)
      const target = this.fs.joinPath(root, names[index])
      const old = existing.find((item) => item.id === env.id)
      if (
        old &&
        content(old) === content(env) &&
        (await this.fs.fileExists(target))
      )
        continue
      const next = {
        ...env,
        createdAt: old?.createdAt ?? env.createdAt,
        updatedAt: new Date().toISOString(),
      }
      await this.fs.writeFileAtomic(target, JSON.stringify(next, null, 2))
    }
    for (const file of await this.fs.readDir(root)) {
      if (
        !file.startsWith(".") &&
        file.endsWith(".json") &&
        !names.includes(file)
      )
        await this.fs.deleteFile(this.fs.joinPath(root, file))
    }
  }
}
