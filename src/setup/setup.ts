import { resolve } from "node:path";

import * as Api from "@distilled.cloud/gcp/searchconsole_v1";
import type { Option } from "effect";
import { Config, ConfigProvider, Console, Effect, Redacted, Schema } from "effect";
import * as Fs from "effect/FileSystem";

import { googleCall } from "#/google/call";
import {
  GoogleLive,
  GoogleSignIn,
  OAuthClient,
  refreshTokenSetting,
  serviceAccountKeySetting,
} from "#/google/credentials";
import { Settings, SettingsFile, saveSettings } from "#/settings";
import { signIn } from "./oauth";

export class SetupFailed extends Schema.TaggedError<SetupFailed>()("SetupFailed", {
  message: Schema.String,
}) {}

/** What is wrong with the settings, in the words of whoever found it. */
const settingsProblem = (error: Config.ConfigError) =>
  new SetupFailed({
    message: error.cause._tag === "SourceError" ? error.cause.message : error.message,
  });

/** The JSON file at `path`, on one line, as a setting in the settings file holds it. */
const jsonLine = (path: string) =>
  Fs.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(path)),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))),
    Effect.map((json) => JSON.stringify(json)),
  );

/** Saves the service account key at `path`, once it reads as the server reads it. */
const saveServiceAccount = Effect.fnUntraced(
  function* (path: string) {
    const line = yield* jsonLine(path);
    yield* GoogleSignIn.parse(
      ConfigProvider.fromUnknown({ [serviceAccountKeySetting]: line }),
    ).pipe(Effect.mapError(settingsProblem));
    yield* saveSettings({ [serviceAccountKeySetting]: line, [refreshTokenSetting]: "" });
    const settings = yield* SettingsFile;
    yield* Console.log(
      `Saved the key in ${settings.path} as ${serviceAccountKeySetting}. Keep the downloaded file safe, or delete it.`,
    );
  },
  (effect, path) =>
    effect.pipe(
      Effect.mapError(
        (cause) =>
          new SetupFailed({
            message: `${path} is not a service account's JSON key: ${cause.message}`,
          }),
      ),
    ),
);

/** The JSON the Google Cloud console downloads for a Desktop app OAuth client. */
const DesktopClient = Config.schema(
  Schema.fromJsonString(
    Schema.Struct({
      installed: Schema.Struct({ client_id: Schema.String, client_secret: Schema.String }),
    }),
  ),
  "client",
);

/** The OAuth client in the file at `path`, or else the one in the settings. */
const oauthClient = (path: string | undefined) =>
  path === undefined
    ? Effect.gen(function* () {
        const settings = yield* SettingsFile;
        return yield* OAuthClient.pipe(
          Effect.mapError(
            (cause) =>
              new SetupFailed({
                message: `No OAuth client: give the JSON of a Desktop app client (\`npx @thomas.ca/google-search-console-mcp setup --oauth path/to/client.json\`), or set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in ${settings.path}. ${cause.message}`,
              }),
          ),
          Effect.provide(Settings),
        );
      })
    : jsonLine(path).pipe(
        Effect.flatMap((line) => DesktopClient.parse(ConfigProvider.fromUnknown({ client: line }))),
        Effect.map(({ installed }) => ({
          clientId: installed.client_id,
          clientSecret: Redacted.make(installed.client_secret),
        })),
        Effect.mapError(
          (cause) =>
            new SetupFailed({
              message: `${path} is not the JSON of a Desktop app OAuth client: ${cause.message}`,
            }),
        ),
      );

/** Signs you in, and saves the client and the refresh token. */
const saveOAuth = Effect.fnUntraced(function* (path: string | undefined) {
  const client = yield* oauthClient(path);
  const refreshToken = yield* signIn(client);
  yield* saveSettings({
    GOOGLE_CLIENT_ID: client.clientId,
    GOOGLE_CLIENT_SECRET: Redacted.value(client.clientSecret),
    [refreshTokenSetting]: refreshToken,
    [serviceAccountKeySetting]: "",
  });
  const settings = yield* SettingsFile;
  yield* Console.log(
    `Saved the OAuth client and ${refreshTokenSetting} in ${settings.path}.${path === undefined ? "" : " Keep the downloaded file safe, or delete it."}`,
  );
});

/** Signs in as the settings say, and lists the Search Console properties that sign-in reaches. */
const check = Effect.gen(function* () {
  const signedIn = yield* GoogleSignIn.pipe(Effect.mapError(settingsProblem));
  const who =
    signedIn._tag === "ServiceAccount"
      ? `as the service account ${signedIn.email}`
      : "with your own Google login";
  const sites = yield* googleCall(Api.listSites).pipe(
    Effect.flatMap((listSites) => listSites({})),
    Effect.map((response) => response.siteEntry ?? []),
    Effect.mapError(
      (failure) =>
        new SetupFailed({ message: `Google refused the sign-in ${who}: ${failure.reason}` }),
    ),
    Effect.provide(GoogleLive),
  );

  yield* Console.log(`Signed in to Google ${who}.`);
  const addIt =
    signedIn._tag === "ServiceAccount"
      ? `add ${signedIn.email} as a user in its Search Console settings (Settings > Users and permissions): Full lets it submit and delete sitemaps, Restricted only read.`
      : "add your account as a user in its Search Console settings (Settings > Users and permissions), or sign in again with an account that has it.";
  if (sites.length === 0) {
    yield* Console.log(`It reaches no property yet. For each property it should reach, ${addIt}`);
    return;
  }
  yield* Console.log(
    `It reaches ${sites.length === 1 ? "1 property" : `${sites.length} properties`}:`,
  );
  for (const site of sites) {
    yield* Console.log(`  ${site.siteUrl ?? ""} (${site.permissionLevel ?? "unknown permission"})`);
  }
  yield* Console.log(`For another property, ${addIt}`);
}).pipe(Effect.provide(Settings));

/**
 * Saves how the server signs in to Google in the settings file, then checks
 * which Search Console properties that sign-in reaches:
 *
 * - `file` alone is a service account's JSON key, as the Google Cloud console
 *   downloads it (IAM & Admin > Service accounts > Keys > Add key > JSON).
 * - `oauth` signs you in with your own Google login, in your browser, through
 *   an OAuth client of type Desktop app: the JSON in `file`, or else the id
 *   and secret already in the settings.
 * - Neither only checks the sign-in already saved.
 *
 * The key or client is of a project with the Google Search Console API
 * enabled. Saving one sign-in clears the other, as the server refuses to start
 * with both.
 */
export const setup = Effect.fnUntraced(function* (options: {
  readonly oauth: boolean;
  readonly file: Option.Option<string>;
}) {
  const file = options.file._tag === "Some" ? resolve(options.file.value) : undefined;
  if (options.oauth) {
    yield* saveOAuth(file);
  } else if (file !== undefined) {
    yield* saveServiceAccount(file);
  }
  yield* check;
});
