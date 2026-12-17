import * as AWS from "@alchemy.run/aws";
import * as Alchemy from "alchemy";

import { SearchConsoleMcpAws } from "#/infra/aws/stack";

export default Alchemy.Stack(
  "SearchConsoleMcp",
  { providers: AWS.providers(), state: AWS.state() },
  SearchConsoleMcpAws,
);
