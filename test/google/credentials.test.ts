import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";

import { GoogleSignIn } from "#/google/credentials";
import { unusedServiceAccountKey } from "#test/support/fake-google";

const signInFrom = (settings: Record<string, string>) =>
  GoogleSignIn.parse(ConfigProvider.fromUnknown(settings));

const failureOf = (settings: Record<string, string>) =>
  signInFrom(settings).pipe(Effect.flip, Effect.map(String));

const oauthClient = { GOOGLE_CLIENT_ID: "client-id", GOOGLE_CLIENT_SECRET: "client-secret" };

describe("GoogleSignIn", () => {
  it.effect("should sign in as the service account whose key is set", () =>
    Effect.gen(function* () {
      const signIn = yield* signInFrom({ GOOGLE_SERVICE_ACCOUNT_KEY: unusedServiceAccountKey });

      expect(signIn).toMatchObject({
        _tag: "ServiceAccount",
        email: "unused@search-console-mcp.iam.gserviceaccount.com",
      });
    }),
  );

  it.effect("should sign in as you with a refresh token and the client that issued it", () =>
    Effect.gen(function* () {
      const signIn = yield* signInFrom({ ...oauthClient, GOOGLE_REFRESH_TOKEN: "refresh-token" });

      expect(signIn).toMatchObject({ _tag: "OAuth", client: { clientId: "client-id" } });
    }),
  );

  it.effect("should take an empty setting as unset, as `.env` leaves a cleared one", () =>
    Effect.gen(function* () {
      const signIn = yield* signInFrom({
        ...oauthClient,
        GOOGLE_REFRESH_TOKEN: "",
        GOOGLE_SERVICE_ACCOUNT_KEY: unusedServiceAccountKey,
      });

      expect(signIn._tag).toBe("ServiceAccount");
    }),
  );

  it.effect("should refuse to choose between a key and a refresh token", () =>
    Effect.gen(function* () {
      const failure = yield* failureOf({
        ...oauthClient,
        GOOGLE_REFRESH_TOKEN: "refresh-token",
        GOOGLE_SERVICE_ACCOUNT_KEY: unusedServiceAccountKey,
      });

      expect(failure).toContain("keep one");
    }),
  );

  it.effect("should fail with what to run when no sign-in is set", () =>
    Effect.gen(function* () {
      expect(yield* failureOf({})).toContain("npx @thomas.ca/google-search-console-mcp setup");
    }),
  );

  it.effect("should name the missing client of a refresh token", () =>
    Effect.gen(function* () {
      const failure = yield* failureOf({ GOOGLE_REFRESH_TOKEN: "refresh-token" });

      expect(failure).toContain("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
    }),
  );
});
