import { AukCollection, Environment, workspace } from "@auk/data";
import path from "node:path";
import fs from "node:fs/promises";
import type { RequestReport } from "../types/request";
import { inspectWorkspace } from "./reader";

export class WorkspaceError extends Error {
  constructor(
    public code: string,
    public exitCode = 1
  ) {
    super(code);
  }
}
const fail = (code: string, exitCode = 1): never => {
  throw new WorkspaceError(code, exitCode);
};
export type WorkspaceOptions = {
  workspace: string;
  collection?: string;
  env?: string;
  secret?: string[];
  value?: string[];
  json?: boolean;
  reporterJunit?: string | boolean;
  iterationCount?: number;
  delay?: string;
  legacySandbox?: boolean;
  iterationData?: string;
};

export function diagnostic(error: unknown) {
  // Decoder and filesystem errors can contain authored content or host paths. Expose codes only.
  const code =
    error instanceof WorkspaceError
      ? error.code
      : error instanceof Error
        ? (error.message.match(/^(WORKSPACE_[A-Z_]+)/)?.[1] ??
          "WORKSPACE_READ_FAILED")
        : "WORKSPACE_READ_FAILED";
  return { valid: false, code };
}
export async function validateWorkspace(
  directory: string,
  format: boolean,
  json: boolean
) {
  try {
    const { workspaceId, files, unformatted } = await inspectWorkspace(
      directory,
      format
    );
    const result = {
      valid: !unformatted.length,
      code: unformatted.length ? "WORKSPACE_FORMAT_REQUIRED" : "OK",
      workspaceId,
      files,
      unformatted,
    };
    console.log(
      json ? JSON.stringify(result) : JSON.stringify(result, null, 2)
    );
    process.exitCode = unformatted.length ? 1 : 0;
  } catch (error) {
    console.log(JSON.stringify(diagnostic(error)));
    process.exitCode = error instanceof WorkspaceError ? error.exitCode : 1;
  }
}

function select<T extends { name: string }>(
  items: T[],
  selector: string,
  id: (v: T) => string | undefined
): T {
  const exact = items.find((item) => id(item) === selector);
  if (exact) return exact;
  const matches = items.filter((item) => item.name === selector);
  if (matches.length !== 1)
    fail(
      matches.length
        ? "WORKSPACE_SELECTOR_AMBIGUOUS"
        : "WORKSPACE_SELECTOR_NOT_FOUND"
    );
  return matches[0];
}
function bindings(entries: string[] = []) {
  const result = new Map<string, string>();
  for (const entry of entries) {
    const match = /^([A-Za-z0-9_-]+)=([A-Za-z_][A-Za-z0-9_]*)$/.exec(entry);
    if (!match || result.has(match[1])) fail("WORKSPACE_INVALID_BINDING", 2);
    result.set(match[1], match[2]);
  }
  return result;
}
function inherit(child: AukCollection, parent?: AukCollection): AukCollection {
  if (!parent) return child;
  const merge = <T extends { key: string }>(own: T[], inherited: T[]) => [
    ...own,
    ...inherited.filter((v) => !own.some((c) => c.key === v.key)),
  ];
  return {
    ...child,
    auth: child.auth.authType === "inherit" ? parent.auth : child.auth,
    headers: merge(child.headers, parent.headers),
    variables: merge(child.variables, parent.variables),
  };
}

