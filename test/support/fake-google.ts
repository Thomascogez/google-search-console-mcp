import { fromAccessToken } from "@distilled.cloud/gcp";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";

import { HttpMcpServer, mcpEndpoint } from "#/mcp/server";
import { Authentication } from "#/services/authentication";
import { mcpClient } from "./mcp";

export interface SentRequest {
  readonly method: string;
  readonly url: URL;
  readonly authorization: string | null;
  readonly body: unknown;
}

/** Where a request went, without the `alt=json` distilled adds to each. */
export const sentTo = (request: SentRequest | undefined) =>
  request === undefined ? undefined : `${request.url.origin}${request.url.pathname}`;

/** Answers each request the server sends Google, in Google's place. */
export type GoogleAnswer = (request: SentRequest) => Response;

export const json = (body: unknown, httpStatus = 200) =>
  new Response(JSON.stringify(body), {
    status: httpStatus,
    headers: { "content-type": "application/json" },
  });

/** Google's error body: https://cloud.google.com/apis/design/errors#http_mapping. */
export const googleError = (code: number, googleStatus: string, message: string) =>
  json({ error: { code, status: googleStatus, message } }, code);

/** Fails the call of a test that expects the server not to call Google. */
export const unexpected = () =>
  googleError(500, "INTERNAL", "The test did not expect this request");

export const testAccessToken = "test-access-token";

/**
 * A service account key of no account, for a deployment that never calls
 * Google: distilled reads the private key only when it first signs in.
 */
export const unusedServiceAccountKey = JSON.stringify({
  client_email: "unused@search-console-mcp.iam.gserviceaccount.com",
  private_key: "unused",
});

/**
 * A deploy's settings, over the ones Alchemy reads (the shell, then the
 * repository's `.env`) but with no Google setting from those: a developer's
 * `.env` holds a real sign-in, which beside `unusedServiceAccountKey` would
 * make two.
 */
export const deploySettings = (settings: Readonly<Record<string, string>>) =>
  Layer.effect(
    ConfigProvider.ConfigProvider,
    Effect.map(ConfigProvider.ConfigProvider, (alchemy) =>
      ConfigProvider.orElse(
        ConfigProvider.fromUnknown({
          GOOGLE_SERVICE_ACCOUNT_KEY: unusedServiceAccountKey,
          ...settings,
        }),
        ConfigProvider.make((path) =>
          String(path[0]).startsWith("GOOGLE_") ? Effect.undefined : alchemy.load(path),
        ),
      ),
    ),
  );

/** The Worker and Lambda tests check who each platform admits; here everyone is. */
const AdmitEveryone = Layer.succeed(
  Authentication,
  Authentication.of({ authenticate: () => Effect.void }),
);

/** A `fetch` that `answer` plays Google behind, and the requests it got. */
export const fakeGoogle = (answer: GoogleAnswer) => {
  const sent: Array<SentRequest> = [];
  const google: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const text = await request.text();
    const recorded: SentRequest = {
      method: request.method,
      url: new URL(request.url),
      authorization: request.headers.get("authorization"),
      body:
        text === ""
          ? undefined
          : (request.headers.get("content-type") ?? "").includes("json")
            ? JSON.parse(text)
            : text,
    };
    sent.push(recorded);
    return answer(recorded);
  };
  return { sent, google };
};

/**
 * Runs `use` with an MCP client of the HTTP server Cloudflare and AWS serve,
 * in this process, signed in to a fake Google that `answer` plays. Answers
 * what `use` did, and the requests the server sent Google meanwhile.
 */
export const withServer = <A, E>(
  answer: GoogleAnswer,
  use: (client: Effect.Success<ReturnType<typeof mcpClient>>) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const { sent, google } = fakeGoogle(answer);
    const { handler, dispose } = HttpRouter.toWebHandler(
      HttpMcpServer.pipe(
        Layer.provide([
          AdmitEveryone,
          fromAccessToken({ accessToken: Redacted.make(testAccessToken) }),
          FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, google))),
        ]),
      ),
      { disableLogger: true },
    );
    yield* Effect.addFinalizer(() => Effect.promise(dispose));
    const result = yield* mcpClient(mcpEndpoint("http://search-console-mcp.test")).pipe(
      Effect.flatMap(use),
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, (input, init) =>
        handler(new Request(input, init)),
      ),
    );
    return { result, sent };
  });
