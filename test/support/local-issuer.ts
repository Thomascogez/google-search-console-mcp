import { Effect, Layer, Redacted, Schema } from "effect";
import { SecureRandom, Signature } from "effect/crypto";
import { Jwk, Jwt } from "effect/jose";

const WebCrypto = Signature.layerWebCrypto.pipe(Layer.provide(SecureRandom.layerWebCrypto));

const Claims = Schema.Struct({
  iss: Schema.String,
  sub: Schema.String,
  iat: Schema.Number,
  exp: Schema.Number,
  aud: Schema.optionalKey(Schema.String),
  client_id: Schema.optionalKey(Schema.String),
  token_use: Schema.optionalKey(Schema.String),
  scope: Schema.optionalKey(Schema.String),
});

const signer = (keyPair: Jwk.KeyPair) => (claims: Omit<typeof Claims.Type, "iat" | "exp">) =>
  Effect.gen(function* () {
    const key = yield* Jwk.importPrivate(keyPair.privateKey, "RS256");
    const now = Math.floor(Date.now() / 1000);
    const token = yield* Jwt.sign(Claims, { ...claims, iat: now, exp: now + 3600 }, key);
    return Redacted.value(token);
  }).pipe(Effect.provide(WebCrypto), Effect.orDie);

/**
 * Stands in for the issuer of the tokens a local deployment admits, from a
 * fresh key pair: `keySet` is its public key set, for the deployment to trust
 * in the issuer's place. `sign` signs claims with it, valid for an hour;
 * `forge` signs them the same way with a key of the same id it does not trust.
 */
export const makeLocalIssuer = Effect.gen(function* () {
  const trusted = yield* Jwk.generateKeyPair({ algorithm: "RS256", kid: "local" });
  const untrusted = yield* Jwk.generateKeyPair({ algorithm: "RS256", kid: "local" });
  return {
    keySet: JSON.stringify({ keys: [trusted.publicKey] }),
    sign: signer(trusted),
    forge: signer(untrusted),
  };
}).pipe(Effect.provide(WebCrypto));
