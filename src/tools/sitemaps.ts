import * as Api from "@distilled.cloud/gcp/searchconsole_v1";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";

import { googleCall, GoogleCallFailed } from "#/google/call";
import { deletes, reads, writes } from "./hints";
import { SiteUrl } from "./sites";

/** A sitemap of a property. Google's API names it `feedpath`; agents read `sitemapUrl`. */
const OneSitemap = Schema.Struct({
  siteUrl: SiteUrl,
  feedpath: Schema.NonEmptyString.annotate({
    description: "The sitemap's full URL, such as `https://www.example.com/sitemap.xml`.",
  }),
}).pipe(Schema.encodeKeys({ feedpath: "sitemapUrl" }));

/** Google gives counts as decimal strings (int64 in JSON): agents read them as numbers. */
const Count = Schema.flip(Schema.FiniteFromString);

const Sitemap = Schema.Struct({
  path: Schema.optional(Schema.String).annotate({ description: "The sitemap's URL." }),
  type: Schema.optional(Schema.String).annotate({
    description:
      "SITEMAP, URL_LIST, RSS_FEED, ATOM_FEED, PATTERN_SITEMAP, or NOT_SITEMAP when Google could not read it as one.",
  }),
  isSitemapsIndex: Schema.optional(Schema.Boolean).annotate({
    description: "Whether it is an index of other sitemaps.",
  }),
  isPending: Schema.optional(Schema.Boolean).annotate({
    description: "Whether Google has yet to process it.",
  }),
  lastSubmitted: Schema.optional(Schema.String).annotate({
    description: "When it was last submitted, in RFC 3339.",
  }),
  lastDownloaded: Schema.optional(Schema.String).annotate({
    description: "When Google last downloaded it, in RFC 3339.",
  }),
  errors: Schema.optional(Count).annotate({
    description: "Problems with the sitemap itself, which stop Google processing it.",
  }),
  warnings: Schema.optional(Count).annotate({
    description: "Problems with URLs in the sitemap, generally not critical.",
  }),
  contents: Schema.optional(
    Schema.Array(
      Schema.Struct({
        type: Schema.optional(Schema.String).annotate({
          description: "WEB, IMAGE, VIDEO, NEWS, MOBILE, ANDROID_APP, IOS_APP or PATTERN.",
        }),
        submitted: Schema.optional(Count).annotate({
          description: "How many URLs of this type it lists.",
        }),
      }),
    ),
  ).annotate({ description: "How many URLs it lists, by type of content." }),
}).annotate({
  description:
    "A sitemap submitted for a property, or listed in a sitemap index, and how Google processed it.",
});

const SitemapTools = Toolkit.make(
  reads(
    Tool.make("sitemap_list", {
      description:
        "List the sitemaps submitted for a property, or those a sitemap index lists, with their errors, warnings and URL counts.",
      parameters: Schema.Struct({
        siteUrl: SiteUrl,
        sitemapIndex: Schema.optionalKey(Schema.NonEmptyString).annotate({
          description: "A sitemap index's URL: list the sitemaps it names instead.",
        }),
      }),
      success: Schema.Array(Sitemap),
      failure: GoogleCallFailed,
    }),
  ),
  reads(
    Tool.make("sitemap_get", {
      description: "Get one sitemap of a property, and how Google processed it.",
      parameters: OneSitemap,
      success: Sitemap,
      failure: GoogleCallFailed,
    }),
  ),
  writes(
    Tool.make("sitemap_submit", {
      description: "Submit a sitemap for a property, or submit it again so Google reads it soon.",
      parameters: OneSitemap,
      failure: GoogleCallFailed,
    }),
  ),
  deletes(
    Tool.make("sitemap_delete", {
      description:
        "Delete a sitemap from the property's Sitemaps report. Google may still crawl it, and the URLs it listed.",
      parameters: OneSitemap,
      failure: GoogleCallFailed,
    }),
  ),
);

export const Sitemaps = McpServer.toolkit(SitemapTools).pipe(
  Layer.provide(
    SitemapTools.toLayer(
      Effect.gen(function* () {
        const listSitemaps = yield* googleCall(Api.listSitemaps);
        const getSitemaps = yield* googleCall(Api.getSitemaps);
        const submitSitemaps = yield* googleCall(Api.submitSitemaps);
        const deleteSitemaps = yield* googleCall(Api.deleteSitemaps);
        return SitemapTools.of({
          sitemap_list: (request) =>
            listSitemaps(request).pipe(Effect.map((response) => response.sitemap ?? [])),
          sitemap_get: getSitemaps,
          sitemap_submit: (sitemap) => submitSitemaps(sitemap).pipe(Effect.asVoid),
          sitemap_delete: (sitemap) => deleteSitemaps(sitemap).pipe(Effect.asVoid),
        });
      }),
    ),
  ),
);
