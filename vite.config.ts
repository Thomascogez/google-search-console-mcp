import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "vite-plus";

export default defineConfig({
  // The bin, with every dependency bundled: it uses one service of
  // `@distilled.cloud/gcp`, which is 313 MB installed.
  pack: {
    entry: ["src/bin.ts"],
    platform: "node",
    target: "node22",
    deps: { onlyBundle: false },
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    semi: true,
    arrowParens: "always",
    singleQuote: false,
    sortImports: {
      groups: [
        "builtin",
        "external",
        ["internal", "subpath", "parent", "sibling", "index"],
        "style",
        "unknown",
      ],
      newlinesBetween: true,
    },
    ignorePatterns: cloudflare.ignorePatterns,
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: cloudflare.ignorePatterns,
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    categories: {
      correctness: "error",
      suspicious: "warn",
      perf: "error",
      pedantic: "warn",
    },
    rules: {
      "typescript/consistent-type-imports": "error",
      "typescript/no-import-type-side-effects": "error",
      "eslint/curly": ["error", "all"],
      "eslint/yoda": "error",
      // Effect tags its errors and unions with `_tag`.
      "eslint/no-underscore-dangle": ["warn", { allow: ["_tag"] }],
      "eslint/no-shadow": ["error", { builtinGlobals: true }],
      "unicorn/numeric-separators-style": "warn",
      "typescript/prefer-readonly-parameter-types": "off",
      "eslint/max-classes-per-file": "off",
      "eslint/no-redeclare": "off",
      "eslint/max-lines": "off",
      "eslint/max-lines-per-function": "off",
      "unicorn/no-array-fill-with-reference-type": "off",
      "typescript/consistent-return": "off",
      "import/no-namespace": "off",

      "vite-plus/prefer-vite-plus-imports": "error",
      "vitest/consistent-test-filename": "error",
      // Effect tests assert inside the `Effect.gen` they hand to `test`.
      "vitest/no-standalone-expect": ["error", { additionalTestBlockFunctions: ["Effect.gen"] }],
      "oxc/no-accumulating-spread": "error",
    },
    options: { typeAware: true, typeCheck: true },
  },
});
