import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { json, sentTo, withServer } from "#test/support/fake-google";
import { callTool } from "#test/support/mcp";

describe("url_inspect", () => {
  it.effect("should ask Google's index about the URL and return its result", () =>
    Effect.gen(function* () {
      const inspectionResult = {
        inspectionResultLink: "https://search.google.com/search-console/inspect?resource_id=x",
        indexStatusResult: {
          verdict: "PASS",
          coverageState: "Submitted and indexed",
          indexingState: "INDEXING_ALLOWED",
          lastCrawlTime: "2026-12-10T04:12:00Z",
          googleCanonical: "https://www.example.com/pricing",
        },
      };
      const { result, sent } = yield* withServer(
        () => json({ inspectionResult }),
        (client) =>
          callTool(client, "url_inspect", {
            siteUrl: "sc-domain:example.com",
            inspectionUrl: "https://www.example.com/pricing",
          }),
      );

      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("POST");
      expect(sentTo(sent[0])).toBe(
        "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
      );
      expect(sent[0]?.body).toEqual({
        siteUrl: "sc-domain:example.com",
        inspectionUrl: "https://www.example.com/pricing",
      });
      expect(result.structuredContent).toEqual(inspectionResult);
    }),
  );
});
