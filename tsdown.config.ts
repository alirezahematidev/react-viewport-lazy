import { defineConfig, type UserConfig } from "tsdown";

const config: UserConfig = defineConfig({
  entry: ["src/index.ts", "src/query.ts", "src/dom.ts"],
  format: "esm",
  platform: "neutral",
  target: "es2020",
  tsconfig: "tsconfig.build.json",
  dts: { oxc: {} },
  // Everything here uses hooks or browser APIs, so React Server Components need the boundary.
  outputOptions: {
    banner: (chunk) => (chunk.isEntry && chunk.fileName.endsWith(".js") ? '"use client";' : ""),
  },
  sourcemap: true,
  outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
});

export default config;
