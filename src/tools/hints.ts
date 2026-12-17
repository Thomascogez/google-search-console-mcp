import type { Schema } from "effect";
import { Tool } from "effect/ai";

type AnyTool<
  Name extends string,
  Config,
  Requirements,
  Execution extends Tool.Execution,
> = Tool.Tool<
  Name,
  Config & {
    readonly parameters: Schema.Constraint;
    readonly success: Schema.Constraint;
    readonly failure: Schema.Constraint;
    readonly failureMode: Tool.FailureMode;
  },
  Requirements,
  Execution
>;

/** What an agent may assume of a tool's effect on Search Console. Calling any of them twice does what calling once does. */
const hints =
  (readOnly: boolean, destructive: boolean) =>
  <Name extends string, Config, Requirements, Execution extends Tool.Execution>(
    tool: AnyTool<Name, Config, Requirements, Execution>,
  ) =>
    tool
      .annotate(Tool.Readonly, readOnly)
      .annotate(Tool.Destructive, destructive)
      .annotate(Tool.Idempotent, true);

/** The tool only reads, whatever its HTTP method. */
export const reads = hints(true, false);

/** The tool adds or changes something, and removes nothing. */
export const writes = hints(false, false);

export const deletes = hints(false, true);
