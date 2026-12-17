import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { unusedServiceAccountKey } from "#test/support/fake-google";
import packageJson from "../package.json" with { type: "json" };

const repository = fileURLToPath(new URL("..", import.meta.url));
const bin = join(repository, "dist", "bin.mjs");

/** A home with no settings file, as on a machine that never ran `setup`. */
const home = mkdtempSync(join(tmpdir(), "search-console-mcp-home-"));
const env = { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: join(home, ".config") };

beforeAll(() => {
  execFileSync("vp", ["pack"], { cwd: repository, stdio: "ignore" });
}, 120_000);

afterAll(() => {
  rmSync(home, { recursive: true, force: true });
});

/** A JSON-RPC message on one line, by its id. */
const Message = Schema.fromJsonString(Schema.Struct({ id: Schema.optional(Schema.Number) }));

const ToolsListed = Schema.fromJsonString(
  Schema.Struct({
    result: Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) }),
  }),
);

const Packed = Schema.fromJsonString(
  Schema.Struct({ files: Schema.Array(Schema.Struct({ path: Schema.String })) }),
);

/** Writes `messages` to the bin's stdin, one per line, and reads its stdout lines up to the answer with id `last`. */
const converse = async (messages: ReadonlyArray<object>, last: number) => {
  const server = spawn("node", [bin], {
    cwd: tmpdir(),
    env: { ...env, GOOGLE_SERVICE_ACCOUNT_KEY: unusedServiceAccountKey },
    stdio: ["pipe", "pipe", "inherit"],
  });
  server.stdin.write(messages.map((message) => `${JSON.stringify(message)}\n`).join(""));
  const lines: Array<string> = [];
  for await (const line of createInterface({ input: server.stdout })) {
    lines.push(line);
    if (Schema.decodeUnknownSync(Message)(line).id === last) {
      break;
    }
  }
  server.kill();
  return lines;
};

describe("the packed bin", () => {
  it("should serve the tools over stdio from any directory, with the sign-in in its env alone", async () => {
    const lines = await converse(
      [
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "0" },
          },
        },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
      ],
      2,
    );

    expect(Schema.decodeUnknownSync(Message)(lines[0])).toEqual({ id: 1 });
    const listed = Schema.decodeUnknownSync(ToolsListed)(lines.at(-1));
    const names = listed.result.tools.map((tool) => tool.name);
    expect(names).toHaveLength(10);
    expect(names).toEqual(expect.arrayContaining(["site_list", "url_inspect"]));
  }, 30_000);

  it("should print the package's version", () => {
    expect(execFileSync("node", [bin, "--version"], { cwd: tmpdir(), env }).toString()).toContain(
      packageJson.version,
    );
  });

  it("should start with a shebang and be executable", () => {
    expect(readFileSync(bin, "utf8").split("\n")[0]).toBe("#!/usr/bin/env node");
    expect(statSync(bin).mode & 0o111).toBe(0o111);
  });

  it("should pack only the bin, the manifest and the docs", () => {
    // pnpm, as changesets publishes with it: npm refuses the pnpm in `devEngines`.
    const packed = Schema.decodeUnknownSync(Packed)(
      execFileSync("vp", ["pm", "pack", "--", "--dry-run", "--json"], {
        cwd: repository,
        stdio: ["ignore", "pipe", "ignore"],
      }).toString(),
    );
    const paths = packed.files.map((file) => file.path);

    expect(paths).toContain("dist/bin.mjs");
    for (const path of paths) {
      expect(["dist/bin.mjs", "package.json", "README.md", "LICENSE", "CHANGELOG.md"]).toContain(
        path,
      );
    }
    expect(paths.filter((path) => /\.env|client_secret/u.test(path))).toEqual([]);
  });
});
