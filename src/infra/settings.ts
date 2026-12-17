import { Config, Schema } from "effect";

/** A comma-separated setting, as a list without blank entries. */
export const listSetting = (key: string) =>
  Config.Array(Schema.String, key).pipe(
    Config.map((entries) => entries.map((entry) => entry.trim()).filter((entry) => entry !== "")),
  );
