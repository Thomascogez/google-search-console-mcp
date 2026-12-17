import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";

import { SearchConsoleMcpCloudflare } from "#/infra/cloudflare/stack";

export default Alchemy.Stack(
  "SearchConsoleMcp",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  SearchConsoleMcpCloudflare,
);
