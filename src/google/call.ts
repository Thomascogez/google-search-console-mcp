import { Effect, Predicate, Schema } from "effect";

/**
 * A call to Google failed: what an agent needs to choose its next step. Its
 * text is `reason`, never `message`: Effect's MCP server would send agents a
 * failure's `message` alone, without `kind` and `code`.
 */
export class GoogleCallFailed extends Schema.TaggedError<GoogleCallFailed>()("GoogleCallFailed", {
  kind: Schema.String.annotate({
    description:
      "What failed, as distilled names it: NotFound, Forbidden, BadRequest, TooManyRequests and the like, or a credentials error when the server could not sign in to Google.",
  }),
  code: Schema.optionalKey(Schema.String).annotate({
    description: "Google's status for the failure, such as PERMISSION_DENIED or INVALID_ARGUMENT.",
  }),
  reason: Schema.String.annotate({ description: "Google's explanation." }),
}) {}

const text = (value: unknown) => (Predicate.isString(value) && value !== "" ? value : undefined);

/** The status in Google's error body: `{ "error": { "code": 403, "status": "PERMISSION_DENIED" } }`. */
const bodyStatus = (body: unknown) => {
  const error = Predicate.hasProperty(body, "error") ? body.error : undefined;
  return Predicate.hasProperty(error, "status") ? text(error.status) : undefined;
};

/**
 * Every distilled error is tagged; most carry Google's `message`, and those
 * built from a response its `code` or `body`.
 */
const toGoogleCallFailed = (error: { readonly _tag: string }): GoogleCallFailed => {
  const code =
    (Predicate.hasProperty(error, "code") ? text(error.code) : undefined) ??
    (Predicate.hasProperty(error, "body") ? bodyStatus(error.body) : undefined);
  const kind = error._tag;
  const reason =
    (Predicate.hasProperty(error, "message") ? text(error.message) : undefined) ?? kind;
  return new GoogleCallFailed(code === undefined ? { kind, reason } : { kind, reason, code });
};

/**
 * A distilled operation, bound to the Google credentials and HTTP client in
 * context, that fails as `GoogleCallFailed`.
 */
export const googleCall = <Input, Output, Failure extends { readonly _tag: string }, Requirements>(
  operation: Effect.Effect<(input: Input) => Effect.Effect<Output, Failure>, never, Requirements>,
) =>
  Effect.gen(function* () {
    // Yielded, never mapped: Effect.map refuses distilled's operations as effects.
    const call = yield* operation;
    return (input: Input) => call(input).pipe(Effect.mapError(toGoogleCallFailed));
  });
