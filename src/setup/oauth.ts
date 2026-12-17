/**
 * Signs you in to Google in your browser with your own OAuth client, for a
 * refresh token. The client must be a Desktop app client: Google sends the
 * browser back to any port on 127.0.0.1 for one, where this listens for that
 * one request. It asks for offline access, so that Google issues a refresh
 * token, with PKCE.
 */
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import type { Config } from "effect";
import { Console, Deferred, Effect, Layer, Redacted, Schema } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpIncomingMessage,
  HttpServer,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import type { OAuthClient } from "#/google/credentials";
import { scopes } from "#/google/credentials";

type Client = Config.Success<typeof OAuthClient>;

const authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenUrl = "https://oauth2.googleapis.com/token";

/** Google's answer to a code exchange. */
const Tokens = Schema.Struct({
  refresh_token: Schema.optionalKey(Schema.String),
  scope: Schema.String,
});

/** Google's answer when it refuses a request, with the reason. */
const OAuthError = Schema.Struct({
  error: Schema.String,
  error_description: Schema.optionalKey(Schema.String),
});

/** Google did not sign you in: you declined, Google refused, or the answer was not this sign-in's. */
export class SignInFailed extends Schema.TaggedError<SignInFailed>()("SignInFailed", {
  message: Schema.String,
}) {}

/** `size` secure random bytes, as base64url: PKCE's code verifier, and the state. */
const randomToken = (size: number) =>
  SecureRandom.SecureRandom.pipe(
    Effect.flatMap((random) => random.randomBytes(size)),
    Effect.map((bytes) => Base64Url.encode(bytes)),
  );

/** PKCE's S256 code challenge for `verifier`. */
const codeChallenge = (verifier: string) =>
  Digest.Digest.pipe(
    Effect.flatMap((digest) => digest.digest(Digest.sha256, new TextEncoder().encode(verifier))),
    Effect.map((hash) => Base64Url.encode(hash)),
  );

/**
 * Serves the redirect Google sends the browser back with: completes `outcome`
 * with its code, or with why there is none.
 */
const receiveRedirect = (
  redirectUri: string,
  state: string,
  outcome: Deferred.Deferred<string, SignInFailed>,
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const params = new URL(request.url, redirectUri).searchParams;
    const code = params.get("code");
    const failure =
      params.get("state") === state
        ? (params.get("error") ?? (code === null ? "Google sent no code" : undefined))
        : "the answer was not this sign-in's: its state does not match";
    if (failure !== undefined) {
      yield* Deferred.fail(outcome, new SignInFailed({ message: `Not signed in: ${failure}` }));
      return HttpServerResponse.text(`Not signed in: ${failure}.`, { status: 400 });
    }
    yield* Deferred.succeed(outcome, code ?? "");
    return HttpServerResponse.text(
      "Google sent the sign-in back. You can close this tab: the terminal says whether it worked.",
    );
  });

/** Exchanges `code` for tokens, as the client that asked for it. */
const exchangeCode = Effect.fnUntraced(function* (
  client: Client,
  options: { readonly code: string; readonly verifier: string; readonly redirectUri: string },
) {
  const response = yield* HttpClient.execute(
    HttpClientRequest.post(tokenUrl).pipe(
      HttpClientRequest.bodyUrlParams({
        grant_type: "authorization_code",
        code: options.code,
        code_verifier: options.verifier,
        redirect_uri: options.redirectUri,
        client_id: client.clientId,
        client_secret: Redacted.value(client.clientSecret),
      }),
    ),
  );
  if (response.status !== 200) {
    const refusal = yield* HttpIncomingMessage.schemaBodyJson(OAuthError)(response);
    return yield* new SignInFailed({
      message: `Google refused the sign-in: ${refusal.error_description ?? refusal.error}`,
    });
  }
  return yield* HttpIncomingMessage.schemaBodyJson(Tokens)(response);
});

/** Signs you in with `client`, in the browser, and gives the refresh token Google issues. */
export const signIn = Effect.fnUntraced(
  function* (client: Client) {
    const verifier = yield* randomToken(32);
    const state = yield* randomToken(16);

    const server = yield* HttpServer.HttpServer;
    const redirectUri = HttpServer.formatAddress(server.address);
    const outcome = yield* Deferred.make<string, SignInFailed>();
    yield* server.serve(receiveRedirect(redirectUri, state, outcome));

    const authorize = new URL(authorizeUrl);
    for (const [key, value] of Object.entries({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: scopes.join(" "),
      access_type: "offline",
      // Google issues a refresh token only when it asks for consent.
      prompt: "consent",
      state,
      code_challenge: yield* codeChallenge(verifier),
      code_challenge_method: "S256",
    })) {
      authorize.searchParams.set(key, value);
    }
    yield* Console.log(
      `Open this link and sign in with the Google account the server should use:\n\n${authorize.href}\n`,
    );

    const code = yield* Deferred.await(outcome);
    const tokens = yield* exchangeCode(client, { code, verifier, redirectUri });
    if (tokens.refresh_token === undefined) {
      return yield* new SignInFailed({ message: "Google issued no refresh token" });
    }
    const granted = new Set(tokens.scope.split(" "));
    if (scopes.some((scope) => !granted.has(scope))) {
      return yield* new SignInFailed({
        message: `You did not let the server manage your Search Console data (${scopes.join(" ")}): sign in again and allow it.`,
      });
    }
    return tokens.refresh_token;
  },
  Effect.scoped,
  Effect.provide(
    Layer.mergeAll(
      NodeHttpServer.layerServer(() => createServer(), { host: "127.0.0.1", port: 0 }),
      FetchHttpClient.layer,
      SecureRandom.layerWebCrypto,
      Digest.layerWebCrypto,
    ),
  ),
);
