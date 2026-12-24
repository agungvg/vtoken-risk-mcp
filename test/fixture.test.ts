import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessAll } from "../src/risk.js";
import { JsonStore } from "../src/store.js";
import type { VTokenSnapshot } from "../src/types.js";

// Recorded live from DeFiLlama yields + Bifrost RPC + Bifrost API on 2026-12-24 (fixtures/live-overview.json)
const snaps = JSON.parse(readFileSync(new URL("../fixtures/live-overview.json", import.meta.url), "utf8")) as VTokenSnapshot[];

test("fixture has all tracked vTokens with honest nulls", () => {
  assert.equal(snaps.length, 7);
  const vdot = snaps.find((s) => s.symbol === "vDOT")!;
  assert.ok(vdot.apy !== null && vdot.tvlUsd !== null);
  const vbnc = snaps.find((s) => s.symbol === "vBNC")!;
  assert.ok(vbnc.exchangeRate !== null && vbnc.exchangeRate > 1);
  const vglmr = snaps.find((s) => s.symbol === "vGLMR")!;
  assert.ok(vglmr.sources.includes("bifrost-api")); // covered via official Bifrost API
  assert.ok(vglmr.exchangeRate !== null && vglmr.exchangeRate > 1);
  assert.ok(vglmr.tvlUsd !== null && vglmr.tvlUsd > 0);
  assert.ok(vglmr.holders !== null && vglmr.holders > 0);
  assert.equal(vglmr.apy, null); // API reports 0% — gap, treated as missing, never as fact
  for (const s of snaps) assert.ok(s.sources.length > 0, `${s.symbol} has a live source`);
});

test("risk engine runs over the recorded fixture", () => {
  const ranked = assessAll(snaps);
  assert.equal(ranked.length, 7);
  for (const r of ranked) assert.ok(["green", "yellow", "red"].includes(r.flag));
  const vglmr = ranked.find((r) => r.symbol === "vGLMR")!;
  assert.notEqual(vglmr.flag, "red"); // real data now; tiny TVL flags yellow, not red no-data
  assert.ok(vglmr.reasons.some((r) => r.includes("very low TVL")));
  assert.ok(vglmr.reasons.some((r) => r.includes("API gap")));
});

test("store records snapshots and emits flag-change alerts", () => {
  const store = new JsonStore(`/tmp/vtoken-store-test-${Date.now()}.json`);
  const first = store.record(snaps, assessAll(snaps));
  assert.equal(first.length, 0);
  const crashed = snaps.map((s) => s.symbol === "vDOT" ? { ...s, tvlChange7dPct: -50, apyChange7d: -5, fetchedAt: "2026-12-25T00:00:00Z" } : s);
  const alerts = store.record(crashed, assessAll(crashed));
  assert.ok(alerts.some((a) => a.symbol === "vDOT"));
  assert.ok(store.alertsSince("2026-12-25T00:00:00Z").length >= 1);
  assert.equal(store.history("vDOT").length, 2);
});
