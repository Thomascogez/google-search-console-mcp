import { Effect } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import type { McpSchema } from "effect/ai";
import { HttpClient, HttpClientRequest } from "effect/http";

export const mcpClient = (url: URL, headers: Readonly<Record<string, string>> = {}) =>
  McpClient.make({ name: "search-console-mcp-test", version: "0.0.0" }).pipe(
    Effect.provideServiceEffect(
      McpClient.Transport,
      McpClient.http({ url, protocol: McpProtocol.v2026_07_28, headers }),
    ),
  );

type Arguments = NonNullable<(typeof McpSchema.CallTool.payloadSchema.Type)["arguments"]>;

/** Calls the tool named `toolName` as an agent does, and answers what the agent reads back. */
export const callTool = (client: McpClient.McpClient, toolName: string, args: Arguments) =>
  client.listTools().pipe(
    Effect.flatMap((tools) => {
      const tool = tools.find((candidate) => candidate.name === toolName);
      return tool === undefined
        ? Effect.die(new Error(`The server has no tool named ${toolName}`))
        : client.callTool({ tool, arguments: args });
    }),
  );

export const postStatus = (url: URL, headers: Readonly<Record<string, string>>) =>
  HttpClient.HttpClient.pipe(
    Effect.flatMap((http) =>
      http.execute(HttpClientRequest.post(url).pipe(HttpClientRequest.setHeaders(headers))),
    ),
    Effect.map((response) => response.status),
  );

/** The text an agent reads in a tool's result: a failure, or why its arguments were refused. */
export const textOf = (result: McpSchema.CallToolResult) =>
  result.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
