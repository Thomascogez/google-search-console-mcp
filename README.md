# google-search-console-mcp

An MCP server for Google Search Console, built on
[distilled](https://github.com/alchemy-run/distilled)'s Effect-native Google
Cloud SDK. Your MCP client runs it with `npx`, over stdio. From a clone, you can
also deploy it as a remote MCP server to Cloudflare or AWS, for one owner.

## Tools

| Tool                     | Does                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `site_list`              | Lists the Search Console properties the server's Google account can open                                                                |
| `site_get`               | Gets one property and the server's permission on it                                                                                     |
| `site_add`               | Adds a property                                                                                                                         |
| `site_delete`            | Removes a property                                                                                                                      |
| `sitemap_list`           | Lists a property's sitemaps, or those of a sitemap index, with their errors, warnings and URL counts                                    |
| `sitemap_get`            | Gets one sitemap                                                                                                                        |
| `sitemap_submit`         | Submits a sitemap                                                                                                                       |
| `sitemap_delete`         | Deletes a sitemap from the Sitemaps report                                                                                              |
| `search_analytics_query` | Queries search traffic: clicks, impressions, CTR and position, grouped by query, page, country, device, date, hour or search appearance |
| `url_inspect`            | Inspects a URL's status in Google's index                                                                                               |

Tools that only read are marked read-only for MCP clients, and the two that
delete are marked destructive. There is no tool for the Mobile-Friendly Test,
which Google retired in December 2023.

## Use it

It needs Node.js 22.19 or later. Add it to your MCP client:

```sh
claude mcp add search-console -- npx -y @thomas.ca/google-search-console-mcp
```

```json
{
  "mcpServers": {
    "search-console": {
      "command": "npx",
      "args": ["-y", "@thomas.ca/google-search-console-mcp"]
    }
  }
}
```

Then sign in to Google, once.

## Sign in to Google

The server calls Google as one Google account, and reaches the Search Console
properties that list that account as a user. In the
[Google Cloud console](https://console.cloud.google.com/), pick or create a
project and enable the **Google Search Console API**. Then sign in one of two
ways:

**As a service account**, an account of its own that you add to each property:

1. Create a service account in the project (IAM & Admin > Service accounts),
   and download a JSON key for it (Keys > Add key > Create new key > JSON).
2. Run `npx @thomas.ca/google-search-console-mcp setup path/to/key.json`. It saves the key
   as `GOOGLE_SERVICE_ACCOUNT_KEY` and prints the account's email.
3. In [Search Console](https://search.google.com/search-console), add that
   email as a user of each property the server should reach (Settings > Users
   and permissions): **Full** lets it submit and delete sitemaps,
   **Restricted** only read.

**As you**, with your own login, which reaches every property you can open:

1. Create an OAuth client of type **Desktop app** in
   [Personal mode](https://console.cloud.google.com/auth/overview/personal),
   and download its JSON. Only your account can sign in with it, and its
   refresh token does not expire after 7 days.
2. Run `npx @thomas.ca/google-search-console-mcp setup --oauth path/to/client.json` and
   sign in with the link it prints. It saves the client and your refresh token.

With a client of the External user type instead, Google expires refresh tokens
after 7 days while the app's publishing status is **Testing**: publish it, and
sign in again.

Setting up one sign-in clears the other: the server refuses to start with
both. Run `npx @thomas.ca/google-search-console-mcp setup` at any time to see which one is
set and the properties it reaches.

`setup` saves the sign-in in `~/.config/google-search-console-mcp/.env` (in
`$XDG_CONFIG_HOME` when you set it), readable by you alone, and the server reads
it wherever your MCP client starts it. Settings in your MCP client's `env` win
over that file.

## Deploy

Deploys run from a clone of this repository, after `vp install`. Save the
Google sign-in in its `.env` with `vp run google:setup`, which takes the same
arguments as `setup`: both deploys bind it, from `.env` or your shell, as
secrets.

**On Cloudflare**, set the `CLOUDFLARE_ACCESS_*` settings in `.env` and run
`vp run deploy:cloudflare`. The Worker sits behind a Cloudflare Access
application that admits who `CLOUDFLARE_ACCESS_ALLOW` names. The deploy
prints the MCP endpoint:

```sh
claude mcp add --transport http search-console https://<worker url>/mcp
```

Its first call opens Access's sign-in in the browser. A program that cannot
sign in uses an Access service token named in
`CLOUDFLARE_ACCESS_SERVICE_TOKENS`.

**On AWS**, name a Cognito client in `AWS_COGNITO_CLIENTS` and run
`vp run deploy:aws`, which prints the MCP endpoint as `url` and the
`tokenEndpoint`. Get a token with the client's id and secret, and give it to
your MCP client:

```sh
vp exec alchemy state read --config alchemy-aws.run.ts --reveal SearchConsoleMcp/<stage>/ServiceClients/<name>
curl -s <tokenEndpoint> -u "<client id>:<client secret>" -d "grant_type=client_credentials&scope=search-console-mcp/mcp"
claude mcp add --transport http search-console <url> --header "Authorization: Bearer <token>"
```

## Develop

```sh
vp install
vp check          # format, lint, type check
vp test           # needs Docker for the AWS tests
vp pack           # the bin npm installs, in dist/
vp run inspector  # the MCP Inspector in your browser, on the stdio server
vp run google:setup [key.json | --oauth [client.json]]
```

The repository's scripts run the same CLI as the package, on the repository's
`.env` instead of your settings file. To have an MCP client run your clone,
give it `vpx /absolute/path/to/google-search-console-mcp/scripts/cli.ts`, not
`vp run stdio`: `vp run` prints to stdout, which carries the protocol.

The tests run the server in process with Google faked, the Worker in workerd,
the Lambda on floci, and the packed bin over stdio. None calls Google.

## Release

Every change a user of the package would notice comes with a changeset: run
`vp run changeset`, pick the bump, describe the change, and commit the file it
writes with the change. The [changeset bot](https://github.com/apps/changeset-bot)
comments on pull requests that have none.

On every push to `main`, the Release workflow opens or updates a pull request,
"Release google-search-console-mcp", that bumps the version and writes the
changelog. Merging it checks, tests and packs the bin, publishes it to npm with
[trusted publishing](https://docs.npmjs.com/trusted-publishers) (no npm token,
with provenance), tags it and creates its GitHub release.

Once, before the first release:

1. In the repository's settings, Actions > General, allow GitHub Actions to
   create and approve pull requests.
2. Install the [changeset bot](https://github.com/apps/changeset-bot) on the
   repository.
3. npm trusts a workflow only for a package that exists, so publish `0.0.0`
   from your machine, on `main` with everything committed:

   ```sh
   vp install && vp pack
   vp pm login
   vp pm publish
   ```

4. Trust the Release workflow to publish it, from any folder outside the
   repository (npm refuses the repository, which names pnpm in `devEngines`),
   or in the package's settings on npmjs.com:

   ```sh
   npm trust github @thomas.ca/google-search-console-mcp --repo Thomascogez/google-search-console-mcp --file release.yml --allow-publish
   ```

5. In the package's settings on npmjs.com, require two-factor authentication
   and disallow tokens: the Release workflow still publishes, and no token can.

Then merge the release pull request: `0.1.0` is the first release the workflow
publishes.

## License

[Apache-2.0](LICENSE)
