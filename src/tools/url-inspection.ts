import * as Api from "@distilled.cloud/gcp/searchconsole_v1";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";

import { googleCall, GoogleCallFailed } from "#/google/call";
import { reads } from "./hints";
import { SiteUrl } from "./sites";

const Verdict = Schema.String.annotate({ description: "PASS, PARTIAL, FAIL or NEUTRAL." });

const Issue = Schema.Struct({
  severity: Schema.optional(Schema.String).annotate({ description: "WARNING or ERROR." }),
  issueMessage: Schema.optional(Schema.String),
});

const IndexStatus = Schema.Struct({
  verdict: Schema.optional(Verdict).annotate({
    description: "Whether the URL is in Google's index (PASS) or not.",
  }),
  coverageState: Schema.optional(Schema.String).annotate({
    description: "Why, as the Page indexing report says it: `Submitted and indexed`, and the like.",
  }),
  indexingState: Schema.optional(Schema.String).annotate({
    description:
      "Whether the page allows indexing: INDEXING_ALLOWED, BLOCKED_BY_META_TAG, BLOCKED_BY_HTTP_HEADER or BLOCKED_BY_ROBOTS_TXT.",
  }),
  robotsTxtState: Schema.optional(Schema.String).annotate({
    description: "ALLOWED or DISALLOWED by robots.txt.",
  }),
  pageFetchState: Schema.optional(Schema.String).annotate({
    description:
      "Whether Google could fetch the page: SUCCESSFUL, SOFT_404, NOT_FOUND, SERVER_ERROR, REDIRECT_ERROR, ACCESS_DENIED, and the like.",
  }),
  lastCrawlTime: Schema.optional(Schema.String).annotate({
    description: "When Google last crawled it; absent if it never did.",
  }),
  crawledAs: Schema.optional(Schema.String).annotate({ description: "MOBILE or DESKTOP." }),
  googleCanonical: Schema.optional(Schema.String).annotate({
    description: "The URL Google chose as canonical.",
  }),
  userCanonical: Schema.optional(Schema.String).annotate({
    description: "The URL the page declares canonical.",
  }),
  sitemap: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Sitemaps Google knows list the URL.",
  }),
  referringUrls: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Pages that link to it.",
  }),
});

const RichResults = Schema.Struct({
  verdict: Schema.optional(Verdict),
  detectedItems: Schema.optional(
    Schema.Array(
      Schema.Struct({
        richResultType: Schema.optional(Schema.String).annotate({
          description: "Such as Breadcrumbs or FAQ.",
        }),
        items: Schema.optional(
          Schema.Array(
            Schema.Struct({
              name: Schema.optional(Schema.String),
              issues: Schema.optional(Schema.Array(Issue)),
            }),
          ),
        ),
      }),
    ),
  ),
});

const Amp = Schema.Struct({
  verdict: Schema.optional(Verdict),
  ampUrl: Schema.optional(Schema.String),
  ampIndexStatusVerdict: Schema.optional(Verdict),
  indexingState: Schema.optional(Schema.String),
  robotsTxtState: Schema.optional(Schema.String),
  pageFetchState: Schema.optional(Schema.String),
  lastCrawlTime: Schema.optional(Schema.String),
  issues: Schema.optional(Schema.Array(Issue)),
});

const Inspection = Schema.Struct({
  inspectionResultLink: Schema.optional(Schema.String).annotate({
    description: "The inspection in Search Console, for a person to open.",
  }),
  indexStatusResult: Schema.optional(IndexStatus).annotate({
    description: "The URL's status in Google's index.",
  }),
  richResultsResult: Schema.optional(RichResults).annotate({
    description: "The rich results Google found on the page; absent if none.",
  }),
  ampResult: Schema.optional(Amp).annotate({
    description: "The AMP version's status; absent if the page has none.",
  }),
}).annotate({ description: "What Google's index knows of a URL." });

const UrlInspectionTools = Toolkit.make(
  reads(
    Tool.make("url_inspect", {
      description:
        "Inspect a URL as Google's index knows it: whether it is indexed and why not, its canonical URL, last crawl, and rich results. It reads the index; it does not test the live page.",
      parameters: Schema.Struct({
        siteUrl: SiteUrl,
        inspectionUrl: Schema.NonEmptyString.annotate({
          description: "The URL to inspect, under siteUrl.",
        }),
        languageCode: Schema.optionalKey(Schema.String).annotate({
          description: "The language of issue messages, as a BCP-47 code: en-US when omitted.",
        }),
      }),
      success: Inspection,
      failure: GoogleCallFailed,
    }),
  ),
);

export const UrlInspection = McpServer.toolkit(UrlInspectionTools).pipe(
  Layer.provide(
    UrlInspectionTools.toLayer(
      Effect.gen(function* () {
        const inspectUrl = yield* googleCall(Api.inspectUrlInspectionIndex);
        return UrlInspectionTools.of({
          url_inspect: (request) =>
            inspectUrl(request).pipe(Effect.map((response) => response.inspectionResult ?? {})),
        });
      }),
    ),
  ),
);
