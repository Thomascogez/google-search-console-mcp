import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { json, sentTo, withServer } from "#test/support/fake-google";
import { callTool } from "#test/support/mcp";

const siteUrl = "https://www.example.com/";
const sitemapUrl = "https://www.example.com/sitemap.xml";
const sitemaps =
  "https://searchconsole.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fwww.example.com%2F/sitemaps";
const sitemapPath = `${sitemaps}/https%3A%2F%2Fwww.example.com%2Fsitemap.xml`;

/** A sitemap as Google gives it: its counts are int64, which JSON carries as strings. */
const googleSitemap = {
  path: sitemapUrl,
  type: "SITEMAP",
  isPending: false,
  isSitemapsIndex: false,
  lastSubmitted: "2026-12-01T10:00:00.000Z",
  lastDownloaded: "2026-12-02T08:30:00.000Z",
  warnings: "3",
  errors: "0",
  contents: [{ type: "WEB", submitted: "1200", indexed: "0" }],
};

const sitemap = {
  path: sitemapUrl,
  type: "SITEMAP",
  isPending: false,
  isSitemapsIndex: false,
  lastSubmitted: "2026-12-01T10:00:00.000Z",
  lastDownloaded: "2026-12-02T08:30:00.000Z",
  warnings: 3,
  errors: 0,
  contents: [{ type: "WEB", submitted: 1200 }],
};

describe("sitemap_list", () => {
  it.effect("should list a property's sitemaps, with their counts as numbers", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => json({ sitemap: [googleSitemap] }),
        (client) => callTool(client, "sitemap_list", { siteUrl }),
      );

      expect(sent[0]?.method).toBe("GET");
      expect(sentTo(sent[0])).toBe(sitemaps);
      expect(result.structuredContent).toEqual([sitemap]);
    }),
  );

  it.effect("should list the sitemaps of a sitemap index", () =>
    Effect.gen(function* () {
      const sitemapIndex = "https://www.example.com/sitemap-index.xml";
      const { result, sent } = yield* withServer(
        () => json({}),
        (client) => callTool(client, "sitemap_list", { siteUrl, sitemapIndex }),
      );

      expect(sent[0]?.url.searchParams.get("sitemapIndex")).toBe(sitemapIndex);
      expect(result.structuredContent).toEqual([]);
    }),
  );
});

describe("sitemap_get", () => {
  it.effect("should get one sitemap by its URL", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => json(googleSitemap),
        (client) => callTool(client, "sitemap_get", { siteUrl, sitemapUrl }),
      );

      expect(sent[0]?.method).toBe("GET");
      expect(sentTo(sent[0])).toBe(sitemapPath);
      expect(result.structuredContent).toEqual(sitemap);
    }),
  );
});

describe("sitemap_submit", () => {
  it.effect("should submit the sitemap with a PUT", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => new Response(null, { status: 204 }),
        (client) => callTool(client, "sitemap_submit", { siteUrl, sitemapUrl }),
      );

      expect(result.isError).toBe(false);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("PUT");
      expect(sentTo(sent[0])).toBe(sitemapPath);
    }),
  );
});

describe("sitemap_delete", () => {
  it.effect("should delete the sitemap with a DELETE", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => new Response(null, { status: 204 }),
        (client) => callTool(client, "sitemap_delete", { siteUrl, sitemapUrl }),
      );

      expect(result.isError).toBe(false);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("DELETE");
      expect(sentTo(sent[0])).toBe(sitemapPath);
    }),
  );
});
