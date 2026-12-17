import * as Api from "@distilled.cloud/gcp/searchconsole_v1";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";

import { googleCall, GoogleCallFailed } from "#/google/call";
import { reads } from "./hints";
import { SiteUrl } from "./sites";

/** A day, as Search Analytics counts them: in Pacific Time. */
const Day = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/u, { message: "Expected a date as YYYY-MM-DD" }),
);

/** What Google filters rows by; rows group by DATE and HOUR too. */
const filterable = [
  "QUERY",
  "PAGE",
  "COUNTRY",
  "DEVICE",
  "SEARCH_APPEARANCE",
  "BRANDED_CLASSIFICATION",
] as const;

const Dimension = Schema.Literals([...filterable, "DATE", "HOUR"]);

const FilterDimension = Schema.Literals(filterable);

const DimensionFilter = Schema.Struct({
  dimension: FilterDimension,
  operator: Schema.optionalKey(
    Schema.Literals([
      "EQUALS",
      "NOT_EQUALS",
      "CONTAINS",
      "NOT_CONTAINS",
      "INCLUDING_REGEX",
      "EXCLUDING_REGEX",
    ]),
  ).annotate({ description: "How to compare: EQUALS when omitted. Not case-sensitive." }),
  expression: Schema.String.annotate({
    description:
      "The value to compare with: a query, a page URL, a country as ISO 3166-1 alpha-3 (`usa`), a device (DESKTOP, MOBILE, TABLET), or an RE2 regular expression for the REGEX operators.",
  }),
});

const DimensionFilterGroup = Schema.Struct({
  groupType: Schema.optionalKey(Schema.Literals(["AND"])).annotate({
    description: "How the group's filters combine: AND, the only one Google offers.",
  }),
  filters: Schema.optionalKey(Schema.mutable(Schema.Array(DimensionFilter))),
  filterLists: Schema.optionalKey(
    Schema.mutable(
      Schema.Array(
        Schema.Struct({
          dimension: Schema.Literals(["COUNTRY", "DEVICE"]),
          expressions: Schema.mutable(Schema.Array(Schema.String)).annotate({
            description: "A row matches when its value equals any of these, up to 1,000.",
          }),
        }),
      ),
    ),
  ).annotate({ description: "Filters that match any of several countries or devices." }),
});

const SearchType = Schema.Literals([
  "WEB",
  "IMAGE",
  "VIDEO",
  "NEWS",
  "DISCOVER",
  "GOOGLE_NEWS",
  "WEB_MULTIMODAL",
]);

const AggregationType = Schema.Literals([
  "AUTO",
  "BY_PROPERTY",
  "BY_PAGE",
  "BY_NEWS_SHOWCASE_PANEL",
]);

const DataState = Schema.Literals(["FINAL", "ALL", "HOURLY_ALL"]);

const RowLimit = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 25_000 }));

const StartRow = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

const SearchAnalyticsRow = Schema.Struct({
  keys: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "The row's value of each dimension grouped by, in the order asked.",
  }),
  clicks: Schema.optional(Schema.Finite),
  impressions: Schema.optional(Schema.Finite),
  ctr: Schema.optional(Schema.Finite).annotate({
    description: "Clicks per impression, from 0 to 1.",
  }),
  position: Schema.optional(Schema.Finite).annotate({
    description: "The average position in search results, 1 being the top.",
  }),
});

const SearchAnalyticsReport = Schema.Struct({
  rows: Schema.Array(SearchAnalyticsRow).annotate({
    description:
      "One row per combination of the dimensions grouped by, most clicks first; none when no data matches.",
  }),
  responseAggregationType: Schema.optional(Schema.String).annotate({
    description: "How Google aggregated the data: BY_PROPERTY or BY_PAGE.",
  }),
  metadata: Schema.optional(
    Schema.Struct({
      firstIncompleteDate: Schema.optional(Schema.String).annotate({
        description: "The first day whose data is still incomplete, with dataState ALL.",
      }),
      firstIncompleteHour: Schema.optional(Schema.String).annotate({
        description: "The first hour whose data is still incomplete, with dataState HOURLY_ALL.",
      }),
    }),
  ),
});

const SearchAnalyticsTools = Toolkit.make(
  reads(
    Tool.make("search_analytics_query", {
      description:
        "Query a property's Google Search traffic: clicks, impressions, click-through rate and average position, over a range of days, grouped by the dimensions you choose. Days without data are left out; data from the last two or three days may be incomplete.",
      parameters: Schema.Struct({
        siteUrl: SiteUrl,
        startDate: Day.annotate({
          description: "The first day, as YYYY-MM-DD in Pacific Time.",
        }),
        endDate: Day.annotate({
          description: "The last day, as YYYY-MM-DD in Pacific Time, on or after startDate.",
        }),
        dimensions: Schema.optionalKey(Schema.mutable(Schema.Array(Dimension))).annotate({
          description:
            "What to group rows by, in this order: each row's keys follow it. None gives one row of totals.",
        }),
        type: Schema.optionalKey(SearchType).annotate({
          description: "Which results to count: WEB when omitted.",
        }),
        dimensionFilterGroups: Schema.optionalKey(
          Schema.mutable(Schema.Array(DimensionFilterGroup)),
        ).annotate({
          description:
            "Keep only the rows that pass every group; a dimension can be filtered without grouping by it.",
        }),
        aggregationType: Schema.optionalKey(AggregationType).annotate({
          description:
            "AUTO when omitted. BY_PROPERTY counts a search once for the property, BY_PAGE once per page; grouping or filtering by page needs AUTO or BY_PAGE.",
        }),
        dataState: Schema.optionalKey(DataState).annotate({
          description:
            "FINAL when omitted: only final data. ALL adds the recent, incomplete days; HOURLY_ALL does too, for grouping by HOUR.",
        }),
        rowLimit: Schema.optionalKey(RowLimit).annotate({
          description: "At most this many rows, from 1 to 25,000: 1,000 when omitted.",
        }),
        startRow: Schema.optionalKey(StartRow).annotate({
          description: "Skip this many rows, to page through: 0 when omitted.",
        }),
      }),
      success: SearchAnalyticsReport,
      failure: GoogleCallFailed,
    }),
  ),
);

export const SearchAnalytics = McpServer.toolkit(SearchAnalyticsTools).pipe(
  Layer.provide(
    SearchAnalyticsTools.toLayer(
      Effect.gen(function* () {
        const querySearchanalytics = yield* googleCall(Api.querySearchanalytics);
        return SearchAnalyticsTools.of({
          search_analytics_query: (query) =>
            querySearchanalytics(query).pipe(
              Effect.map((report) => Object.assign(report, { rows: report.rows ?? [] })),
            ),
        });
      }),
    ),
  ),
);
