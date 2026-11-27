import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { workspace } from "@auk/data";
import { prepareWorkspace } from "../../workspace/commands";

const example = path.resolve("../../examples/workspace-v2");
const bin = path.resolve("bin/auk.js");
let temp: string, root: string, baseURL: string;
const hits: { url?: string; headers: http.IncomingHttpHeaders }[] = [];
const server = http.createServer((req, res) => {
  hits.push({ url: req.url, headers: req.headers });
  res.setHeader("Content-Type", "application/json");
  res.end('{"ok":true}');
});
function cli(args: string[], env: Record<string, string> = {}) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--no-node-snapshot", bin, ...args],
        {
          env: {
            ...process.env,
            NO_PROXY: "127.0.0.1",
            no_proxy: "127.0.0.1",
            ...env,
          },
        }
      );
      let stdout = "",
        stderr = "";
      child.stdout.on("data", (data) => {
        stdout += data;
      });
      child.stderr.on("data", (data) => {
        stderr += data;
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    }
  );
}
const run = (extra: string[] = [], env = {}) =>
  cli(
    [
      "test",
      "--workspace",
      root,
      "--collection",
      "collection-users",
      "--env",
      "environment-local",
      "--json",
      ...extra,
    ],
    env
  );
async function update(file: string, fn: (doc: any) => void) {
  const full = path.join(root, file),
    doc = JSON.parse(await fs.readFile(full, "utf8"));
  fn(doc);
  await fs.writeFile(full, workspace.canonicalJSON(doc));
}
let collectionFile: string, requestFile: string;
async function contents(dir = root): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) Object.assign(result, await contents(full));
    else result[path.relative(root, full)] = await fs.readFile(full, "utf8");
  }
  return result;
}
beforeAll(async () => {
  temp = await fs.mkdtemp(path.join(os.tmpdir(), "auk-cli-v2-"));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  baseURL = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fs.rm(temp, { recursive: true, force: true });
});
beforeEach(async () => {
  hits.length = 0;
  root = await fs.mkdtemp(path.join(temp, "workspace-"));
  await fs.cp(example, root, { recursive: true });
  const tree = await contents();
  collectionFile = Object.keys(tree).find((p) =>
    p.endsWith("/_collection.json")
  )!;
  requestFile = Object.keys(tree).find(
    (p) =>
      p.includes("/requests/") && JSON.parse(tree[p]).id === "request-get-user"
  )!;
  const envFile = Object.keys(tree).find((p) => p.startsWith("environments/"))!;
  await update(envFile, (doc) => {
    doc.variables.find((v: any) => v.key === "base_url").value = baseURL;
  });
});
describe("direct v2 CLI", () => {
  it("validates and format-checks through the packaged CLI without writes", async () => {
    const before = await contents();
    for (const cmd of [["validate"], ["format", "--check"]]) {
      const r = await cli([
        "workspace",
        cmd[0],
        root,
        ...cmd.slice(1),
        "--json",
      ]);
      expect(r.code).toBe(0);
      expect(JSON.parse(r.stdout).valid).toBe(true);
    }
    expect(await contents()).toEqual(before);
  });
  it("checks formatting without fixing it", async () => {
    const file = path.join(root, "auk-workspace.json");
    await fs.writeFile(
      file,
      JSON.stringify(JSON.parse(await fs.readFile(file, "utf8")))
    );
    const before = await contents(),
      r = await cli(["workspace", "format", root, "--check", "--json"]);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_FORMAT_REQUIRED");
    expect(await contents()).toEqual(before);
  });
  it("executes ordered requests with inherited auth, explicit secrets, JSON and JUnit", async () => {
    await update(collectionFile, (doc) => {
      doc.auth = {
        authType: "bearer",
        authActive: true,
        token: "<<api_token>>",
      };
    });
    const before = await contents(),
      report = path.join(temp, "report.xml");
    const r = await run(
      [
        "--secret",
        "variable-api-token=AUK_CLI_TEST_TOKEN",
        "--reporter-junit",
        report,
      ],
      { AUK_CLI_TEST_TOKEN: "private-value" }
    );
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(JSON.parse(r.stdout).requests).toBe(2);
    expect(hits.map((v) => v.url)).toEqual(["/users/1", "/users"]);
    expect(hits[0].headers.authorization).toBe("Bearer private-value");
    expect(
      r.stdout + r.stderr + (await fs.readFile(report, "utf8"))
    ).not.toContain("private-value");
    expect(await contents()).toEqual(before);
  });
  it("fails before network for missing secrets even with a same-key OS variable", async () => {
    const r = await run([], { api_token: "implicit-not-allowed" });
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_SECRET_MISSING");
    expect(hits).toHaveLength(0);
  });
  it("preserves explicit empty secrets and applies non-secret overrides", async () => {
    await update(collectionFile, (doc) => {
      doc.headers = [
        {
          key: "X-Token",
          value: "<<api_token>>",
          active: true,
          description: "",
        },
      ];
    });
    const r = await run(
      [
        "--secret",
        "variable-api-token=AUK_EMPTY",
        "--value",
        "variable-base-url=AUK_BASE",
      ],
      { AUK_EMPTY: "", api_token: "wrong", AUK_BASE: baseURL }
    );
    expect(r.code, r.stdout).toBe(0);
    expect(hits[0].headers["x-token"]).toBe("");
  });
  it.each([
    ["unknown binding", ["--secret", "unknown=TOKEN"], { TOKEN: "x" }, 1],
    [
      "absent env var",
      ["--secret", "variable-api-token=AUK_NEVER_DEFINED_999"],
      {},
      1,
    ],
    ["invalid binding", ["--secret", "bad"], {}, 2],
    [
      "duplicate binding",
      [
        "--secret",
        "variable-api-token=TOKEN",
        "--secret",
        "variable-api-token=TOKEN",
      ],
      { TOKEN: "x" },
      2,
    ],
    ["invalid iterations", ["--iteration-count", "0"], {}, 2],
    ["unsupported CSV", ["--iteration-data", "some.csv"], {}, 2],
  ])("rejects %s before network", async (_name, args, env, code) => {
    const r = await run(args as string[], env as Record<string, string>);
    expect(r.code).toBe(code);
    expect(hits).toHaveLength(0);
  });
  it("rejects unknown IDs even when all required secrets are bound", async () => {
    const r = await run(
      ["--secret", "variable-api-token=TOKEN", "--value", "unknown=TOKEN"],
      { TOKEN: "x" }
    );
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_UNUSED_BINDING");
    expect(hits).toHaveLength(0);
  });
  it("preserves an explicit empty non-secret override", async () => {
    await update(collectionFile, (d) => {
      d.variables = [
        {
          id: "header-value",
          key: "header_value",
          value: "shared-default",
          secret: false,
        },
      ];
      d.headers = [
        {
          key: "X-Value",
          value: "<<header_value>>",
          active: true,
          description: "",
        },
      ];
    });
    const r = await run(
      ["--secret", "variable-api-token=TOKEN", "--value", "header-value=EMPTY"],
      { TOKEN: "x", EMPTY: "" }
    );
    expect(r.code, r.stdout).toBe(0);
    expect(hits[0].headers["x-value"]).toBe("");
  });
  it("keeps separate workspaces and environment selectors isolated", async () => {
    const other = await fs.mkdtemp(path.join(temp, "other-"));
    await fs.cp(root, other, { recursive: true });
    await fs.writeFile(
      path.join(other, "auk-workspace.json"),
      workspace.canonicalJSON({
        ...JSON.parse(
          await fs.readFile(path.join(other, "auk-workspace.json"), "utf8")
        ),
        id: "other-workspace",
      })
    );
    const r = await cli(["workspace", "validate", other, "--json"]);
    expect(JSON.parse(r.stdout).workspaceId).toBe("other-workspace");
    const invalid = await run(["--env", "absent"]);
    expect(invalid.code).toBe(1);
    expect(hits).toHaveLength(0);
  });
  it("fails on an ambiguous environment name instead of choosing the first", async () => {
    const tree = await contents(),
      envFile = Object.keys(tree).find((p) => p.startsWith("environments/"))!;
    const env = JSON.parse(tree[envFile]);
    env.id = "other-environment";
    env.variables = [];
    await fs.writeFile(
      path.join(root, "environments", "other.json"),
      workspace.canonicalJSON(env)
    );
    const r = await run(
      ["--env", env.name, "--secret", "variable-api-token=TOKEN"],
      { TOKEN: "x" }
    );
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_SELECTOR_AMBIGUOUS");
    expect(hits).toHaveLength(0);
  });
  it("returns a failing report for transport errors", async () => {
    for (const p of Object.keys(await contents()).filter((p) =>
      p.includes("/requests/")
    ))
      await update(p, (d) => {
        d.definition.endpoint = "http://127.0.0.1:1/unreachable";
      });
    const junit = path.join(temp, "transport-errors.xml");
    const r = await run(
      ["--secret", "variable-api-token=TOKEN", "--reporter-junit", junit],
      { TOKEN: "private-token" }
    );
    expect(await fs.readFile(junit, "utf8")).toContain('errors="2"');
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout).failed).toBe(2);
    expect(r.stdout).not.toContain("private-token");
  });
  it("rejects malformed iteration counts without truncating them", async () => {
    const r = await run(["--iteration-count", "1abc"]);
    expect(r.code).toBe(2);
    expect(hits).toHaveLength(0);
  });
  it("keeps legacy exported collections executable against a local service", async () => {
    const { inspectWorkspace } = await import("../../workspace/reader");
    const decoded = (await inspectWorkspace(root)).decoded;
    const collection = decoded.snapshot.collections.rest[0];
    for (const request of collection.requests)
      (request as any).endpoint = baseURL;
    const file = path.join(temp, "legacy-export.json");
    await fs.writeFile(file, JSON.stringify(collection));
    const r = await cli(["test", file]);
    expect(r.code, r.stdout + r.stderr).toBe(0);
    expect(hits).toHaveLength(2);
  });
  it("rejects GraphQL execution explicitly while allowing protocol validation", async () => {
    const folder = "graphql-collections/graphql-example";
    await fs.mkdir(path.join(root, folder), { recursive: true });
    const collection = JSON.parse(
      await fs.readFile(path.join(root, collectionFile), "utf8")
    );
    await fs.writeFile(
      path.join(root, folder, "_collection.json"),
      workspace.canonicalJSON({
        ...collection,
        id: "graphql-example",
        name: "GraphQL",
        requestOrder: [],
      })
    );
    await update("auk-workspace.json", (d) => {
      d.collectionOrder.graphql = ["graphql-example"];
    });
    const r = await cli([
      "test",
      "--workspace",
      root,
      "--collection",
      "graphql-example",
      "--json",
    ]);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_GRAPHQL_UNSUPPORTED");
    expect(hits).toHaveLength(0);
  });
  it("requires an explicit collection", async () => {
    const r = await cli(["test", "--workspace", root, "--json"]);
    expect(r.code).toBe(2);
    expect(hits).toHaveLength(0);
  });
  it("allows no environment when no environment is needed", async () => {
    await update(requestFile, (doc) => {
      doc.definition.endpoint = baseURL;
    });
    const tree = await contents();
    for (const p of Object.keys(tree).filter((p) => p.includes("/requests/")))
      await update(p, (d) => {
        d.definition.endpoint = baseURL;
      });
    const r = await cli([
      "test",
      "--workspace",
      root,
      "--collection",
      "Users",
      "--json",
    ]);
    expect(r.code, r.stdout).toBe(0);
  });
  it("reports test failures with nonzero status and redacts secret-bearing messages", async () => {
    await update(requestFile, (doc) => {
      doc.definition.testScript =
        'pw.test("failure", () => { pw.expect(pw.env.get("api_token")).toBe("expected"); });';
    });
    const r = await run(["--secret", "variable-api-token=TOKEN"], {
      TOKEN: 'private"value\nline',
    });
    expect(r.code, r.stdout).toBe(1);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_TEST_FAILED");
    expect(r.stdout).not.toContain("private");
  });
  it("rejects hard-linked report targets before network or workspace writes", async () => {
    const report = path.join(temp, "linked-report.xml");
    await fs.link(path.join(root, "auk-workspace.json"), report);
    const before = await contents();
    const r = await run(
      ["--secret", "variable-api-token=TOKEN", "--reporter-junit", report],
      { TOKEN: "x" }
    );
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_REPORT_PATH_UNSAFE");
    expect(hits).toHaveLength(0);
    expect(await contents()).toEqual(before);
  });
  it("rejects overflowing delays before network", async () => {
    const r = await run(["--delay", "999999999999999999999999999999"]);
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_INVALID_DELAY");
    expect(hits).toHaveLength(0);
  });
  it("rejects reports that could overwrite workspace files", async () => {
    const r = await run(
      [
        "--secret",
        "variable-api-token=TOKEN",
        "--reporter-junit",
        path.join(root, "auk-workspace.json"),
      ],
      { TOKEN: "x" }
    );
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_REPORT_PATH_UNSAFE");
    expect(hits).toHaveLength(0);
  });
  it("rejects symlinks and malformed files without printing authored contents", async () => {
    await fs.symlink(
      path.join(root, "auk-workspace.json"),
      path.join(root, "environments", "linked.json")
    );
    let r = await cli(["workspace", "validate", root, "--json"]);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout).code).toBe("WORKSPACE_SYMLINK");
    await fs.unlink(path.join(root, "environments", "linked.json"));
    await fs.writeFile(path.join(root, requestFile), "invalid-private-content");
    r = await cli(["workspace", "validate", root, "--json"]);
    expect(r.code).toBe(1);
    expect(r.stdout + r.stderr).not.toContain("private-content");
  });
  it("retains legacy missing-file and argument errors with nonzero exit codes", async () => {
    for (const args of [
      ["test"],
      ["test", "missing.json"],
      ["unknown-command"],
    ]) {
      const r = await cli(args);
      expect(r.code).not.toBe(0);
      expect(r.stderr).toMatch(/INVALID_ARGUMENT|FILE_NOT_FOUND/);
    }
  });
  it("inherits parent settings when selecting a nested collection by ID", async () => {
    await update(collectionFile, (d) => {
      d.folderOrder = ["nested"];
      d.auth = {
        authType: "bearer",
        authActive: true,
        token: "<<parent_token>>",
      };
      d.variables = [
        {
          id: "parent-token",
          key: "parent_token",
          secret: true,
          secretRef: "parent-token",
        },
      ];
    });
    const folder = path.dirname(collectionFile) + "/nested";
    await fs.mkdir(path.join(root, folder, "requests"), { recursive: true });
    const original = JSON.parse(
      await fs.readFile(path.join(root, collectionFile), "utf8")
    );
    await fs.writeFile(
      path.join(root, folder, "_collection.json"),
      workspace.canonicalJSON({
        ...original,
        id: "nested",
        name: "Nested",
        folderOrder: [],
        requestOrder: ["nested-request"],
        variables: [],
        auth: { authType: "inherit", authActive: true },
      })
    );
    const request = JSON.parse(
      await fs.readFile(path.join(root, requestFile), "utf8")
    );
    request.id = "nested-request";
    request.definition.endpoint = baseURL;
    await fs.writeFile(
      path.join(root, folder, "requests", "request.json"),
      workspace.canonicalJSON(request)
    );
    process.env.AUK_PARENT_TOKEN = "parent-secret";
    try {
      const p = await prepareWorkspace({
        workspace: root,
        collection: "nested",
        secret: ["parent-token=AUK_PARENT_TOKEN"],
      });
      expect(p.collections[0].variables[0].currentValue).toBe("parent-secret");
      const r = await cli([
        "test",
        "--workspace",
        root,
        "--collection",
        "nested",
        "--secret",
        "parent-token=AUK_PARENT_TOKEN",
        "--json",
      ]);
      expect(r.code, r.stdout).toBe(0);
      expect(hits).toHaveLength(1);
      expect(hits[0].headers.authorization).toBe("Bearer parent-secret");
    } finally {
      delete process.env.AUK_PARENT_TOKEN;
    }
  });
});
