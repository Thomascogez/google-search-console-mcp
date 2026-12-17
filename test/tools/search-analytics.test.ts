import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { json, sentTo, unexpected, withServer } from "#test/support/fake-google";
import { callTool, textOf } from "#test/support/mcp";

const siteUrl = "sc-domain:example.com";
const november = { siteUrl, startDate: "2026-11-01", endDate: "2026-11-30" };

describe("search_analytics_query", () => {
  it.effect("should send Google the query and return its rows", () =>
    Effect.gen(function* () {
      const rows = [
        { keys: ["mail burn", "MOBILE"], clicks: 12, impressions: 340, ctr: 0.035, position: 4.2 },
      ];
      const { result, sent } = yield* withServer(
        () => json({ rows, responseAggregationType: "byProperty" }),
        (client) =>
          callTool(client, "search_analytics_query", {
            ...november,
            dimensions: ["QUERY", "DEVICE"],
            dimensionFilterGroups: [
              { filters: [{ dimension: "COUNTRY", operator: "EQUALS", expression: "fra" }] },
            ],
            rowLimit: 10,
          }),
      );

      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("POST");
      expect(sentTo(sent[0])).toBe(
        "https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query",
      );
      expect(sent[0]?.body).toEqual({
        startDate: "2026-11-01",
        endDate: "2026-11-30",
        dimensions: ["QUERY", "DEVICE"],
        dimensionFilterGroups: [
          { filters: [{ dimension: "COUNTRY", operator: "EQUALS", expression: "fra" }] },
        ],
        rowLimit: 10,
      });
      expect(result.structuredContent).toEqual({ rows, responseAggregationType: "byProperty" });
    }),
  );

  it.effect("should return no rows when Google has no data", () =>
    Effect.gen(function* () {
      const { result } = yield* withServer(
        () => json({ responseAggregationType: "byProperty" }),
        (client) => callTool(client, "search_analytics_query", november),
      );

      expect(result.structuredContent).toEqual({ rows: [], responseAggregationType: "byProperty" });
    }),
  );

  it.effect("should refuse a dimension Google does not list, without calling Google", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(unexpected, (client) =>
        callTool(client, "search_analytics_query", { ...november, dimensions: ["KEYWORD"] }),
      );

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('["dimensions"][0]');
      expect(sent).toHaveLength(0);
    }),
  );

  it.effect("should refuse a date that is not YYYY-MM-DD, or a row limit past 25,000", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(unexpected, (client) =>
        Effect.all([
          callTool(client, "search_analytics_query", { ...november, startDate: "11/01/2026" }),
          callTool(client, "search_analytics_query", { ...november, rowLimit: 30_000 }),
        ]),
      );

      expect(result.map((refusal) => refusal.isError)).toEqual([true, true]);
      expect(textOf(result[0])).toContain("YYYY-MM-DD");
      expect(textOf(result[1])).toContain('["rowLimit"]');
      expect(sent).toHaveLength(0);
    }),
  );
});
