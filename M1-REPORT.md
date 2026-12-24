# M1 Report — vToken Risk & Yield MCP

Built 2026-12-24 (WIB), local only. Nothing posted or pushed.

## Data sources (verified live from this VM before building)

1. **Bifrost chain RPC** `https://bifrost-rpc.liebi.com` — `system_chain`
   returned `"Bifrost"`; Polkadot.js (HttpProvider) connected, height
   16,939,661 at probe time. `vtokenMinting` pallet storage read live:
   - tokenPool: BNC 6034651474191726150, MOVR 17321319098566576976096,
     KSM 103280864037911733
   - vtokenIssuance: BNC 5328363764301440002, MOVR 10713402762104470983389,
     KSM 55882510650138484
   - unlockingTotal: 0 for all three
   - Derived exchange rates: vBNC 1.1326, vMOVR 1.6168, vKSM 1.8482
2. **DeFiLlama Yields** `https://yields.llama.fi/pools` — project
   `bifrost-liquid-staking`: VDOT (TVL $4,659,342, APY 3.06%), VETH
   ($567,564, 2.17%), VKSM ($212,431, 11.93%), VBNC ($193,764, 1.06%),
   VASTR ($128,677, 8.50%). Chart endpoint returns 1,356 daily history
   points for the vDOT pool (pricePerShare is null there).

3. **Bifrost API** `https://api.bifrost.app/api/site` (301 →
   `dapi.bifrost.io/api/site`) — the endpoint the official
   `@bifrostio/slpx-cli` calls, found by reading its installed source
   (`dist/lib/api.js`). Covers all 7 tracked vTokens: vGLMR rate
   1.2942 (tvm 611,984.60 GLMR ÷ issuance 472,854.73), TVL $1,109,
   holders 604 — matching `slpx-cli --token vGLMR info` exactly.
   APY reads `"0.00"` for vGLMR/vMOVR: API gap, stored as `null`.

No fallback fabrication: uncovered fields are `null` with the gap named
in risk reasons. All 7 vTokens now have at least one live source.

## What was built

- `src/sources.ts` — DeFiLlama + Bifrost RPC + Bifrost API fetchers, merged snapshots
  for vDOT, vASTR, vGLMR, vMOVR, vBNC, vKSM, vETH; 5-min cache in service.
- `src/risk.ts` — rule-based score 0–100, green/yellow/red, reasons.
- `src/store.ts` — JSON time-series store, flag-change alerts.
- `src/mcp.ts` — MCP stdio server, 4 tools (vtoken_overview, vtoken_risk,
  compare_vtokens, alerts_since), zod-typed.
- `src/rest.ts` — REST API (node http): /health, /v1/vtokens,
  /v1/vtokens/:symbol/risk, /v1/compare, /v1/alerts.
- `src/cli.ts` — overview / risk / compare / snapshot / alerts.
- README with setup + tool reference, MIT LICENSE.

## Verification

- `npm install` OK (165 packages), `tsc` build clean.
- Tests: **9/9 pass** (6 risk-engine unit, 3 recorded-fixture integration
  incl. store alerts). Fixture recorded live 2026-12-24:
  `fixtures/live-overview.json`.
- MCP smoke: initialize + tools/list returned the 4 tools.
- REST smoke: `/health` ok; `/v1/vtokens/vBNC/risk` returned live data.
- Snapshot CLI recorded 7 snapshots to `data/store.json`, 0 alerts.

## Live run output (compare, 2026-12-24 ~10:08 WIB, after vGLMR fix)

```
vDOT  green   0  | no risk signals triggered
vASTR green  10  | low TVL ($128,677)
vBNC  green  10  | low TVL ($193,764)
vKSM  green  10  | low TVL ($212,431)
vETH  green  20  | TVL dropped 45.6% in 30d
vGLMR yellow 35  | APY unavailable (Bifrost API reports 0% — API gap); very low TVL ($1,109)
vMOVR yellow 35  | APY unavailable (Bifrost API reports 0% — API gap); very low TVL ($1,587)
```

vGLMR fix evidence: rate 1.2942, TVL $1,109, holders 604, total staked
611,984.60 GLMR, supply 472,854.73 — identical to official
`@bifrostio/slpx-cli --token vGLMR info --json`. Fixture re-recorded
live (`fixtures/live-overview.json`, raw API subset in
`fixtures/bifrost-api-site.json`); tests 9/9 pass incl. vGLMR coverage
assertions. Side effects, all honest: vETH green (rate now known),
vMOVR yellow (tiny TVL now known instead of unknown).

## Proposal-claim honesty check

Proposal M1 says: indexer + time-series store (done, JSON store +
snapshot CLI), risk engine APY 7d/30d + drift + queue + flags (done;
"queue percentiles" is queue-as-%-of-pool, not percentiles — wording in
proposal is slightly stronger than implementation), MCP stdio + HTTP
(stdio MCP done; HTTP is REST, MCP-over-HTTP is M2), tests unit +
fixture (done), public repo (NOT done — awaiting Lyso tap to publish).

## Known limits

- vDOT/vASTR/vETH/vGLMR exchange rate comes from Bifrost API
  (tvm ÷ issuance), not a direct on-chain pallet read.
- vGLMR/vMOVR APY: Bifrost API reports 0.00, DeFiLlama absent → null.
- Each cold fetch takes ~30s (Polkadot.js metadata + 5 chart calls);
  5-min cache covers repeat queries. M2 hosting should pre-warm.
- Risk rules are triage heuristics, not financial advice.
