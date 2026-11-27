import chalk from "chalk";
import { Command } from "commander";
import * as E from "fp-ts/Either";

import { version } from "../package.json";
import {
  runWorkspace,
  validateWorkspace,
  WorkspaceError,
} from "./workspace/commands";
import { handleError } from "./handlers/error";

const accent = chalk.greenBright;

/**
 * * Program Default Configuration
 */
const CLI_BEFORE_ALL_TXT = `auk: The ${accent(
  "Auk"
)} CLI - Version ${version} (${accent(
  "https://auk.mamahuhu.io/"
)}) ${chalk.black.bold.bgYellowBright(" ALPHA ")} \n`;

const CLI_AFTER_ALL_TXT = `\nFor more help, head on to ${accent(
  "https://auk.mamahuhu.io/docs/reference/cli/"
)}`;

const program = new Command();

program
  .name("auk")
  .version(version, "-v, --ver", "see the current version of auk-cli")
  .usage("[options or commands] arguments")
  .addHelpText("beforeAll", CLI_BEFORE_ALL_TXT)
  .addHelpText("after", CLI_AFTER_ALL_TXT)
  .configureHelp({
    optionTerm: (option) => accent(option.flags),
    subcommandTerm: (cmd) => accent(cmd.name(), cmd.usage()),
    argumentTerm: (arg) => accent(arg.name()),
  })
  .addHelpCommand(false)
  .showHelpAfterError(true);

program.exitOverride().configureOutput({
  writeErr: (str) => process.stderr.write(str),
  outputError: (str, write) =>
    handleError({ code: "INVALID_ARGUMENT", data: E.toError(str) }),
});

/**
 * * CLI Commands
 */
program
  .command("test")
  .argument("[file_path]", "path to an auk collection json file for CI testing")
  .option(
    "-e, --env <file_path>",
    "environment export file, or a v2 environment ID/unique exact name with --workspace"
  )
  .option(
    "-d, --delay <delay_in_ms>",
    "delay in milliseconds(ms) between consecutive requests within a collection"
  )
  .option(
    "--reporter-junit [path]",
    "generate JUnit report optionally specifying the path"
  )
  .option(
    "--iteration-count <no_of_iterations>",
    "number of iterations to run the test",
    Number
  )
  .option(
    "--iteration-data <file_path>",
    "path to a CSV file for data-driven testing"
  )
  .option("--workspace <directory>", "read a v2 workspace directly")
  .option(
    "--collection <id-or-name>",
    "select a REST collection by stable ID or unique exact name"
  )
  .option(
    "--secret <id=ENV_NAME>",
    "bind a secret variable ID to an OS environment variable",
    (v, prev: string[]) => [...prev, v],
    []
  )
  .option(
    "--value <id=ENV_NAME>",
    "override a non-secret variable using an OS environment variable",
    (v, prev: string[]) => [...prev, v],
    []
  )
  .option("--json", "emit a machine-readable workspace report")
  .option("--legacy-sandbox", "Opt out from the experimental scripting sandbox")
  .allowExcessArguments(false)
  .allowUnknownOption(false)
  .description("running auk collection.json file")
  .addHelpText(
    "after",
    `\nFor help, head on to ${accent(
      "https://auk.mamahuhu.io/docs/reference/cli/#command"
    )}`
  )
  .action(async (pathOrId, options) => {
    const overrides: Record<string, unknown> = {};

    // Choose `auk-junit-report.xml` as the default value if `reporter-junit` flag is supplied without a value
    if (options.reporterJunit === true) {
      overrides.reporterJunit = "auk-junit-report.xml";
    }

    const effectiveOptions = { ...options, ...overrides };

    if (options.workspace) {
      if (pathOrId)
        throw new WorkspaceError("WORKSPACE_FILE_ARGUMENT_CONFLICT", 2);
      await runWorkspace(effectiveOptions);
    } else {
      if (
        !pathOrId ||
        options.collection ||
        options.secret?.length ||
        options.value?.length ||
        options.json
      )
        throw new WorkspaceError("INVALID_ARGUMENT", 2);
      const { test } = await import("./commands/test");
      await test(pathOrId, effectiveOptions)();
    }
  });

const workspaceCommand = program
  .command("workspace")
  .description("inspect a v2 workspace without writing files");
workspaceCommand
  .command("validate <directory>")
  .option("--json", "emit JSON diagnostics")
  .action((directory, options) =>
    validateWorkspace(directory, false, !!options.json)
  );
workspaceCommand
  .command("format <directory>")
  .requiredOption("--check", "check canonical JSON without writing")
  .option("--json", "emit JSON diagnostics")
  .action((directory, options) =>
    validateWorkspace(directory, true, !!options.json)
  );

export const cli = async (args: string[]) => {
  try {
    await program.parseAsync(args);
  } catch (e) {
    if ((e as { exitCode?: number }).exitCode === 0) return;
    if (e instanceof WorkspaceError)
      console.error(JSON.stringify({ valid: false, code: e.code }));
    else if (!(e as { code?: string }).code?.startsWith("commander."))
      console.error("CLI_EXECUTION_FAILED");
    process.exitCode =
      e instanceof WorkspaceError
        ? e.exitCode
        : (e as { code?: string }).code?.startsWith("commander.")
          ? 2
          : 1;
  }
};
