#!/usr/bin/env node
import { homedir } from "node:os";

import { runCli } from "./cli";
import { userSettingsFile } from "./settings";

runCli(userSettingsFile(process.env, homedir()));
