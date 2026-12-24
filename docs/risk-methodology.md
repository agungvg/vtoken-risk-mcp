# Risk-flag methodology

Transparent rules, no black box: every point in the 0–100 score
(0 = safest) carries a human-readable reason, returned with the
assessment. Flags: **green** < 25, **yellow** 25–49, **red** ≥ 50.
Implemented in `src/risk.ts`; this page mirrors it exactly.

## Score inputs

| Signal | Points | Reason shown |
|---|---|---|
| No live source returned the vToken | +60 | "no live data source returned this vToken" |
| APY unavailable | +10 | names the gap (e.g. Bifrost API reports 0% — API gap) |
| APY negative | +50 | "negative APY (x%)" |
| APY > 25% | +20 | "unusually high APY — verify sustainability" |
| APY fell > 2pp in 7d | +15 | "APY fell x pp in 7d" |
| APY fell > 4pp in 30d | +15 | "APY fell x pp in 30d" |
| TVL unavailable | +10 | "TVL unavailable from data sources" |
| TVL < $100k | +25 | "very low TVL — thin exit liquidity" |
| TVL < $500k | +10 | "low TVL" |
| TVL dropped > 15% in 7d | +20 | "TVL dropped x% in 7d" |
| TVL dropped > 30% in 30d | +20 | "TVL dropped x% in 30d" |
| Exchange rate unavailable | +5 | "exchange rate unavailable…" |
| Exchange rate < 1 | +40 | "exchange rate below 1 — depeg/slashing signal" |
| Redeem queue > 20% of pool | +15 | "redeem queue is x% of pool — heavy exit pressure" |

Score is capped at 100. No signals → score 0, reason
"no risk signals triggered".

## Null-data policy

Missing data is itself a (small) risk signal and is always reported,
never silently ignored or filled with invented numbers:

- Fields no source provides stay `null` in the snapshot and are named
  in the reasons.
- Known gap: the Bifrost API reports APY `0.00` for vGLMR/vMOVR and
  DeFiLlama does not list them, so their APY is `null` with the
  reason "APY unavailable (Bifrost API reports 0% for this vToken —
  API gap, treated as missing)" — never displayed as a real 0%.
- Exchange rates for vDOT/vASTR/vETH/vGLMR come from the Bifrost API
  (tvm ÷ totalIssuance) because those tokens are not in the Bifrost
  chain `vtokenMinting` pallet; vBNC/vMOVR/vKSM rates are read
  on-chain. The `sources[]` array on every snapshot says which.

## Data sources & freshness

| Source | Provides | Coverage |
|---|---|---|
| Bifrost chain RPC (`vtokenMinting` pallet) | On-chain exchange rate, pool, issuance, redeem queue | vBNC, vMOVR, vKSM |
| Bifrost API (`api.bifrost.app/api/site`, the endpoint the official `@bifrostio/slpx-cli` calls) | Rate, TVL, staked, supply, holders | all 7 |
| DeFiLlama Yields | APY + history, TVL + history | vDOT, vETH, vKSM, vBNC, vASTR |

Merge precedence: DeFiLlama for APY/TVL (it has history), on-chain
pallet for exchange rate, Bifrost API fills gaps. Upstream responses
are cached (default 5 min, stale-while-revalidate); every snapshot
carries `fetchedAt`, and `/health` + the status page expose cache
age, so staleness is always visible.

## Limits

These are triage heuristics for agents and holders, not financial
advice and not a solvency audit. Thresholds are deliberately simple
and public so anyone can disagree with them in the open.
