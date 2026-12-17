import { describe, expect, it } from "@effect/vitest";
import { Cause } from "effect";

import { stopReason } from "#/cli";
import { SetupFailed } from "#/setup/setup";

describe("stopReason", () => {
  it("should print a defect, which would otherwise stop the server without a word", () => {
    expect(stopReason(Cause.die(new Error("boom")))).toContain("boom");
  });

  it("should print a failure as its message alone", () => {
    expect(stopReason(Cause.fail(new SetupFailed({ message: "No OAuth client" })))).toBe(
      "No OAuth client",
    );
  });

  it("should print nothing for an interruption", () => {
    expect(stopReason(Cause.interrupt())).toBeUndefined();
  });
});
