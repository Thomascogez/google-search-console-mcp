/**
 * The CLI the package installs, on the repository's `.env` in place of the
 * user's settings file: `vp run stdio`, `vp run google:setup`, `vp run inspector`.
 */
import { runCli } from "#/cli";
import { repositorySettingsFile } from "#/settings";

runCli(repositorySettingsFile);
