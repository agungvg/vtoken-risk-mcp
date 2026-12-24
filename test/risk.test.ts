import { test } from "node:test";
import assert from "node:assert/strict";
import { assessRisk, assessAll } from "../src/risk.js";
import type { VTokenSnapshot } from "../src/types.js";

const base: VTokenSnapshot = {
  symbol: "vDOT", underlying: "DOT", apy: 3.1, apyBase: 3.1, tvlUsd: 4_600_000,
  apyChange7d: -0.05, apyChange30d: -0.7, tvlChange7dPct: 4.1, tvlChange30dPct: -5,
  exchangeRate: 1.21, poolUnderlying: "1000", vtokenIssuance: "826", unlockingTotal: "0",
  holders: 8194, totalStaked: 8_374_445, totalSupply: 4_997_415,
  sources: ["defillama-yields", "bifrost-rpc:vtokenMinting"], fetchedAt: "2026-12-24T00:00:00Z",
};

test("healthy vToken is green with low score", () => {
  const r = assessRisk(base);
  assert.equal(r.flag, "green");
  assert.ok(r.score < 25);
});

test("exchange rate below 1 is a major risk signal", () => {
  const r = assessRisk({ ...base, exchangeRate: 0.97 });
  assert.ok(r.score >= 40);
  assert.ok(r.reasons.some((x) => x.includes("below 1")));
});

test("no data source is red", () => {
  const r = assessRisk({ ...base, sources: [], apy: null, tvlUsd: null, exchangeRate: null });
  assert.equal(r.flag, "red");
});

test("TVL crash + APY collapse stacks reasons", () => {
  const r = assessRisk({ ...base, tvlChange7dPct: -40, tvlChange30dPct: -60, apyChange7d: -3, apyChange30d: -6 });
  assert.equal(r.flag, "red");
  assert.ok(r.reasons.length >= 4);
});

test("heavy redeem queue is flagged", () => {
  const r = assessRisk({ ...base, poolUnderlying: "1000", unlockingTotal: "300" });
  assert.ok(r.reasons.some((x) => x.includes("redeem queue")));
});

test("assessAll ranks safest first", () => {
  const risky = { ...base, symbol: "vXXX", tvlUsd: 10_000, exchangeRate: 0.9 };
  const ranked = assessAll([risky, base]);
  assert.equal(ranked[0].symbol, "vDOT");
});
