import { Cause, Effect, Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Authentication } from "#/services/authentication";
import { SearchAnalytics } from "#/tools/search-analytics";
import { Sitemaps } from "#/tools/sitemaps";
import { Sites } from "#/tools/sites";
import { UrlInspection } from "#/tools/url-inspection";
import packageJson from "../../package.json" with { type: "json" };

const server = {
  name: "google-search-console",
  version: packageJson.version,
  instructions:
    "Google Search Console, as the server's Google account sees it: the properties that list that account as a user, their search traffic, sitemaps, and URLs in Google's index. A property missing from site_list has not been shared with that account. Every tool names a property by its siteUrl, as site_list gives it.",
};

const registrations = Layer.mergeAll(Sites, Sitemaps, SearchAnalytics, UrlInspection);

const RequireAuthentication = HttpRouter.middleware(
  Effect.gen(function* () {
    const authentication = yield* Authentication;
    return (httpEffect) =>
      HttpServerRequest.HttpServerRequest.pipe(
        Effect.flatMap((request) => authentication.authenticate(request)),
        Effect.matchEffect({
          onFailure: (error) =>
            Effect.logWarning("Refused a request", Cause.fail(error)).pipe(
              Effect.as(HttpServerResponse.empty({ status: 401 })),
            ),
          onSuccess: () => httpEffect,
        }),
      );
  }),
  { global: true },
);

const mcpPath = "/mcp";

/** Where a server deployed at `base` answers MCP clients. */
export const mcpEndpoint = (base: string | URL) => new URL(mcpPath, base);

/**
 * The MCP server over HTTP, for Cloudflare and AWS: stateless, one request at
 * a time, as a Worker or a Lambda serves it. It answers 401 to any request its
 * platform's `Authentication` does not admit, before any MCP handling.
 */
export const HttpMcpServer = Layer.mergeAll(
  McpServer.layerHttpRequestScoped({
    ...server,
    path: mcpPath,
    protocols: [McpProtocol.v2026_07_28],
    registrations,
  }),
  RequireAuthentication,
);

/**
 * The server over stdio, for an MCP client that starts it on your machine. It
 * speaks every protocol version Effect knows, since a local client may be old.
 */
export const StdioMcpServer = McpServer.layerStdio({
  ...server,
  protocols: [
    McpProtocol.v2026_07_28,
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05,
  ],
  registrations,
});
