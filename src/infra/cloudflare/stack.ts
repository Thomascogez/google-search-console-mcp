import { Effect } from "effect";

import { mcpUrl } from "#/infra/serve-mcp";
import ApiWorker from "./worker";

export const SearchConsoleMcpCloudflare = Effect.gen(function* () {
  const worker = yield* ApiWorker;
  return { url: mcpUrl(worker.url) };
});
