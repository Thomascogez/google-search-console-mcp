import * as AWS from "@alchemy.run/aws";
import * as Test from "@alchemy.run/test/Vitest";
import { describe, expect } from "@effect/vitest";
import * as Alchemy from "alchemy";
import { Effect } from "effect";

import { mcpScope, UserPoolIssuer } from "#/infra/aws/cognito/user-pool";
import { SearchConsoleMcpAws } from "#/infra/aws/stack";
import { deploySettings } from "#test/support/fake-google";
import { makeLocalIssuer } from "#test/support/local-issuer";
import { mcpClient, postStatus } from "#test/support/mcp";

/** Named after its platform: two tests' stacks under one name in local state delete each other's resources. */
const Stack = Alchemy.Stack(
  "SearchConsoleMcpAws",
  { providers: AWS.providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const outputs = yield* SearchConsoleMcpAws;
    return { ...outputs, issuer: yield* UserPoolIssuer };
  }),
);

const { test, beforeAll, deploy } = Test.make({ providers: AWS.providers(), dev: true });

/**
 * The Lambda running in floci, trusting a stand-in for the user pool in place
 * of its keys. These cases call no Google API: what a call sends Google is
 * tested in process (`test/tools/`).
 */
const lambda = beforeAll(
  Effect.gen(function* () {
    const cognito = yield* makeLocalIssuer;
    const { url, issuer, clientIds } = yield* deploy(Stack).pipe(
      Effect.provide(
        deploySettings({
          AWS_REGION: "us-east-1",
          AWS_COGNITO_CLIENTS: "ci",
          AWS_COGNITO_LOCAL_KEYS: cognito.keySet,
        }),
      ),
    );
    const endpoint = new URL(url);
    // Floci starts the Lambda's first container on its first request, slower than a test may take.
    yield* postStatus(endpoint, {});
    const [clientId] = clientIds;
    if (clientId === undefined) {
      return yield* Effect.die(new Error("The stack created no Cognito client"));
    }
    const claims = {
      iss: issuer,
      sub: "program",
      client_id: clientId,
      token_use: "access",
      scope: mcpScope,
    };
    return {
      endpoint,
      signedIn: { authorization: `Bearer ${yield* cognito.sign(claims)}` },
      wrongToken: { authorization: `Bearer ${yield* cognito.forge(claims)}` },
    };
  }),
  // A machine's first run pulls floci's images: the cluster's, then the Lambda runtime's.
  { timeout: 300_000 },
);

describe("the AWS Lambda", () => {
  test(
    "should serve the Search Console tools to a caller with a token of the user pool",
    Effect.gen(function* () {
      const { endpoint, signedIn } = yield* lambda;
      const client = yield* mcpClient(endpoint, signedIn);

      const tools = yield* client.listTools();

      expect(tools.map((tool) => tool.name)).toContain("site_list");
    }),
    { timeout: 60_000 },
  );

  test(
    "should answer 401 to a call without a token or with one the pool did not sign",
    Effect.gen(function* () {
      const { endpoint, wrongToken } = yield* lambda;

      const statuses = yield* Effect.all([
        postStatus(endpoint, {}),
        postStatus(endpoint, wrongToken),
      ]);

      expect(statuses).toEqual([401, 401]);
    }),
    { timeout: 60_000 },
  );
});
