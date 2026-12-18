import { generateKeyPairSync } from "node:crypto";

import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Command } from "effect/cli";
import * as Fs from "effect/FileSystem";
import { FetchHttpClient } from "effect/http";

import { command, version } from "#/cli";
import { SettingsFile } from "#/settings";
import { fakeGoogle, json, sentTo, testAccessToken } from "#test/support/fake-google";

/** A service account's JSON key, as the Google Cloud console downloads it, with a key distilled can sign with. */
const serviceAccountKey = JSON.stringify(
  {
    type: "service_account",
    client_email: "mcp@project.iam.gserviceaccount.com",
    private_key_id: "key-id",
    private_key: generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    }).privateKey,
  },
  null,
  2,
);

/** Google, granting every token and listing no property. */
const google = fakeGoogle((request) =>
  request.url.pathname === "/token"
    ? json({ access_token: testAccessToken, expires_in: 3600, token_type: "Bearer" })
    : json({}),
);

/**
 * Runs the CLI with `args`, on a settings file holding `settings`, in a
 * temporary folder that also holds `files`. Answers how the run ended, and
 * the settings file after it.
 */
const runCli = (
  args: ReadonlyArray<string>,
  { settings, files = {} }: { readonly settings?: string; readonly files?: Record<string, string> },
) =>
  Effect.gen(function* () {
    const fs = yield* Fs.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped();
    const path = `${folder}/.env`;
    if (settings !== undefined) {
      yield* fs.writeFileString(path, settings);
    }
    for (const [file, contents] of Object.entries(files)) {
      yield* fs.writeFileString(`${folder}/${file}`, contents);
    }
    const ended = yield* Command.runWith(command, { version })(
      args.map((arg) => arg.replace("<folder>", folder)),
    ).pipe(
      Effect.provideService(SettingsFile, { path }),
      Effect.provideService(FetchHttpClient.Fetch, google.google),
      Effect.result,
    );
    const after = (yield* fs.exists(path)) ? yield* fs.readFileString(path) : undefined;
    return { ended, after };
  }).pipe(Effect.provide(NodeServices.layer));

const failureMessage = (ended: Effect.Success<ReturnType<typeof runCli>>["ended"]) =>
  ended._tag === "Failure" && "message" in ended.failure ? ended.failure.message : "";

describe("setup", () => {
  it.effect("should save a service account key and clear a refresh token", () =>
    Effect.gen(function* () {
      const { ended, after } = yield* runCli(["setup", "<folder>/key.json"], {
        settings: "GOOGLE_REFRESH_TOKEN=abc\n",
        files: { "key.json": serviceAccountKey },
      });

      expect(ended._tag).toBe("Success");
      expect(after).toBe(
        `GOOGLE_REFRESH_TOKEN=\nGOOGLE_SERVICE_ACCOUNT_KEY=${JSON.stringify(JSON.parse(serviceAccountKey))}\n`,
      );
      expect(sentTo(google.sent.at(-1))).toBe(
        "https://searchconsole.googleapis.com/webmasters/v3/sites",
      );
    }),
  );

  it.effect(
    "should refuse a file that is not a service account key, and leave the settings untouched",
    () =>
      Effect.gen(function* () {
        const { ended, after } = yield* runCli(["setup", "<folder>/key.json"], {
          settings: "GOOGLE_REFRESH_TOKEN=abc\n",
          files: { "key.json": JSON.stringify({ installed: { client_id: "id" } }) },
        });

        expect(failureMessage(ended)).toContain("is not a service account's JSON key");
        expect(after).toBe("GOOGLE_REFRESH_TOKEN=abc\n");
      }),
  );

  it.effect("should read the OAuth client from the file given after --oauth", () =>
    Effect.gen(function* () {
      const { ended } = yield* runCli(["setup", "--oauth", "<folder>/client.json"], {
        files: { "client.json": JSON.stringify({ web: { client_id: "id" } }) },
      });

      expect(failureMessage(ended)).toContain(
        "client.json is not the JSON of a Desktop app OAuth client",
      );
    }),
  );

  it.effect("should fail with what to run when no sign-in is set", () =>
    Effect.gen(function* () {
      const { ended } = yield* runCli(["setup"], {});

      expect(failureMessage(ended)).toContain("npx @thomas.ca/google-search-console-mcp setup");
    }),
  );
});
