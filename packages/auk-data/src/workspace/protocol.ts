import { z } from "zod"
import {
  AukRESTRequest,
  AukGQLRequest,
  AukCollection,
  makeCollection,
} from "../index"
import type { Collections } from "./types"
import type { EnvironmentFile } from "./types"

const id = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/)
const extensions = z
  .record(z.unknown())
  .refine(
    (v) => Object.keys(v).every((k) => k.includes(".")),
    "Extension keys require a namespace"
  )
  .optional()
const envelope = { version: z.literal(2), id, name: z.string(), extensions }
export const ManifestSchema = z
  .object({
    ...envelope,
    description: z.string().optional(),
    collectionOrder: z
      .object({ rest: z.array(id), graphql: z.array(id) })
      .strict(),
  })
  .strict()
const RequestSchema = z
  .object({
    ...envelope,
    protocol: z.enum(["rest", "graphql"]),
    definition: z.record(z.unknown()),
  })
  .strict()
const VariableSchema = z.discriminatedUnion("secret", [
  z
    .object({
      id,
      key: z.string(),
      secret: z.literal(false),
      value: z.string(),
      extensions,
    })
    .strict(),
  z
    .object({
      id,
      key: z.string(),
      secret: z.literal(true),
      secretRef: id,
      extensions,
    })
    .strict(),
])
const CollectionSchema = z
  .object({
    ...envelope,
    description: z.string().nullable(),
    auth: z.record(z.unknown()),
    headers: z.array(z.unknown()),
    variables: z.array(VariableSchema),
    requestOrder: z.array(id),
    folderOrder: z.array(id),
  })
  .strict()
const EnvironmentSchema = z
  .object({
    ...envelope,
    description: z.string().optional(),
    variables: z.array(VariableSchema),
  })
  .strict()
export type Manifest = z.infer<typeof ManifestSchema>
export type FileTree = Record<string, string>
export type Snapshot = {
  collections: Collections
  environments: EnvironmentFile[]
}
export type DocumentIndex = Map<
  string,
  { path: string; document: Record<string, any> }
>
export const newID = () => crypto.randomUUID()

export function canonicalJSON(value: unknown): string {
  const sort = (v: any): any =>
    Array.isArray(v)
      ? v.map(sort)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .filter((k) => v[k] !== undefined)
              .map((k) => [k, sort(v[k])])
          )
        : v
  return JSON.stringify(sort(value), null, 2) + "\n"
}
export function safeRelativePath(path: string) {
  if (
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").some((p) => !p || p === "." || p === "..") ||
    /^[A-Za-z]:/.test(path)
  )
    throw new Error("Invalid workspace relative path")
  return path
}
function parse<T>(schema: z.ZodType<T>, text: string, path: string): T {
  try {
    return schema.parse(JSON.parse(text))
  } catch (error) {
    const fields =
      error instanceof z.ZodError
        ? error.issues
            .map((issue) => `${issue.path.join(".") || "$"} (${issue.code})`)
            .join(", ")
        : "invalid JSON syntax"
    throw new Error(`WORKSPACE_INVALID_FILE: ${path}: ${fields}`)
  }
}
function order<T>(ids: string[], entries: Map<string, T>, path: string): T[] {
  if (
    new Set(ids).size !== ids.length ||
    ids.length !== entries.size ||
    ids.some((id) => !entries.has(id))
  )
    throw new Error(`WORKSPACE_INVALID_REFERENCE: ${path}`)
  return ids.map((id) => entries.get(id)!)
}
function retainsAuthoredFields(raw: any, parsed: any): boolean {
  if (raw === null || typeof raw !== "object") return raw === parsed
  if (!parsed || typeof parsed !== "object") return false
  if (
    Array.isArray(raw) &&
    (!Array.isArray(parsed) || raw.length !== parsed.length)
  )
    return false
  return Object.keys(raw).every(
    (key) => key in parsed && retainsAuthoredFields(raw[key], parsed[key])
  )
}
function requestModel(doc: z.infer<typeof RequestSchema>, path: string) {
  if (
    ["id", "_ref_id", "name", "extensions", "currentValue"].some(
      (k) => k in doc.definition
    )
  )
    throw new Error(`WORKSPACE_INVALID_DEFINITION: ${path}`)
  const raw = { ...doc.definition, name: doc.name, _ref_id: doc.id }
  const result =
    doc.protocol === "rest"
      ? AukRESTRequest.safeParse(raw)
      : AukGQLRequest.safeParse(raw)
  if (result.type !== "ok")
    throw new Error(`WORKSPACE_INVALID_REQUEST: ${path}`)
  // Domain parsers may strip unknown fields. Refuse them rather than lose authored data.
  if (!retainsAuthoredFields(raw, result.value))
    throw new Error(`WORKSPACE_UNKNOWN_REQUEST_FIELD: ${path}`)
  return { ...raw, ...result.value }
}

