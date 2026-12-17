import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { NodeFileSystem } from "@effect/platform-node";
import { ConfigProvider, Context, Effect, Layer } from "effect";
import * as Fs from "effect/FileSystem";

/** The `.env` file a run reads its settings from, and `setup` saves them in. */
export class SettingsFile extends Context.Service<SettingsFile, { readonly path: string }>()(
  "google-search-console-mcp/SettingsFile",
) {}

/** The repository's `.env`, wherever the process was started from: the repo's scripts and deploys read it. */
export const repositorySettingsFile = fileURLToPath(new URL("../.env", import.meta.url));

/**
 * The installed bin's settings file, in the user's config folder:
 * `$XDG_CONFIG_HOME`, or `~/.config` when it is unset or empty (as the XDG
 * Base Directory spec says).
 */
export const userSettingsFile = (
  env: Readonly<Record<string, string | undefined>>,
  home: string,
) => {
  const config =
    env.XDG_CONFIG_HOME === undefined || env.XDG_CONFIG_HOME === ""
      ? join(home, ".config")
      : env.XDG_CONFIG_HOME;
  return join(config, "google-search-console-mcp", ".env");
};

/**
 * Settings from the process's environment, then from the settings file when
 * there is one: an MCP client's `env` wins over the file.
 */
export const Settings = ConfigProvider.layerAdd(
  Effect.gen(function* () {
    const fs = yield* Fs.FileSystem;
    const { path } = yield* SettingsFile;
    return (yield* fs.exists(path))
      ? yield* ConfigProvider.fromDotEnv({ path })
      : ConfigProvider.fromEnvRecord({});
  }),
).pipe(Layer.provide(NodeFileSystem.layer));

/**
 * `contents` of a `.env` file, with `key` set to `value`: on its line, or on a
 * new last line. An empty `value` clears the setting, adding no line for it.
 */
export const withSetting = (contents: string, key: string, value: string) => {
  const line = `${key}=${value}`;
  const lines = contents.split("\n");
  const at = lines.findIndex((existing) => existing.startsWith(`${key}=`));
  if (at !== -1) {
    return lines.with(at, line).join("\n");
  }
  if (value === "") {
    return contents;
  }
  const separator = contents === "" || contents.endsWith("\n") ? "" : "\n";
  return `${contents}${separator}${line}\n`;
};

/**
 * Sets `settings` in the settings file, creating it and its folder when
 * missing, and leaves both readable by their owner alone: the file holds secrets.
 */
export const saveSettings = Effect.fnUntraced(function* (
  settings: Readonly<Record<string, string>>,
) {
  const fs = yield* Fs.FileSystem;
  const { path } = yield* SettingsFile;
  yield* fs.makeDirectory(dirname(path), { recursive: true, mode: 0o700 });
  const contents = (yield* fs.exists(path)) ? yield* fs.readFileString(path) : "";
  yield* fs.writeFileString(
    path,
    Object.entries(settings).reduce(
      (updated, [key, value]) => withSetting(updated, key, value),
      contents,
    ),
    // A new file is owner-only from the start; the mode applies only to a file it creates.
    { mode: 0o600 },
  );
  yield* fs.chmod(path, 0o600);
}, Effect.provide(NodeFileSystem.layer));
