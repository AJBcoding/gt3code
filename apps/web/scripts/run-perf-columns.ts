#!/usr/bin/env bun
/**
 * Headless driver for the /perf-columns harness (rev-5sz.1).
 *
 * Loads the dev server's perf-columns route, clicks the run button,
 * waits for the scroll test to complete, and prints the captured
 * frame-time stats as JSON.
 *
 * Prereq: bun run dev (running on port 5733).
 * Usage: bun apps/web/scripts/run-perf-columns.ts [--headed]
 */
import { chromium } from "playwright";

const TARGET_URL = process.env.PERF_URL ?? "http://localhost:5733/perf-columns";
const HEADED = process.argv.includes("--headed");
const SCROLL_TIMEOUT_MS = 30_000;

async function main() {
  const browser = await chromium.launch({ headless: !HEADED });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error("[page]", msg.text());
    });
    page.on("pageerror", (err) => console.error("[pageerror]", err.message));

    console.error(`navigating to ${TARGET_URL}`);
    await page.goto(TARGET_URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="perf-run"]', { timeout: 10_000 });

    // give the lists a moment to do initial layout
    await page.waitForTimeout(1_000);

    console.error("clicking run");
    await page.click('[data-testid="perf-run"]');

    console.error("waiting for results");
    await page.waitForSelector('[data-testid="perf-results"]', { timeout: SCROLL_TIMEOUT_MS });

    const results = await page.evaluate(
      () => (window as unknown as { __perfResults?: unknown }).__perfResults,
    );

    console.log(JSON.stringify({ url: TARGET_URL, results }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