export function decodeWorkspace(tree: FileTree): {
  manifest: Manifest
  snapshot: Snapshot
  index: DocumentIndex
} {
  if (!tree["auk-workspace.json"])
    throw new Error("WORKSPACE_MANIFEST_REQUIRED")
  const manifest = parse(
    ManifestSchema,
    tree["auk-workspace.json"],
    "auk-workspace.json"
  )
  const index: DocumentIndex = new Map()
  const seen = new Set([manifest.id])
  const documents = new Map<string, any>()
  const paths = new Set<string>()
  for (const [path, text] of Object.entries(tree)) {
    safeRelativePath(path)
    const normalized = path.normalize("NFC").toLowerCase()
    if (paths.has(normalized))
      throw new Error(`WORKSPACE_PATH_COLLISION: ${path}`)
    paths.add(normalized)
    if (path === "auk-workspace.json") continue
    const schema = path.startsWith("environments/")
      ? EnvironmentSchema
      : path.endsWith("/_collection.json")
        ? CollectionSchema
        : RequestSchema
    const doc = parse(schema as z.ZodType<any>, text, path)
    if (seen.has(doc.id)) throw new Error(`WORKSPACE_DUPLICATE_ID: ${path}`)
    seen.add(doc.id)
    if (schema === EnvironmentSchema || schema === CollectionSchema)
      for (const variable of doc.variables) {
        if (seen.has(variable.id))
          throw new Error(`WORKSPACE_DUPLICATE_ID: ${path}`)
        seen.add(variable.id)
      }
    documents.set(path, doc)
    index.set(doc.id, { path, document: doc })
  }
  const consumed = new Set<string>()
  const children = (
    parent: string,
    protocol: "rest" | "graphql"
  ): Map<string, any> => {
    const result = new Map<string, any>()
    for (const [path, doc] of documents) {
      if (!path.endsWith("/_collection.json")) continue
      const folder = path.slice(0, -"/_collection.json".length)
      if (folder.slice(0, folder.lastIndexOf("/")) !== parent) continue
      consumed.add(path)
      const requests = new Map<string, any>()
      for (const [rp, request] of documents) {
        if (rp.slice(0, rp.lastIndexOf("/")) !== `${folder}/requests`) continue
        if (request.protocol !== protocol)
          throw new Error(`WORKSPACE_PROTOCOL_MISMATCH: ${rp}`)
        consumed.add(rp)
        requests.set(request.id, requestModel(request, rp))
      }
      const collection = makeCollection({
        name: doc.name,
        _ref_id: doc.id,
        description: doc.description,
        auth: doc.auth,
        headers: doc.headers,
        variables: doc.variables.map((v: any) => ({
          id: v.id,
          key: v.key,
          secret: v.secret,
          secretRef: v.secretRef,
          initialValue: v.secret ? "" : v.value,
          currentValue: v.secret ? "" : v.value,
        })),
        requests: order(doc.requestOrder, requests, path),
        folders: order(doc.folderOrder, children(folder, protocol), path),
      })
      const checked = AukCollection.safeParse(collection)
      if (
        checked.type !== "ok" ||
        !retainsAuthoredFields(collection, checked.value)
      )
        throw new Error(`WORKSPACE_INVALID_COLLECTION: ${path}`)
      result.set(doc.id, collection)
    }
    return result
  }
  const collections = {
    rest: order(
      manifest.collectionOrder.rest,
      children("collections", "rest"),
      "manifest.rest"
    ),
    graphql: order(
      manifest.collectionOrder.graphql,
      children("graphql-collections", "graphql"),
      "manifest.graphql"
    ),
  }
  const environments: EnvironmentFile[] = []
  for (const [path, doc] of documents) {
    if (!path.startsWith("environments/") || path.split("/").length !== 2)
      continue
    consumed.add(path)
    environments.push({
      version: 1,
      id: doc.id,
      name: doc.name,
      variables: doc.variables.map((v: any) => ({
        id: v.id,
        key: v.key,
        secret: v.secret,
        value: v.secret ? "" : v.value,
        ...(v.secret ? { secretRef: v.secretRef } : {}),
      })),
      createdAt: "",
      updatedAt: "",
    })
  }
  if (consumed.size !== documents.size) throw new Error("WORKSPACE_ORPHAN_FILE")
  return { manifest, snapshot: { collections, environments }, index }
}

