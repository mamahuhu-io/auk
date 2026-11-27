# Auk CLI <font size=2><sup>ALPHA</sup></font>

CLI for running Auk collection test scripts in CI.

## Requirements

- Node.js 22+
- npm or pnpm

## Install

```bash
npm i -g @auk/cli
```

## Command

```bash
auk test [options] <collection-file-path>
```

`<collection-file-path>` must be a local JSON file path.

## Global options

- `-v, --ver` show CLI version
- `-h, --help` show help

## `auk test` options

- `-e, --env <file_path>`: environment JSON file path
- `-d, --delay <delay_in_ms>`: delay between requests
- `--reporter-junit [path]`: output JUnit report (default file: `auk-junit-report.xml`)
- `--iteration-count <no_of_iterations>`: run multiple iterations
- `--iteration-data <file_path>`: CSV file for data-driven iterations
- `--legacy-sandbox`: opt out of experimental scripting sandbox

Example:

```bash
auk test ./collections/my-suite.json \
  --env ./env/staging.json \
  --iteration-count 3 \
  --iteration-data ./data/users.csv \
  --reporter-junit ./reports/junit.xml
```

## Iteration CSV format

```text
key1,key2
valueA1,valueA2
valueB1,valueB2
```

Each row becomes one iteration variable set.

## Development

```bash
pnpm install
pnpm --filter @auk/data run build
pnpm --filter @auk/js-sandbox run build
pnpm --filter @auk/cli run build
```

Run tests:

```bash
pnpm --filter @auk/cli run test
```

## Run a v2 workspace directly (local build)

Build the shared data package and CLI in this repository before using these new commands:

```bash
pnpm --filter @auk/data build
pnpm --filter @auk/cli build
node packages/auk-cli/bin/auk.js workspace validate ./examples/workspace-v2 --json
node packages/auk-cli/bin/auk.js workspace format ./examples/workspace-v2 --check --json
node packages/auk-cli/bin/auk.js test --workspace /path/to/checkout \
  --collection collection-users --env environment-local \
  --secret variable-api-token=API_TOKEN --json \
  --reporter-junit /path/to/reports/auk.xml
```

`API_TOKEN` must already be injected into the process environment (for example by CI). The binding contains an environment-variable **name**, never a secret value. Repeat `--secret <variable-id=ENV_NAME>` for each secret; use `--value <variable-id=ENV_NAME>` for non-secret overrides. Empty injected values are preserved. Missing values, duplicate bindings, unknown IDs and type-mismatched bindings fail before requests run. All secret variables in the selected effective collection subtree and selected environment must be bound, including unused variables. Bindings identify variable IDs; `secretRef` remains provider metadata. CLI never opens the desktop secret store or local value files and never guesses a binding from a matching OS variable name.

`--collection` is required and selects a REST collection by stable ID or unique exact name, including nested collections. Ancestor auth, headers and variables are inherited; child settings override parent settings. Use IDs in automation because names can change. `--env` selects one environment using the same ID/name rule; omission selects no environment. Request variables override collection variables, which override environment variables, following the existing runner. Requests run in the workspace's declared order. Each invocation is scoped to the supplied directory; no desktop workspace registration is required.

Validation checks the complete v2 workspace using the desktop decoder, including GraphQL definitions. Execution currently supports REST only. Workspace mode supports `--iteration-count`, `--delay`, `--legacy-sandbox` and `--reporter-junit`; CSV `--iteration-data` remains available in export-file mode only and is explicitly rejected in workspace mode.

Workspace commands do not write definitions, migrate the directory or perform Git operations. Format checking requires `--check` and only reports noncanonical files. Reports must be outside the workspace, with an existing parent directory, and cannot target a symbolic link, hard link or directory. Workspace delays must be integers from 0 to 2147483647 milliseconds. Use a separate checkout in CI: the reader checks that its two snapshots match but does not acquire the desktop process's locks.

Workspace execution emits a JSON report (`--json` makes it compact). It suppresses raw runner/script logs, removes raw error payloads and redacts bound secret strings from test messages. Do not print transformed or encoded secrets from scripts; string redaction cannot recognize arbitrary transformations. Transport and script errors become JUnit error cases as well as failing exit codes. For automation, exits are `0` for success, `1` for invalid workspace/missing secrets/test or execution failure, and `2` for invalid command arguments or unsupported execution modes. Command parsing diagnostics use stderr; workspace inspection/execution diagnostics and reports use stdout. Legacy `auk test <export.json>` remains supported.
