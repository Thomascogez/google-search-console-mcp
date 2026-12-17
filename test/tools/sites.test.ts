import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { json, sentTo, testAccessToken, unexpected, withServer } from "#test/support/fake-google";
import { callTool, textOf } from "#test/support/mcp";

const sites = "https://searchconsole.googleapis.com/webmasters/v3/sites";

describe("site_list", () => {
  it.effect("should list the properties Google gives, with the account's permission on each", () =>
    Effect.gen(function* () {
      const entries = [
        { siteUrl: "sc-domain:example.com", permissionLevel: "SITE_OWNER" },
        { siteUrl: "https://blog.example.com/", permissionLevel: "SITE_FULL_USER" },
      ];
      const { result, sent } = yield* withServer(
        () => json({ siteEntry: entries }),
        (client) => callTool(client, "site_list", {}),
      );

      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ method: "GET", authorization: `Bearer ${testAccessToken}` });
      expect(sentTo(sent[0])).toBe(sites);
      expect(result.structuredContent).toEqual(entries);
    }),
  );

  it.effect("should list none when Google leaves the list out", () =>
    Effect.gen(function* () {
      const { result } = yield* withServer(
        () => json({}),
        (client) => callTool(client, "site_list", {}),
      );

      expect(result.structuredContent).toEqual([]);
    }),
  );
});

describe("site_get", () => {
  it.effect("should get one property by its URL", () =>
    Effect.gen(function* () {
      const site = { siteUrl: "sc-domain:example.com", permissionLevel: "SITE_OWNER" };
      const { result, sent } = yield* withServer(
        () => json(site),
        (client) => callTool(client, "site_get", { siteUrl: "sc-domain:example.com" }),
      );

      expect(sent[0]?.method).toBe("GET");
      expect(sentTo(sent[0])).toBe(`${sites}/sc-domain%3Aexample.com`);
      expect(result.structuredContent).toEqual(site);
    }),
  );
});

describe("site_add", () => {
  it.effect("should add the property with a PUT", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => json({}),
        (client) => callTool(client, "site_add", { siteUrl: "https://www.example.com/" }),
      );

      expect(result.isError).toBe(false);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("PUT");
      expect(sentTo(sent[0])).toBe(`${sites}/https%3A%2F%2Fwww.example.com%2F`);
    }),
  );
});

describe("site_delete", () => {
  it.effect("should remove the property with a DELETE", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(
        () => new Response(null, { status: 204 }),
        (client) => callTool(client, "site_delete", { siteUrl: "sc-domain:example.com" }),
      );

      expect(result.isError).toBe(false);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.method).toBe("DELETE");
      expect(sentTo(sent[0])).toBe(`${sites}/sc-domain%3Aexample.com`);
    }),
  );

  it.effect("should refuse an empty property without calling Google", () =>
    Effect.gen(function* () {
      const { result, sent } = yield* withServer(unexpected, (client) =>
        callTool(client, "site_delete", { siteUrl: "" }),
      );

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('["siteUrl"]');
      expect(sent).toHaveLength(0);
    }),
  );
});