const slug = (name: string) =>
  name
    .normalize("NFC")
    .replace(/[^A-Za-z0-9\u4e00-\u9fa5_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "unnamed"
export function encodeWorkspace(
  snapshot: Snapshot,
  manifest: Manifest,
  previous: DocumentIndex = new Map()
): FileTree {
  const tree: FileTree = {}
  const used = new Set<string>()
  const allocated = new Set<string>()
  const claim = (value: string | undefined) => {
    if (!value || !id.safeParse(value).success || used.has(value))
      throw new Error("WORKSPACE_INVALID_OR_DUPLICATE_ID")
    used.add(value)
    return value
  }
  claim(manifest.id)
  const extras = (id: string) =>
    previous.get(id)?.document.extensions
      ? { extensions: previous.get(id)!.document.extensions }
      : {}
  const allocate = (
    parent: string,
    name: string,
    id: string,
    kind: "collection" | "file"
  ) => {
    const old = previous.get(id)?.path
    const oldObjectPath =
      kind === "collection" ? old?.replace(/\/_collection\.json$/, "") : old
    // Moving changes only the parent; a display-name change never renames the file.
    const leaf =
      oldObjectPath?.split("/").pop() ??
      `${slug(name)}-${id}${kind === "file" ? ".json" : ""}`
    const result = `${parent}/${leaf}`
    safeRelativePath(result)
    if (
      allocated.has(result.toLowerCase()) ||
      (kind === "collection" &&
        ["requests", "_collection.json"].includes(leaf.toLowerCase()))
    )
      throw new Error("WORKSPACE_PATH_COLLISION")
    allocated.add(result.toLowerCase())
    return result
  }
  const collections = (
    values: Collections["rest"],
    parent: string,
    protocol: "rest" | "graphql"
  ): string[] =>
    values.map((c) => {
      const cid = claim(c._ref_id ?? c.id)
      const folder = allocate(parent, c.name, cid, "collection")
      const requestOrder = c.requests.map((r) => {
        const rid = claim(r._ref_id ?? (r as any).id)
        const { name, _ref_id: _ref, id: _id, ...definition } = r as any
        const path = allocate(`${folder}/requests`, name, rid, "file")
        tree[path] = canonicalJSON({
          version: 2,
          id: rid,
          name,
          protocol,
          definition,
          ...extras(rid),
        })
        return rid
      })
      const folderOrder = collections(c.folders, folder, protocol)
      tree[`${folder}/_collection.json`] = canonicalJSON({
        version: 2,
        id: cid,
        name: c.name,
        description: c.description ?? null,
        auth: c.auth,
        headers: c.headers,
        variables: c.variables.map((v) => {
          const variableID = claim(v.id)
          const extension = previous
            .get(cid)
            ?.document.variables.find(
              (item: any) => item.id === variableID
            )?.extensions
          return {
            id: variableID,
            key: v.key,
            secret: v.secret,
            ...(v.secret
              ? { secretRef: v.secretRef ?? variableID }
              : { value: v.initialValue }),
            ...(extension ? { extensions: extension } : {}),
          }
        }),
        requestOrder,
        folderOrder,
        ...extras(cid),
      })
      return cid
    })
  const collectionOrder = {
    rest: collections(snapshot.collections.rest, "collections", "rest"),
    graphql: collections(
      snapshot.collections.graphql,
      "graphql-collections",
      "graphql"
    ),
  }
  for (const env of snapshot.environments) {
    const eid = claim(env.id)
    const old = previous.get(eid)?.document
    const variables = env.variables.map((v) => {
      const vid = claim(v.id)
      const extension = old?.variables.find(
        (item: any) => item.id === vid
      )?.extensions
      return {
        id: vid,
        key: v.key,
        secret: v.secret,
        ...(v.secret ? { secretRef: v.secretRef ?? vid } : { value: v.value }),
        ...(extension ? { extensions: extension } : {}),
      }
    })
    tree[allocate("environments", env.name, eid, "file")] = canonicalJSON({
      version: 2,
      id: eid,
      name: env.name,
      variables,
      ...(old?.description !== undefined
        ? { description: old.description }
        : {}),
      ...extras(eid),
    })
  }
  tree["auk-workspace.json"] = canonicalJSON({ ...manifest, collectionOrder })
  decodeWorkspace(tree)
  return tree
}
