import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Cause, Console, Effect } from "effect";
import { Argument, CliError, Command, Flag } from "effect/cli";

import packageJson from "../package.json" with { type: "json" };
import { SettingsFile } from "./settings";
import { setup } from "./setup/setup";
import { serveStdio } from "./stdio";

export const { version } = packageJson;

const setupCommand = Command.make(
  "setup",
  {
    oauth: Flag.Boolean("oauth").pipe(
      Flag.withDescription(
        "Sign in with your own Google login, in your browser, through an OAuth client of type Desktop app.",
      ),
      Flag.withDefault(false),
    ),
    file: Argument.String("file").pipe(
      Argument.withDescription(
        "A service account's JSON key; with --oauth, the JSON of the OAuth client (else the one already saved).",
      ),
      Argument.optional,
    ),
  },
  setup,
).pipe(
  Command.withDescription(
    "Saves how the server signs in to Google, then lists the Search Console properties it reaches. Without a file or --oauth, only checks the sign-in already saved.",
  ),
);

/** `google-search-console-mcp` serves MCP over stdio; `google-search-console-mcp setup` sets up its Google sign-in. */
export const command = Command.make("google-search-console-mcp", {}, () => serveStdio).pipe(
  Command.withDescription("An MCP server for Google Search Console, over stdio."),
  Command.withSubcommands([setupCommand]),
);

const run = Command.run(command, { version });

/**
 * Why the CLI stopped, as a person reads it: a failure's message (a settings
 * problem in the words of whoever found it), or a defect's trace. Nothing when
 * the CLI printed it already, with its usage, or when it was interrupted.
 */
export const stopReason = (cause: Cause.Cause<Effect.Error<typeof run>>) => {
  const failure = Cause.findError(cause);
  if (failure._tag === "Success") {
    const error = failure.success;
    if (CliError.isCliError(error)) {
      return;
    }
    return error._tag === "ConfigError" && error.cause._tag === "SourceError"
      ? error.cause.message
      : error.message;
  }
  return Cause.hasInterruptsOnly(cause) ? undefined : Cause.pretty(cause);
};

/**
 * Runs the CLI on `settingsFile`, exiting with 1 when it stops on a failure or
 * a defect, which it prints on stderr: stdout is MCP's.
 */
export const runCli = (settingsFile: string) => {
  NodeRuntime.runMain(
    run.pipe(
      Effect.tapCause((cause) => {
        const reason = stopReason(cause);
        return reason === undefined ? Effect.void : Console.error(reason);
      }),
      Effect.provideService(SettingsFile, { path: settingsFile }),
      Effect.provide(NodeServices.layer),
    ),
    { disableErrorReporting: true },
  );
};
