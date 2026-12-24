import type { RiskAssessment, RiskFlag, VTokenSnapshot } from "./types.js";

/**
 * Transparent rule-based risk score (0 safest .. 100 riskiest).
 * Every point added carries a human-readable reason. Missing data is
 * itself a (small) risk signal and is reported, never silently ignored.
 */
export function assessRisk(s: VTokenSnapshot): RiskAssessment {
  let score = 0;
  const reasons: string[] = [];
  const add = (pts: number, why: string) => { score += pts; reasons.push(why); };

  if (s.sources.length === 0) add(60, "no live data source returned this vToken");
  if (s.apy === null) add(10, s.sources.includes("bifrost-api")
    ? "APY unavailable (Bifrost API reports 0% for this vToken — API gap, treated as missing)"
    : "APY unavailable from data sources");
  else if (s.apy < 0) add(50, `negative APY (${s.apy.toFixed(2)}%)`);
  else if (s.apy > 25) add(20, `unusually high APY (${s.apy.toFixed(2)}%) — verify sustainability`);

  if (s.apyChange7d !== null && s.apyChange7d < -2)
    add(15, `APY fell ${Math.abs(s.apyChange7d).toFixed(2)}pp in 7d`);
  if (s.apyChange30d !== null && s.apyChange30d < -4)
    add(15, `APY fell ${Math.abs(s.apyChange30d).toFixed(2)}pp in 30d`);

  if (s.tvlUsd === null) add(10, "TVL unavailable from data sources");
  else if (s.tvlUsd < 100_000) add(25, `very low TVL ($${Math.round(s.tvlUsd).toLocaleString()}) — thin exit liquidity`);
  else if (s.tvlUsd < 500_000) add(10, `low TVL ($${Math.round(s.tvlUsd).toLocaleString()})`);

  if (s.tvlChange7dPct !== null && s.tvlChange7dPct < -15)
    add(20, `TVL dropped ${Math.abs(s.tvlChange7dPct).toFixed(1)}% in 7d`);
  if (s.tvlChange30dPct !== null && s.tvlChange30dPct < -30)
    add(20, `TVL dropped ${Math.abs(s.tvlChange30dPct).toFixed(1)}% in 30d`);

  if (s.exchangeRate === null) add(5, "exchange rate unavailable from on-chain pallet and Bifrost API");
  else if (s.exchangeRate < 1) add(40, `exchange rate below 1 (${s.exchangeRate.toFixed(4)} ${s.underlying}/${s.symbol}) — depeg/slashing signal`);

  if (s.unlockingTotal !== null && s.poolUnderlying !== null) {
    const pool = BigInt(s.poolUnderlying);
    const unl = BigInt(s.unlockingTotal);
    if (pool > 0n && unl * 100n / pool > 20n)
      add(15, `redeem queue is ${Number(unl * 100n / pool)}% of pool — heavy exit pressure`);
  }

  score = Math.min(100, score);
  const flag: RiskFlag = score >= 50 ? "red" : score >= 25 ? "yellow" : "green";
  if (reasons.length === 0) reasons.push("no risk signals triggered");
  return { symbol: s.symbol, flag, score, reasons, snapshot: s };
}

export function assessAll(snaps: VTokenSnapshot[]): RiskAssessment[] {
  return snaps.map(assessRisk).sort((a, b) => a.score - b.score);
}
