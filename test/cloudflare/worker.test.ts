import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Test from "@alchemy.run/test/Vitest";
import { describe, expect } from "@effect/vitest";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

import { accessTokenHeader, localAudience } from "#/infra/cloudflare/access/authentication";
import { SearchConsoleMcpCloudflare } from "#/infra/cloudflare/stack";
import { deploySettings } from "#test/support/fake-google";
import { makeLocalIssuer } from "#test/support/local-issuer";
import { mcpClient, postStatus } from "#test/support/mcp";

/** Named after its platform: two tests' stacks under one name in local state delete each other's resources. */
const Stack = Alchemy.Stack(
  "SearchConsoleMcpCloudflare",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  SearchConsoleMcpCloudflare,
);

const { test, beforeAll, deploy } = Test.make({ providers: Cloudflare.providers(), dev: true });

const teamDomain = "search-console-mcp.test";

/**
 * The Worker running in workerd, trusting a stand-in for Access in place of
 * the team's keys. These cases call no Google API: what a call sends Google
 * is tested in process (`test/tools/`).
 */
const worker = beforeAll(
  Effect.gen(function* () {
    const access = yield* makeLocalIssuer;
    const { url } = yield* deploy(Stack).pipe(
      Effect.provide(
        deploySettings({
          CLOUDFLARE_ACCESS_TEAM_DOMAIN: teamDomain,
          CLOUDFLARE_ACCESS_LOCAL_KEYS: access.keySet,
        }),
      ),
    );
    const claims = { iss: `https://${teamDomain}`, aud: localAudience, sub: "test" };
    return {
      endpoint: new URL(url),
      signedIn: { [accessTokenHeader]: yield* access.sign(claims) },
      wrongToken: { [accessTokenHeader]: yield* access.forge(claims) },
    };
  }),
);

describe("the Cloudflare Worker", () => {
  test(
    "should serve the Search Console tools to a caller Access let through",
    Effect.gen(function* () {
      const { endpoint, signedIn } = yield* worker;
      const client = yield* mcpClient(endpoint, signedIn);

      const tools = yield* client.listTools();

      expect(tools.map((tool) => tool.name)).toContain("site_list");
    }),
  );

  test(
    "should answer 401 to a call without a token or with one Access did not sign",
    Effect.gen(function* () {
      const { endpoint, wrongToken } = yield* worker;

      const statuses = yield* Effect.all([
        postStatus(endpoint, {}),
        postStatus(endpoint, wrongToken),
      ]);

      expect(statuses).toEqual([401, 401]);
    }),
  );
});
