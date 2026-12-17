import * as Cloudflare from "@alchemy.run/cloudflare";

import { serveMcp } from "#/infra/serve-mcp";
import { McpAccess } from "./access/application";
import { AuthenticationAccess, localAudience } from "./access/authentication";

export default Cloudflare.Worker(
  "Api",
  { main: import.meta.url, access: McpAccess, dev: { access: { aud: localAudience } } },
  serveMcp(AuthenticationAccess),
);
