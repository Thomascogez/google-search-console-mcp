import { NodeStdio } from "@effect/platform-node";
import { Effect, Layer, Logger } from "effect";

import { GoogleLive } from "#/google/credentials";
import { StdioMcpServer } from "#/mcp/server";
import { Settings } from "#/settings";

/** Serves the tools over stdio, signed in to Google as the settings say, until stdin closes. */
export const serveStdio = StdioMcpServer.pipe(
  Layer.provide([GoogleLive, NodeStdio.layer]),
  Layer.provide(Settings),
  Layer.launch,
  // stdout carries the protocol: logs go to stderr.
  Effect.provideService(Logger.LogToStderr, true),
);
