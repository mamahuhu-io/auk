---
title: "CLI & continuous integration"
description: "Run local collection files and produce test reports."
order: 10
---

## Requirements

Auk CLI requires Node.js 22+. Its package name is `@auk/cli`. You can also build it from source using the steps below.

## Command

```bash
auk test ./collections/my-suite.json \
  --env ./env/staging.json \
  --iteration-count 3 \
  --iteration-data ./data/users.csv \
  --reporter-junit ./reports/junit.xml
```

The collection argument must be a local JSON path. `--delay` sets request spacing and `--legacy-sandbox` selects the legacy sandbox.

## Read a v2 workspace directly

After building from source, the CLI can read a workspace without desktop registration or a product account:

```bash
node packages/auk-cli/bin/auk.js workspace validate ./examples/workspace-v2 --json
node packages/auk-cli/bin/auk.js workspace format ./examples/workspace-v2 --check --json
node packages/auk-cli/bin/auk.js test --workspace /path/to/checkout \
  --collection collection-users --env environment-local \
  --secret variable-api-token=API_TOKEN --json
```

Inject `API_TOKEN` into the process environment first. The binding names an environment variable; it does not contain the secret value. Use stable IDs in automation. Validation accepts REST and GraphQL definitions; execution supports REST only. Workspace mode does not support CSV iteration data. Exit codes are 0 for success, 1 for data/execution failure and 2 for invalid arguments or unsupported modes. Reports must be outside the workspace. These commands do not change definitions or perform Git operations.

## CI configuration

Keep collection files, environment templates and iteration CSVs accessible to your job. Inject sensitive values through CI secret management. Preserve the process exit status and JUnit report.

## Build from source

```bash
pnpm --filter @auk/data run build
pnpm --filter @auk/js-sandbox run build
pnpm --filter @auk/cli run build
```
