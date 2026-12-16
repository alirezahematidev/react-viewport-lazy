// Usage: pnpm build && pnpm bench [--sections 1000] [--rounds 15]
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const { values: args } = parseArgs({
  options: {
    sections: { type: "string", default: "1000" },
    rounds: { type: "string", default: "15" },
  },
});
const SECTIONS = Number(args.sections);
const ROUNDS = Number(args.rounds);
const VARIANTS = ["native", "individual", "library"];

const here = fileURLToPath(new URL(".", import.meta.url));
const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = mkdtempSync(join(tmpdir(), "rvl-bench-"));
const options = {
  root: here,
  configFile: false,
  logLevel: "warn",
  resolve: { alias: { "react-viewport-lazy": join(root, "dist/index.js") } },
  build: { outDir, emptyOutDir: true },
  preview: { port: 4177, strictPort: true },
};
await build(options);
const server = await preview(options);
const browser = await chromium.launch({ channel: "chrome" });

async function measure(variant) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const timings = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const read = (name) => metrics.find((m) => m.name === name).value * 1000;
    return { script: read("ScriptDuration"), task: read("TaskDuration") };
  };
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize / 1024;
  };
  await page.goto("http://localhost:4177");
  // Warm up React and the hook, so that a round does not measure compilation.
  await page.evaluate((v) => (window.bench.mount(v, 50), window.bench.unmount()), variant);
  await page.waitForTimeout(50);

  const before = await page.evaluate(() => ({ o: bench.observers, r: bench.renders }));
  const heapBefore = await heap();
  const mount = await page.evaluate(([v, n]) => window.bench.mount(v, n), [variant, SECTIONS]);
  await page.waitForTimeout(100);
  const memory = (await heap()) - heapBefore;
  const observers = (await page.evaluate(() => bench.observers)) - before.o;

  // One section at a time: from scrolling to its content being committed.
  const latencies = await page.evaluate(async () => {
    const results = [];
    for (let index = 20; index < 40; index++) {
      const start = performance.now();
      window.scrollTo(0, index * 100 - 800 - 200 + 5);
      while (!bench.activatedAt.has(index)) await new Promise((r) => setTimeout(r));
      results.push(bench.activatedAt.get(index) - start);
    }
    return results;
  });

  const start = await timings();
  await page.evaluate(async () => {
    for (let y = scrollY; y < document.body.scrollHeight; y += 800) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => setTimeout(r, 100));
  });
  const end = await timings();

  const after = await page.evaluate(() => ({ r: bench.renders, active: bench.activatedAt.size }));
  if (after.active < SECTIONS) throw new Error(`${variant}: only ${after.active} activated`);
  await page.close();
  return {
    observers,
    mount,
    memory,
    latency: median(latencies),
    script: end.script - start.script,
    task: end.task - start.task,
    renders: (after.r - before.r) / SECTIONS,
  };
}

const sorted = (values) => values.toSorted((a, b) => a - b);
const quantile = (values, q) => sorted(values)[Math.round((values.length - 1) * q)];
const median = (values) => quantile(values, 0.5);

const samples = Object.fromEntries(VARIANTS.map((variant) => [variant, []]));
for (let round = 0; round < ROUNDS; round++) {
  // Rotate the order, so that no variant always benefits from running last.
  for (let i = 0; i < VARIANTS.length; i++) {
    const variant = VARIANTS[(i + round) % VARIANTS.length];
    samples[variant].push(await measure(variant));
  }
  process.stdout.write(`round ${round + 1}/${ROUNDS}\r`);
}
const chrome = browser.version();
await browser.close();
await server.close();
rmSync(outDir, { recursive: true });

const row = (label, key, digits) =>
  `| ${label} | ${VARIANTS.map((variant) => {
    const values = samples[variant].map((sample) => sample[key]);
    const text = median(values).toFixed(digits);
    if (digits === 0) return text;
    return `${text} (${quantile(values, 0.25).toFixed(digits)}–${quantile(values, 0.75).toFixed(digits)})`;
  }).join(" | ")} |`;

const sizes = JSON.parse(
  execFileSync(join(root, "node_modules/.bin/size-limit"), ["--json"], { cwd: root }),
);

const report = `# Benchmark results

${SECTIONS} sections, ${ROUNDS} rounds, production React. Median, with the middle half of the rounds in
parentheses. Chrome ${chrome}, ${cpus()[0].model}, ${new Date().toISOString().slice(0, 10)}. Reproduce with \`pnpm build && pnpm bench\`.

| | Hand-written shared observer | One observer per component | react-viewport-lazy |
| --- | --- | --- | --- |
${row("Observers created", "observers", 0)}
${row("Mount, ms", "mount", 1)}
${row("JS heap after mount, KB", "memory", 1)}
${row("JavaScript while scrolling through all, ms", "script", 1)}
${row("All main-thread work while scrolling, ms", "task", 1)}
${row("Activation latency, ms", "latency", 1)}
${row("Renders per section", "renders", 0)}

The hand-written version is the floor: it shares one observer with a fixed config, and supports no
options, no repeat activation and no SSR state. Latency includes waiting for the next frame, which
is when browsers report intersections, so it is the same for every approach. JS heap excludes the memory
browsers hold for observers outside the JavaScript heap.

## Bundle size

Minified and brotlied, without React.

| Import | Size |
| --- | --- |
${sizes.map(({ name, size }) => `| ${name} | ${(size / 1000).toFixed(2)} kB |`).join("\n")}
`;
writeFileSync(join(here, "RESULTS.md"), report);
console.log(report);
