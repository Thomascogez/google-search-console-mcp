import { Config, Effect, Layer, Schema } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { FetchHttpClient } from "effect/http";
import { Jwks, Jwt } from "effect/jose";

import { Unauthenticated } from "#/services/authentication";

/** The key set setting `key` names, `{"keys":[<RSA public JWK>]}`, or `null` when it is unset. */
export const localKeySet = (key: string) =>
  Config.schema(Schema.fromJsonString(Jwks.KeySet), key).pipe(Config.withDefault(null));

const KeyServices = Layer.mergeAll(
  Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
  // An issuer's keys come from its own URL: a redirect elsewhere is refused unfollowed.
  FetchHttpClient.layer.pipe(
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" })),
  ),
);

/**
 * Checks the tokens `issuer` signs with the keys it publishes at `keysUrl`.
 * `localKeys` replaces those keys, where no issuer stands in front of the
 * server: whoever holds its private keys signs the tokens.
 */
export const makeSignedTokens = (options: {
  readonly issuer: string;
  readonly keysUrl: string;
  readonly localKeys: Jwks.KeySet | null;
}) =>
  Effect.gen(function* () {
    const jwks =
      options.localKeys === null
        ? yield* Jwks.makeRemote({ url: options.keysUrl })
        : yield* Jwks.makeLocal(options.localKeys);
    const signature = yield* Signature.Signature;
    return {
      /** Admits `token` when it is unexpired, signed by the issuer, and its claims decode as `claims`. */
      verify: <S extends Schema.Constraint>(
        claims: S,
        token: string,
        { audience }: { readonly audience?: string } = {},
      ) =>
        Jwt.verifyWithKeySet(claims, token, {
          issuer: options.issuer,
          audience,
          algorithms: ["RS256"],
          requiredClaims: ["exp"],
        }).pipe(
          Effect.provideService(Jwks.Jwks, jwks),
          Effect.provideService(Signature.Signature, signature),
          Effect.mapError((cause) => new Unauthenticated({ message: cause.message, cause })),
        ),
    };
  }).pipe(Effect.provide(KeyServices));
