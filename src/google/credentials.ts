import { fromAuthorizedUser, fromServiceAccountKey } from "@distilled.cloud/gcp";
import { Config, Effect, Layer, Redacted, Schema } from "effect";
import { SourceError } from "effect/ConfigProvider";
import { FetchHttpClient } from "effect/http";
import { isSome } from "effect/Option";

/** A service account's JSON key, as the Google Cloud console downloads it. */
const ServiceAccountKey = Schema.Struct({
  client_email: Schema.String,
  private_key: Schema.String,
  private_key_id: Schema.optional(Schema.String),
});

export const serviceAccountKeySetting = "GOOGLE_SERVICE_ACCOUNT_KEY";
export const refreshTokenSetting = "GOOGLE_REFRESH_TOKEN";

const ServiceAccount = Config.schema(
  Schema.fromJsonString(ServiceAccountKey),
  serviceAccountKeySetting,
);

/** Your own OAuth client, of type Desktop app: `google-search-console-mcp setup --oauth` signs you in with it. */
export const OAuthClient = Config.all({
  clientId: Config.String("GOOGLE_CLIENT_ID"),
  clientSecret: Config.Redacted("GOOGLE_CLIENT_SECRET"),
});

/**
 * The OAuth scope the tools need: `webmasters`, as adding and deleting
 * properties and sitemaps writes. `webmasters.readonly` would do for the rest.
 */
export const scopes = ["https://www.googleapis.com/auth/webmasters"];

/** A way the server signs in to Google. */
type SignIn =
  | {
      readonly _tag: "ServiceAccount";
      readonly email: string;
      readonly key: typeof ServiceAccountKey.Type;
    }
  | {
      readonly _tag: "OAuth";
      readonly client: Config.Success<typeof OAuthClient>;
      readonly refreshToken: Redacted.Redacted;
    };

/** Fails a read of the settings with `message`, for one who runs or deploys the server. */
const unclear = (message: string) => Config.fail(new SourceError({ message }));

/**
 * How the server signs in to Google, from its settings; `google-search-console-mcp setup`
 * saves one and clears the other.
 *
 * - `GOOGLE_SERVICE_ACCOUNT_KEY`: a service account's JSON key, on one line.
 *   It reaches the Search Console properties that list its email as a user.
 * - `GOOGLE_REFRESH_TOKEN`, with `OAuthClient`: your own Google login. It
 *   reaches every property your account can open.
 *
 * On Cloudflare and AWS, Alchemy binds the settings read here from the
 * deploying shell's environment, as secrets.
 */
export const GoogleSignIn = Config.all({
  key: Config.option(ServiceAccount),
  refreshToken: Config.option(Config.Redacted(refreshTokenSetting)),
}).pipe(
  Config.flatMap(({ key, refreshToken }): Config.Config<SignIn> => {
    if (isSome(key) && isSome(refreshToken)) {
      return unclear(
        `Both ${serviceAccountKeySetting} and ${refreshTokenSetting} are set: keep one. \`npx @thomas.ca/google-search-console-mcp setup\` saves one and clears the other.`,
      );
    }
    if (isSome(key)) {
      return Config.succeed({
        _tag: "ServiceAccount",
        email: key.value.client_email,
        key: key.value,
      });
    }
    if (isSome(refreshToken)) {
      return Config.flatMap(Config.option(OAuthClient), (client) =>
        isSome(client)
          ? Config.succeed({
              _tag: "OAuth",
              client: client.value,
              refreshToken: refreshToken.value,
            })
          : unclear(
              `${refreshTokenSetting} needs the OAuth client that issued it, in GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: \`npx @thomas.ca/google-search-console-mcp setup --oauth\` saves all three.`,
            ),
      );
    }
    return unclear(
      "No Google sign-in: run `npx @thomas.ca/google-search-console-mcp setup path/to/key.json` for a service account, or `npx @thomas.ca/google-search-console-mcp setup --oauth` for your own Google login.",
    );
  }),
);

const GoogleCredentials = Layer.unwrap(
  Effect.gen(function* () {
    const signIn = yield* GoogleSignIn;
    return signIn._tag === "ServiceAccount"
      ? fromServiceAccountKey({
          clientEmail: signIn.key.client_email,
          privateKey: Redacted.make(signIn.key.private_key),
          privateKeyId: signIn.key.private_key_id,
          scopes,
        })
      : fromAuthorizedUser({ ...signIn.client, refreshToken: signIn.refreshToken });
  }),
);

/** What the tools need to call Google: a sign-in, and an HTTP client. */
export const GoogleLive = Layer.mergeAll(GoogleCredentials, FetchHttpClient.layer);