export async function prepareWorkspace(options: WorkspaceOptions) {
  if (!options.collection) fail("WORKSPACE_COLLECTION_REQUIRED", 2);
  if (options.iterationData) fail("WORKSPACE_ITERATION_DATA_UNSUPPORTED", 2);
  if (
    options.iterationCount !== undefined &&
    (!Number.isSafeInteger(options.iterationCount) ||
      options.iterationCount < 1)
  )
    fail("WORKSPACE_INVALID_ITERATIONS", 2);
  if (
    options.delay !== undefined &&
    (!/^\d+$/.test(options.delay) ||
      !Number.isSafeInteger(Number(options.delay)) ||
      Number(options.delay) > 2147483647)
  )
    fail("WORKSPACE_INVALID_DELAY", 2);
  const inspected = await inspectWorkspace(options.workspace);
  const { manifest, snapshot } = inspected.decoded;
  const secrets = bindings(options.secret),
    values = bindings(options.value);
  const sensitive: string[] = [];
  const usedSecrets = new Set<string>(),
    usedValues = new Set<string>();
  const envValue = (
    mapping: Map<string, string>,
    used: Set<string>,
    id: string
  ) => {
    const name = mapping.get(id);
    if (!name) return undefined;
    if (process.env[name] === undefined) fail("WORKSPACE_BINDING_ENV_MISSING");
    used.add(id);
    return process.env[name]!;
  };
  const resolve = (environment: Environment) =>
    workspace.resolveExecutionEnvironment(
      environment,
      manifest.id,
      {
        resolve: ({ variableId }) => {
          const value = envValue(secrets, usedSecrets, variableId);
          if (value === undefined) return undefined;
          if (value) sensitive.push(value);
          return { currentValue: value };
        },
      },
      { resolve: ({ variableId }) => envValue(values, usedValues, variableId) }
    );
  const entries: {
    collection: AukCollection;
    parent?: AukCollection;
    protocol: string;
  }[] = [];
  const visit = (
    items: AukCollection[],
    protocol: string,
    parent?: AukCollection
  ) => {
    for (const item of items) {
      const collection = inherit(item, parent);
      entries.push({ collection, parent, protocol });
      visit(item.folders, protocol, collection);
    }
  };
  visit(snapshot.collections.rest, "rest");
  visit(snapshot.collections.graphql, "graphql");
  const chosen = select(
    entries.map((e) => ({ ...e, name: e.collection.name })),
    options.collection,
    (e) => e.collection._ref_id
  );
  if (chosen.protocol !== "rest") fail("WORKSPACE_GRAPHQL_UNSUPPORTED", 2);
  let requestCount = 0;
  const resolveCollection = (
    item: AukCollection,
    parent?: AukCollection
  ): AukCollection => {
    const collection = inherit(item, parent);
    const resolved = resolve({
      v: 2,
      id: collection._ref_id!,
      name: collection.name,
      variables: collection.variables,
    });
    requestCount += collection.requests.length;
    return {
      ...collection,
      variables: resolved.variables,
      folders: collection.folders.map((child) =>
        resolveCollection(child, collection)
      ),
    };
  };
  const collection = resolveCollection(chosen.collection);
  if (!requestCount) fail("WORKSPACE_NO_REQUESTS");
  const environment = options.env
    ? select(snapshot.environments, options.env, (e) => e.id)
    : undefined;
  const selected = environment
    ? resolve({
        v: 2,
        id: environment.id,
        name: environment.name,
        variables: environment.variables.map((v) => ({
          ...v,
          initialValue: v.value,
          currentValue: v.value,
        })),
      }).variables
    : [];
  if (
    [...secrets.keys()].some((id) => !usedSecrets.has(id)) ||
    [...values.keys()].some((id) => !usedValues.has(id))
  )
    fail("WORKSPACE_UNUSED_BINDING", 2);
  // An output path inside the workspace could overwrite shared definitions or local metadata.
  let reporterJunit: string | undefined;
  if (options.reporterJunit) {
    reporterJunit = path.resolve(
      options.reporterJunit === true
        ? "auk-junit-report.xml"
        : options.reporterJunit
    );
    const root = await fs.realpath(options.workspace);
    const parent = await fs.realpath(path.dirname(reporterJunit));
    const target = path.join(parent, path.basename(reporterJunit));
    const relative = path.relative(root, target);
    if (
      !relative.startsWith(`..${path.sep}`) &&
      relative !== ".." &&
      !path.isAbsolute(relative)
    )
      fail("WORKSPACE_REPORT_PATH_UNSAFE", 2);
    try {
      const targetStat = await fs.lstat(reporterJunit);
      if (!targetStat.isFile() || targetStat.nlink !== 1)
        fail("WORKSPACE_REPORT_PATH_UNSAFE", 2);
    } catch (error: any) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  // Detect edits while assembling the snapshot. Use a separate checkout when another process is writing.
  if (
    JSON.stringify(inspected.tree) !==
    JSON.stringify((await inspectWorkspace(options.workspace)).tree)
  )
    fail("WORKSPACE_CHANGED_DURING_READ");
  return {
    collections: [collection],
    envs: { global: [], selected, resolved: true },
    workspaceId: manifest.id,
    collectionId: collection._ref_id,
    environmentId: environment?.id,
    sensitive,
    reporterJunit,
  };
}

/** Workspace execution suppresses raw runner/script output; reports are the only output channel. */
export async function runWorkspace(options: WorkspaceOptions) {
  let restore = () => {};
  try {
    const prepared = await prepareWorkspace(options);
    const { collectionsRunner, collectionsRunnerResult } =
      await import("../utils/collections");
    const stdout = process.stdout.write,
      stderr = process.stderr.write;
    const discard = ((
      _chunk: unknown,
      encoding?: unknown,
      callback?: unknown
    ) => {
      if (typeof encoding === "function") encoding();
      if (typeof callback === "function") callback();
      return true;
    }) as typeof process.stdout.write;
    process.stdout.write = discard;
    process.stderr.write = discard;
    restore = () => {
      process.stdout.write = stdout;
      process.stderr.write = stderr;
    };
    const report = await collectionsRunner({
      collections: prepared.collections,
      envs: prepared.envs,
      delay: Number(options.delay ?? 0),
      iterationCount: options.iterationCount,
      legacySandbox: !!options.legacySandbox,
    });
    const redact = (text: string) =>
      prepared.sensitive.reduce(
        (s, value) => s.split(value).join("[REDACTED]"),
        text
      );
    const redactTree = (value: any): any =>
      typeof value === "string"
        ? redact(value)
        : Array.isArray(value)
          ? value.map(redactTree)
          : value && typeof value === "object"
            ? Object.fromEntries(
                Object.entries(value).map(([k, v]) => [k, redactTree(v)])
              )
            : value;
    const safe: RequestReport[] = report.map((r) => ({
      ...r,
      path: redact(r.path),
      errors: r.errors.map((e) => ({
        code: e.code,
        data: "Execution failed; sensitive details omitted.",
      })),
      tests: [
        ...redactTree(r.tests),
        ...(r.errors.length
          ? [
              {
                descriptor: "Request execution",
                failed: r.errors.length,
                passed: 0,
                expectResults: r.errors.map((e) => ({
                  status: "error" as const,
                  message: e.code,
                })),
              },
            ]
          : []),
      ],
    }));
    const passed = collectionsRunnerResult(safe, prepared.reporterJunit);
    restore();
    const result = {
      valid: passed,
      code: passed ? "OK" : "WORKSPACE_TEST_FAILED",
      workspaceId: prepared.workspaceId,
      collectionId: prepared.collectionId,
      environmentId: prepared.environmentId,
      requests: safe.length,
      passed: safe.filter((r) => r.result).length,
      failed: safe.filter((r) => !r.result).length,
      report: safe,
    };
    console.log(JSON.stringify(result, null, options.json ? undefined : 2));
    process.exitCode = passed ? 0 : 1;
  } catch (error) {
    restore();
    console.log(JSON.stringify(diagnostic(error)));
    process.exitCode = error instanceof WorkspaceError ? error.exitCode : 1;
  }
}
