import * as Output from "alchemy/Output";
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { GoogleLive } from "#/google/credentials";
import { HttpMcpServer, mcpEndpoint } from "#/mcp/server";
import type { Authentication } from "#/services/authentication";

/**
 * The HTTP MCP server as a Worker or a Lambda serves it, admitting callers
 * by `authentication`. Its services are built in the scope Alchemy keeps open
 * for the instance, not through `Effect.provide`, whose scope closes once this
 * effect returns: the Google token they cache must outlive it.
 */
export const serveMcp = <E, R>(authentication: Layer.Layer<Authentication, E, R>) =>
  Effect.gen(function* () {
    const services = yield* Layer.build(Layer.mergeAll(authentication, GoogleLive));
    const handler = yield* HttpRouter.toHttpEffect(HttpMcpServer).pipe(
      Effect.provideContext(services),
      Effect.orDie,
    );
    return { fetch: handler };
  });

/** The MCP endpoint of a deployment at `base`, as a deploy prints it. */
export const mcpUrl = (base: Output.Output<string | undefined>) =>
  base.pipe(Output.map((url) => (url === undefined ? "" : mcpEndpoint(url).href)));
