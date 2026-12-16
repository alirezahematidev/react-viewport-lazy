import { fileURLToPath } from "node:url";
import { defineConfig, type ViteUserConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The same tests run against React 18 by taking every package that touches React from
// the compat workspace package, where pnpm has resolved their peers to React 18.
const react18 = ["react", "react-dom", "@testing-library/react", "@tanstack/react-query", "swr"];

const unit = {
  environment: "jsdom",
  setupFiles: ["test/setup.ts"],
  include: ["test/*.test.{ts,tsx}"],
};

const config: ViteUserConfig = defineConfig({
  test: {
    projects: [
      { test: { ...unit, name: "react-19", env: { EXPECTED_REACT: "19" } } },
      {
        resolve: {
          alias: react18.map((name) => ({
            find: new RegExp(`^${name}(?=/|$)`),
            replacement: at(`compat/react-18/node_modules/${name}`),
          })),
        },
        test: { ...unit, name: "react-18", env: { EXPECTED_REACT: "18" } },
      },
      {
        test: {
          name: "browser",
          environment: "node",
          include: ["test/browser/*.test.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});

export default config;
