import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import { Config, Effect, Layer } from "effect";
import { Jwt } from "effect/jose";

import { localKeySet, makeSignedTokens } from "#/infra/signed-tokens";
import { Authentication, Unauthenticated } from "#/services/authentication";

/** The header Access puts its signed token in, on every request it lets through. */
export const accessTokenHeader = "cf-access-jwt-assertion";

/** The audience a local Worker's requests arrive with, where there is no Access application to name one. */
export const localAudience = "search-console-mcp-local";

/**
 * `Authentication` behind Cloudflare Access: a request is admitted when it
 * carries an unexpired token the team signed for the Access application that
 * let it through. Only Cloudflare's edge says which application that was
 * (`ctx.access`), so a request that reached the Worker some other way has none.
 *
 * The team is `CLOUDFLARE_ACCESS_TEAM_DOMAIN` (e.g. `acme.cloudflareaccess.com`),
 * which publishes the keys it signs with. `CLOUDFLARE_ACCESS_LOCAL_KEYS`
 * replaces them for a local Worker, with no Access in front of it.
 */
export const AuthenticationAccess = Layer.effect(
  Authentication,
  Effect.gen(function* () {
    const issuer = `https://${yield* Config.String("CLOUDFLARE_ACCESS_TEAM_DOMAIN")}`;
    const tokens = yield* makeSignedTokens({
      issuer,
      keysUrl: `${issuer}/cdn-cgi/access/certs`,
      localKeys: yield* localKeySet("CLOUDFLARE_ACCESS_LOCAL_KEYS"),
    }).pipe(Effect.orDie);

    return Authentication.of({
      authenticate: Effect.fnUntraced(function* (request) {
        // Access.Context asks for Alchemy's request context, which every request has.
        const access = yield* Cloudflare.Access.Context.pipe(
          Effect.provide(RuntimeContext.phantom),
        );
        if (access === undefined) {
          return yield* new Unauthenticated({
            message: "The request has no Access context (ctx.access)",
          });
        }
        const token = request.headers[accessTokenHeader];
        if (token === undefined) {
          return yield* new Unauthenticated({ message: `The request has no ${accessTokenHeader}` });
        }
        yield* tokens.verify(Jwt.RegisteredClaims, token, { audience: access.aud });
      }),
    });
  }),
);
