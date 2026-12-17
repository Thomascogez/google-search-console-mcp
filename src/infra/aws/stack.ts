import { Effect } from "effect";

import { mcpUrl } from "#/infra/serve-mcp";
import { ServiceClients } from "./cognito/clients";
import ApiFunction from "./function";

export const SearchConsoleMcpAws = Effect.gen(function* () {
  const api = yield* ApiFunction;
  const clients = yield* ServiceClients;
  return {
    url: mcpUrl(api.functionUrl),
    tokenEndpoint: clients.tokenEndpoint,
    clientIds: clients.clientIds,
  };
});
