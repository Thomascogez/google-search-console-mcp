import { dirname } from "node:path";

import { NodeFileSystem } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Config, Effect } from "effect";
import * as Fs from "effect/FileSystem";

import { Settings, SettingsFile, saveSettings, userSettingsFile, withSetting } from "#/settings";

describe("withSetting", () => {
  it("should replace the setting's line and keep every other line", () => {
    const contents = "# Google\n# KEY=example\nKEY=\nOTHER=1\n";

    expect(withSetting(contents, "KEY", "{}")).toBe("# Google\n# KEY=example\nKEY={}\nOTHER=1\n");
  });

  it("should add the setting on a new last line when the file has none", () => {
    expect(withSetting("KEYS=1", "KEY", "{}")).toBe("KEYS=1\nKEY={}\n");
    expect(withSetting("", "KEY", "{}")).toBe("KEY={}\n");
  });

  it("should clear the setting on its line, and add no line to clear it", () => {
    expect(withSetting("KEY={}\nOTHER=1\n", "KEY", "")).toBe("KEY=\nOTHER=1\n");
    expect(withSetting("OTHER=1\n", "KEY", "")).toBe("OTHER=1\n");
  });
});

describe("userSettingsFile", () => {
  it("should be in XDG_CONFIG_HOME when it is set", () => {
    expect(userSettingsFile({ XDG_CONFIG_HOME: "/xdg" }, "/home/me")).toBe(
      "/xdg/google-search-console-mcp/.env",
    );
  });

  it("should be in ~/.config when XDG_CONFIG_HOME is unset or empty", () => {
    const inHome = "/home/me/.config/google-search-console-mcp/.env";

    expect(userSettingsFile({}, "/home/me")).toBe(inHome);
    expect(userSettingsFile({ XDG_CONFIG_HOME: "" }, "/home/me")).toBe(inHome);
  });
});

/** A settings file at `relative`, in a temporary folder removed after the test. */
const temporarySettingsFile = (relative: string) =>
  Effect.gen(function* () {
    const fs = yield* Fs.FileSystem;
    return `${yield* fs.makeTempDirectoryScoped()}/${relative}`;
  });

describe("settings file", () => {
  it.effect("should create the settings folder and file, readable by their owner alone", () =>
    Effect.gen(function* () {
      const fs = yield* Fs.FileSystem;
      const path = yield* temporarySettingsFile("a/b/.env");

      yield* saveSettings({ KEY: "1" }).pipe(Effect.provideService(SettingsFile, { path }));

      expect(yield* fs.readFileString(path)).toBe("KEY=1\n");
      expect((yield* fs.stat(path)).mode & 0o777).toBe(0o600);
      expect((yield* fs.stat(dirname(path))).mode & 0o777).toBe(0o700);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );

  it.effect("should read a setting from the file, and the process env over it", () =>
    Effect.gen(function* () {
      const fs = yield* Fs.FileSystem;
      const path = yield* temporarySettingsFile(".env");
      yield* fs.writeFileString(
        path,
        "SETTINGS_TEST_FILE=from-file\nSETTINGS_TEST_ENV=from-file\n",
      );
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          process.env.SETTINGS_TEST_ENV = "from-env";
        }),
        () =>
          Effect.sync(() => {
            delete process.env.SETTINGS_TEST_ENV;
          }),
      );

      const read = Effect.gen(function* () {
        return yield* Config.all({
          file: Config.String("SETTINGS_TEST_FILE"),
          env: Config.String("SETTINGS_TEST_ENV"),
        });
      });

      expect(
        yield* read.pipe(Effect.provide(Settings), Effect.provideService(SettingsFile, { path })),
      ).toEqual({ file: "from-file", env: "from-env" });
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );
});
