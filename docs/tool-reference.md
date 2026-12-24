# Tool & API reference

Tracked vTokens: `vDOT`, `vASTR`, `vGLMR`, `vMOVR`, `vBNC`, `vKSM`,
`vETH`. Every response is JSON. Fields no source provides are `null`
— never fabricated (see [risk methodology](risk-methodology.md)).

## MCP tools (stdio `npm run mcp`, or streamable HTTP `POST /mcp`)

Stateless HTTP: POST JSON-RPC 2.0 to `/mcp` with
`Accept: application/json, text/event-stream`. No session needed.

| Tool | Args | Returns |
|---|---|---|
| `vtoken_overview` | `symbol?` | Snapshot(s): APY, APY 7d/30d change, TVL, TVL 7d/30d change, exchange rate, redeem queue, holders, total staked/supply, `sources[]`, `fetchedAt` |
| `vtoken_risk` | `symbol` | `{ symbol, flag, score, reasons[], snapshot }` |
| `compare_vtokens` | `symbols?` | Assessments ranked safest-first |
| `alerts_since` | `since` (ISO) | Recorded flag-change alerts `{ symbol, at, from, to, reasons[] }` |

Example:

```bash
curl -s https://your-deployment.example/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"vtoken_risk","arguments":{"symbol":"vDOT"}}}'
```

## REST API

| Route | Description |
|---|---|
| `GET /` | Status page (HTML): all 7 vTokens, flags, scores, data timestamp |
| `GET /health` | `{ ok, version, cache: { fetchedAt, ageMs, stale, ttlMs } }` |
| `GET /v1/vtokens?symbol=vDOT` | Overview, all or one |
| `GET /v1/vtokens/:symbol/risk` | Risk assessment |
| `GET /v1/compare?symbols=vDOT,vBNC` | Ranked comparison |
| `GET /v1/alerts?since=ISO` | Flag-change alerts |

Errors return `400 { "error": "..." }` (e.g. unknown symbol, with the
tracked list); unknown routes return `404` with the route list.

## CLI

```bash
npm run cli -- overview [symbol]
npm run cli -- risk <symbol>
npm run cli -- compare [a,b,c]
npm run cli -- snapshot        # record + notify on flag change
npm run cli -- alerts [since]
npm run cli -- notify-test     # sample alert, dry-run by default
```

## Snapshot fields

| Field | Meaning |
|---|---|
| `apy`, `apyBase` | Percent, DeFiLlama Yields (null if unavailable) |
| `apyChange7d/30d` | Percentage-point change |
| `tvlUsd`, `tvlChange7dPct/30dPct` | TVL and percent change |
| `exchangeRate` | Underlying per vToken (on-chain pallet, else Bifrost API tvm ÷ issuance) |
| `poolUnderlying`, `vtokenIssuance`, `unlockingTotal` | Raw on-chain units (string) where the pallet covers the token |
| `holders`, `totalStaked`, `totalSupply` | Bifrost API |
| `sources` | Which sources contributed: `defillama-yields`, `bifrost-rpc`, `bifrost-api` |
| `fetchedAt` | ISO timestamp of the fetch |
