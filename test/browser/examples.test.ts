/**
 * Runs the built library in Chrome, inside the example apps. This covers what a
 * mocked IntersectionObserver cannot: real margins, chunks, requests and hydration.
 *
 * `pnpm test:browser` builds the library and both examples first.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ECOMMERCE = "http://localhost:4179";
const NEXT = "http://localhost:4178";

let browser: Browser;
let page: Page;
let problems: string[];
let requests: string[];
const servers: ChildProcess[] = [];

async function serve(example: string, command: string[], url: string) {
  const cwd = fileURLToPath(new URL(`../../examples/${example}`, import.meta.url));
  const [bin = "", ...args] = command;
  servers.push(spawn(`${cwd}/node_modules/.bin/${bin}`, args, { cwd, stdio: "ignore" }));
  for (let i = 0; i < 150; i++) {
    if (
      await fetch(url).then(
        (response) => response.ok,
        () => false,
      )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${example} did not start`);
}

beforeAll(async () => {
  await Promise.all([
    serve("ecommerce", ["vite", "preview", "--port", "4179", "--strictPort"], ECOMMERCE),
    serve("nextjs", ["next", "start", "-p", "4178"], NEXT),
  ]);
  browser = await chromium.launch({ channel: "chrome" });
});

afterAll(async () => {
  await browser?.close();
  servers.forEach((server) => server.kill());
});

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  problems = [];
  requests = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
});

afterEach(async () => {
  expect(problems).toEqual([]);
  await page.close();
});

const api = () => requests.filter((path) => path.startsWith("/api/"));
const top = (title: string) =>
  page.evaluate(
    (name) =>
      [...document.querySelectorAll("h2")]
        .find((h) => h.textContent === name)!
        .closest(".section")!
        .getBoundingClientRect().top + scrollY,
    title,
  );
const scroll = (y: number) => page.evaluate((to) => window.scrollTo(0, to), y);

describe("e-commerce example", () => {
  it("loads each section's code and data only as it comes near", async () => {
    await page.goto(ECOMMERCE, { waitUntil: "networkidle" });
    // Only recommendations are within 400px of the fold.
    expect(api()).toEqual(["/api/recommendations"]);
    expect(requests.some((path) => path.includes("Reviews"))).toBe(false);

    await scroll((await top("Related products")) - 800 - 450);
    await page.waitForTimeout(300);
    expect(api()).not.toContain("/api/related");
    await scroll((await top("Related products")) - 800 - 350);
    await page.getByText("Road Racer").waitFor();
    expect(api()).not.toContain("/api/reviews");

    await scroll((await top("Reviews")) - 400);
    await page.getByText("Light and grippy.").waitFor();

    // Every endpoint is requested exactly once.
    expect(new Set(api()).size).toBe(5);
    expect(api()).toHaveLength(5);
  });

  it("loads the banner's code before its data", async () => {
    await page.goto(ECOMMERCE, { waitUntil: "networkidle" });
    await scroll((await top("Offers")) - 800 - 100);
    await page.waitForTimeout(300);
    expect(requests.some((path) => path.includes("MarketingBanner"))).toBe(true);
    expect(api()).not.toContain("/api/banners");
    await scroll((await top("Offers")) - 300);
    await page.getByText("Free returns").waitFor();
  });

  it("loads the size guide only when asked", async () => {
    await page.goto(ECOMMERCE);
    const button = page.getByRole("button", { name: "Show size guide" });
    await button.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(requests.some((path) => path.includes("SizeGuide"))).toBe(false);
    await button.click();
    await page.getByText("Measure your foot").waitFor();
  });
});

describe("Next.js example", () => {
  it.each([
    ["App Router", "/"],
    ["Page Router", "/legacy"],
  ])("%s: renders the fallback on the server, hydrates cleanly, then loads", async (_, path) => {
    const html = await (await fetch(NEXT + path)).text();
    expect(html).toContain("Loading reviews");
    await page.goto(NEXT + path, { waitUntil: "networkidle" });
    expect(api()).toEqual([]);
    await scroll(1200);
    await page.getByText("Light and grippy.").waitFor();
    expect(api()).toEqual(["/api/reviews"]);
  });
});
