import * as Api from "@distilled.cloud/gcp/searchconsole_v1";
import { Effect, Layer, Schema } from "effect";
import { McpServer, Tool, Toolkit } from "effect/ai";

import { googleCall, GoogleCallFailed } from "#/google/call";
import { deletes, reads, writes } from "./hints";

export const SiteUrl = Schema.NonEmptyString.annotate({
  description:
    "The property: `sc-domain:example.com` for a Domain property, or a URL-prefix property's URL with its protocol and trailing slash, such as `https://www.example.com/`. site_list lists yours.",
});

const OneSite = Schema.Struct({ siteUrl: SiteUrl });

const Site = Schema.Struct({
  siteUrl: Schema.optional(Schema.String).annotate({ description: "The property." }),
  permissionLevel: Schema.optional(Schema.String).annotate({
    description:
      "The permission the server's Google account has on the property: SITE_OWNER, SITE_FULL_USER, SITE_RESTRICTED_USER, or SITE_UNVERIFIED_USER for a property added but not verified.",
  }),
  platformProperty: Schema.optional(
    Schema.Struct({
      platform: Schema.optional(Schema.String).annotate({
        description: "YOUTUBE, INSTAGRAM, TIKTOK or X.",
      }),
      handle: Schema.optional(Schema.String).annotate({ description: "The profile's handle." }),
    }),
  ).annotate({
    description: "For a platform property (a `sc-creator-profile:` URL): its platform and profile.",
  }),
}).annotate({
  description:
    "A Search Console property, and the permission the server's Google account has on it.",
});

const SiteTools = Toolkit.make(
  reads(
    Tool.make("site_list", {
      description:
        "List the Search Console properties the server's Google account can open: those that list it as a user.",
      success: Schema.Array(Site),
      failure: GoogleCallFailed,
    }),
  ),
  reads(
    Tool.make("site_get", {
      description: "Get one property, and the permission the server's Google account has on it.",
      parameters: OneSite,
      success: Site,
      failure: GoogleCallFailed,
    }),
  ),
  writes(
    Tool.make("site_add", {
      description:
        "Add a property to the Search Console of the server's Google account. It stays unverified until an owner adds that account as a user, or its ownership is verified.",
      parameters: OneSite,
      failure: GoogleCallFailed,
    }),
  ),
  deletes(
    Tool.make("site_delete", {
      description:
        "Remove a property from the Search Console of the server's Google account. Its data stays with Google for its other users.",
      parameters: OneSite,
      failure: GoogleCallFailed,
    }),
  ),
);

export const Sites = McpServer.toolkit(SiteTools).pipe(
  Layer.provide(
    SiteTools.toLayer(
      Effect.gen(function* () {
        const listSites = yield* googleCall(Api.listSites);
        const getSites = yield* googleCall(Api.getSites);
        const addSites = yield* googleCall(Api.addSites);
        const deleteSites = yield* googleCall(Api.deleteSites);
        return SiteTools.of({
          site_list: () => listSites({}).pipe(Effect.map((response) => response.siteEntry ?? [])),
          site_get: getSites,
          site_add: (site) => addSites(site).pipe(Effect.asVoid),
          site_delete: (site) => deleteSites(site).pipe(Effect.asVoid),
        });
      }),
    ),
  ),
);
