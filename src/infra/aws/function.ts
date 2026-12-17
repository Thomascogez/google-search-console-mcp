import * as Lambda from "@alchemy.run/aws/Lambda";
import { Duration, Effect } from "effect";

import { serveMcp } from "#/infra/serve-mcp";
import { AuthenticationCognito, CognitoEnv } from "./cognito/authentication";

export default Lambda.Function(
  "Api",
  Effect.gen(function* () {
    return {
      main: import.meta.url,
      functionUrl: true,
      // At the default 3 seconds, a Search Analytics query over a long range can be cut off.
      timeout: Duration.seconds(30),
      env: yield* CognitoEnv,
    };
  }),
  serveMcp(AuthenticationCognito),
);
