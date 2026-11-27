import * as fs from "node:fs/promises";
import * as path from "node:path";
import { workspace } from "@auk/data";
const { canonicalJSON, decodeWorkspace } = workspace;
type FileTree = workspace.FileTree;

/** Read-only CI entry point. Uses the very same decoder as desktop storage. */
export async function inspectWorkspace(directory: string, format = false) {
  const root = await fs.realpath(directory);
  const tree: FileTree = {};
  const read = async (relative: string) => {
    const file = path.join(root, relative);
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink())
      throw new Error(`WORKSPACE_SYMLINK: ${relative}`);
    if (!stat.isFile()) throw new Error(`WORKSPACE_NOT_FILE: ${relative}`);
    tree[relative] = await fs.readFile(file, "utf8");
  };
  const walk = async (relative: string) => {
    let entries;
    try {
      entries = await fs.readdir(path.join(root, relative), {
        withFileTypes: true,
      });
    } catch (error: any) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith(".")) continue;
      const next = `${relative}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`WORKSPACE_SYMLINK: ${next}`);
      if (entry.isDirectory()) await walk(next);
      else if (entry.name.endsWith(".json")) await read(next);
    }
  };
  await read("auk-workspace.json");
  for (const dir of ["collections", "graphql-collections", "environments"]) {
    try {
      if ((await fs.lstat(path.join(root, dir))).isSymbolicLink())
        throw new Error(`WORKSPACE_SYMLINK: ${dir}`);
    } catch (error: any) {
      if (error.code !== "ENOENT") throw error;
    }
    await walk(dir);
  }
  const decoded = decodeWorkspace(tree);
  const unformatted = format
    ? Object.keys(tree).filter(
        (file) => canonicalJSON(JSON.parse(tree[file])) !== tree[file]
      )
    : [];
  return {
    decoded,
    tree,
    workspaceId: decoded.manifest.id,
    files: Object.keys(tree).length,
    unformatted,
  };
}
