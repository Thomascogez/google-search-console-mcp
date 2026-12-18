<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

# Project structure

An MCP server for Google Search Console, published on npm as
`.ca/google-search-console-mcp` (its command: `google-search-console-mcp`): it calls Google through distilled's SDK
(`@distilled.cloud/gcp/searchconsole_v1`), over stdio from the package's bin,
or for one owner from a Cloudflare Worker or an AWS Lambda deployed from a
clone. Its tooling is toth's (`~/Developer/agent-inbox`).

`src/tools/` has one module per Search Console resource (`sites.ts`,
`sitemaps.ts`, `search-analytics.ts`, `url-inspection.ts`): its schemas, its
tools, named `<noun>_<verb>`, and their handlers, exported as one registration
layer that `src/mcp/server.ts` lists. A change to a tool lands in its module.

- Results Google describes with enums are open strings, with the known values
  in their description: Google adds values, and a closed list would fail the
  call. Parameters are strict: an agent learns the values from the tool's schema.
- A tool's parameters go to the SDK as they are, so `tsc` checks every tool
  against the SDK's request and response types: keep it that way. Where a
  tool's name for a parameter differs from Google's, its schema renames it
  (`Schema.encodeKeys`, as `sitemapUrl` for `feedpath`). Handlers convert only
  where the tool means to (`sitemapOf` turns Google's int64 strings into numbers).
- Wrap each tool in `reads`, `writes` or `deletes` (`src/tools/hints.ts`), the
  hints agents get. Bind each SDK operation with `googleCall`
  (`src/google/call.ts`), which makes its failures `GoogleCallFailed`: the SDK
  error's tag, Google's status and its explanation as `reason`. Name no field
  of a tool's failure `message`: Effect's MCP server would send agents that
  text alone. The tools that change something return nothing on success, as
  Google does.

`src/mcp/server.ts` serves the tools over HTTP (stateless, MCP revision
2026-07-28) and over stdio (every revision). The HTTP server answers 401 to any
request its platform's `Authentication` (`src/services/authentication.ts`) does
not admit, before any MCP handling.

`src/google/credentials.ts` signs in to Google, for the `webmasters` scope, one
of two ways its settings choose (`GoogleSignIn`): as a service account, from its
JSON key in `GOOGLE_SERVICE_ACCOUNT_KEY`, or as you, from the refresh token in
`GOOGLE_REFRESH_TOKEN` and the OAuth client that issued it. Neither, both, or a
token without its client fail as a `ConfigError` saying what to fix. `GoogleLive`
is that sign-in with an HTTP client, what every way of serving provides.

`src/cli.ts` is the CLI: with no subcommand it serves MCP over stdio
(`src/stdio.ts`), and `setup [key.json | --oauth [client.json]]`
(`src/setup/setup.ts`) saves one sign-in, clears the other, and lists the
properties it reaches; `src/setup/oauth.ts` is its browser sign-in. It reads
and writes one settings file (`SettingsFile`, `src/settings.ts`), with the
process env winning over it. Two entry points pick that file: `src/bin.ts`, the
package's bin, the user's `~/.config/google-search-console-mcp/.env`
(`$XDG_CONFIG_HOME` respected); `scripts/cli.ts`, what `vp run stdio`,
`vp run google:setup` and `vp run inspector` run, the repository's `.env`,
which deploys read too. In serve mode stdout carries only MCP: failures go to
stderr as one message, exit code 1.

`vp pack` bundles `src/bin.ts` with every dependency into `dist/bin.mjs`, the
one file the package ships (`files: ["dist"]`): every package is a
devDependency, so an install downloads none, where `@distilled.cloud/gcp` alone
is 313 MB. The server's version is `package.json`'s.

Every change a user of the package would notice gets a changeset
(`vp run changeset`). `.github/workflows/release.yml` opens the release pull
request, and on its merge publishes with npm trusted publishing: no npm token;
only its `publish` job can get the OIDC token.

`src/infra/` deploys the HTTP server. `serve-mcp.ts` is what the Worker and the
Lambda run, given their `Authentication`: it builds the services with
`Layer.build`, in the scope Alchemy keeps open for the instance
(`Effect.provide` would close it, and the Google token cache with it, once the
effect returns), and gives the MCP URL a deploy prints. `signed-tokens.ts`
checks the tokens both platforms' sign-ins issue, against the issuer's
published keys or a local key set in their place. `settings.ts` reads
comma-separated settings.

- `cloudflare/`: `access/` is the Access application in front of the Worker
  and the `Authentication` that checks its tokens; `worker.ts` is the Worker;
  `stack.ts` is the stack's program, which `alchemy-cloudflare.run.ts` deploys
  and the tests deploy locally.
- `aws/`: `cognito/` is the user pool, its app clients and the `Authentication`
  that checks their tokens; `function.ts` is the Lambda serving the MCP server
  through its function URL; `stack.ts` is the stack's program, which
  `alchemy-aws.run.ts` deploys and the tests deploy to floci. What the stack
  creates reaches the Lambda in its environment (`CognitoEnv`), read with
  `readFromStack` (`stack-settings.ts`). Alchemy runs a runtime's init while it
  plans a deploy, and binds any setting init reads (the Google ones too) from
  the deploying shell's environment, as a secret.

Import with `./` within a folder and below it, and with `#/…` (`src/`) or
`#test/…` everywhere else.

# Tests

Name every test case `should …`. Tests call tools by the names agents use, and
check what an agent reads back.

- `test/tools/`: each tool against the MCP server in process, with Google
  faked at the fetch level (`test/support/fake-google.ts`): the request a call
  sends Google, its result, refusals of bad arguments, and Google's errors as
  tool failures. The in-process server admits every caller.
- `test/cloudflare/`: the Worker deployed locally in workerd through Alchemy's
  test harness, trusting a stand-in for Access (`test/support/local-issuer.ts`)
  through `CLOUDFLARE_ACCESS_LOCAL_KEYS`.
- `test/aws/`: the Lambda deployed to floci, Alchemy's local AWS emulator
  (Docker required; a machine's first run pulls its images), trusting a
  stand-in for the user pool through `AWS_COGNITO_LOCAL_KEYS`.
- `test/cli.test.ts`: `setup` on a temporary settings file, signing in to a
  fake Google. `test/settings.test.ts`: where the settings file is, and how it
  is read and written.
- `test/bin.test.ts`: packs the bin, serves MCP with it over stdio from another
  directory, and checks what the package would hold.

The deployment tests take their Google setting from the test alone
(`deploySettings`): Alchemy also reads the repository's `.env`, which may hold
a real sign-in.

No test calls Google. The deployment tests check that the tools are listed to
a signed-in caller and that anyone else gets 401.
