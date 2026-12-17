import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { googleError, unexpected, withServer } from "#test/support/fake-google";
import { callTool, textOf } from "#test/support/mcp";

describe("the MCP server", () => {
  it.effect("should list its ten tools", () =>
    Effect.gen(function* () {
      const { result: tools } = yield* withServer(unexpected, (client) => client.listTools());

      expect(tools.map((tool) => tool.name).toSorted()).toEqual([
        "search_analytics_query",
        "site_add",
        "site_delete",
        "site_get",
        "site_list",
        "sitemap_delete",
        "sitemap_get",
        "sitemap_list",
        "sitemap_submit",
        "url_inspect",
      ]);
    }),
  );

  it.effect("should tell agents which tools only read and which delete", () =>
    Effect.gen(function* () {
      const { result: tools } = yield* withServer(unexpected, (client) => client.listTools());
      const hints = (toolName: string) => {
        const annotations = tools.find((tool) => tool.name === toolName)?.annotations;
        return { readOnly: annotations?.readOnlyHint, destructive: annotations?.destructiveHint };
      };

      // Both are POSTs that only read.
      expect(hints("search_analytics_query")).toEqual({ readOnly: true, destructive: false });
      expect(hints("url_inspect")).toEqual({ readOnly: true, destructive: false });
      expect(hints("sitemap_submit")).toEqual({ readOnly: false, destructive: false });
      expect(hints("site_delete")).toEqual({ readOnly: false, destructive: true });
      expect(hints("sitemap_delete")).toEqual({ readOnly: false, destructive: true });
    }),
  );

  it.effect("should show agents Google's refusal, with its status", () =>
    Effect.gen(function* () {
      const { result } = yield* withServer(
        () =>
          googleError(
            403,
            "PERMISSION_DENIED",
            "User does not have sufficient permission for site 'sc-domain:example.com'.",
          ),
        (client) => callTool(client, "site_list", {}),
      );

      expect(result.isError).toBe(true);
      expect(JSON.parse(textOf(result))).toEqual({
        _tag: "GoogleCallFailed",
        kind: "Forbidden",
        code: "PERMISSION_DENIED",
        reason: "User does not have sufficient permission for site 'sc-domain:example.com'.",
      });
    }),
  );
});
