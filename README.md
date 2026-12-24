# vToken Risk & Yield MCP

Agent-ready, risk-aware data for [Bifrost](https://bifrost.finance) liquid
staking tokens (vTokens): an MCP server, a REST API, and a CLI over one
shared data layer. Built for AI agents that need a structured answer to
"is this vToken safe to hold this week?" — with evidence, not a screenshot.

Read-only. No custody, no signing, no API key.

## Data sources (verified live, 2026-12-24)

| Source | Provides | Coverage |
|---|---|---|
| DeFiLlama Yields API (`yields.llama.fi`) | APY, APY 7d/30d change, TVL, TVL history | vDOT, vETH, vKSM, vBNC, vASTR |
| Bifrost chain RPC (`https://bifrost-rpc.liebi.com`, `vtokenMinting` pallet via Polkadot.js) | On-chain exchange rate (pool ÷ issuance), pool size, vToken issuance, redeem-queue total | vBNC, vMOVR, vKSM |
| Bifrost API (`https://api.bifrost.app/api/site`, the endpoint the official `@bifrostio/slpx-cli` calls) | Exchange rate (tvm ÷ totalIssuance), TVL, total staked, total supply, holders | all 7 tracked vTokens |

Merge precedence: DeFiLlama for APY/TVL (it has history), on-chain pallet
for exchange rate, Bifrost API fills every gap — that is how vGLMR and
vMOVR get real rate/TVL/holders. Fields no source provides are returned
as `null` and named in the risk reasons — never fabricated. Example: the
Bifrost API reports APY `0.00` for vGLMR/vMOVR; that is an API gap, so
APY stays `null` with the reason named instead of a fake 0%. Override
endpoints with `BIFROST_RPC` / `BIFROST_API`.

## Risk engine

Transparent rules, score 0 (safest) – 100 (riskiest), flag green < 25,
yellow < 50, red ≥ 50. Signals: missing data, negative/extreme APY, APY
collapse (7d/30d), low TVL, TVL drops (7d/30d), exchange rate below 1
(depeg/slashing signal), redeem queue > 20% of pool. Every point carries
a human-readable reason. See `src/risk.ts`.

## Quick start

```bash
npm install
npm run build
npm test

npx tsx src/cli.ts overview          # all tracked vTokens, live
npx tsx src/cli.ts risk vDOT         # risk assessment
npx tsx src/cli.ts compare           # ranked safest-first
npx tsx src/cli.ts snapshot          # record to data/store.json (alerts on flag change)
npx tsx src/cli.ts alerts            # recorded flag-change alerts
```

## MCP server (stdio)

```bash
npm run mcp
```

Tools:

| Tool | Args | Returns |
|---|---|---|
| `vtoken_overview` | `symbol?` | Live snapshot(s): APY, TVL, exchange rate, queue, sources |
| `vtoken_risk` | `symbol` | Flag, score, reasons, snapshot |
| `compare_vtokens` | `symbols?` | Assessments ranked safest-first |
| `alerts_since` | `since` (ISO) | Recorded risk-flag change alerts |

Claude Code / generic MCP client config:

```json
{
  "mcpServers": {
    "vtoken-risk": {
      "command": "npx",
      "args": ["tsx", "/path/to/vtoken-risk-mcp/src/mcp.ts"]
    }
  }
}
```

## Hosted endpoint (M2): status page + REST + MCP over HTTP

```bash
npm run build && npm start   # PORT env, default 8787
# or: npm run serve          # same, via tsx, no build step
```

One process serves the status page (`GET /`, all 7 vTokens with
flags/scores and an honest data timestamp), the REST API below, and
MCP over stateless streamable HTTP (`POST /mcp`). The cache pre-warms
on boot and revalidates in the background (stale-while-revalidate),
so requests never pay the ~30s cold upstream fetch once warm.

**Live hosted instance: https://vtoken-risk-mcp.vercel.app**
(status page at `/`, REST under `/v1/`, MCP at `POST /mcp`;
deployed 2026-12-24, curl-verified).

Deploy your own on Vercel free tier (`api/index.ts` + `vercel.json`):
import the repo in Vercel and deploy — no env vars required.
Serverless caveats (cold starts, ephemeral alert store) and the
durable Node-server setup are in [docs/self-host.md](docs/self-host.md).

### Alerts (Telegram + Discord)

Flag changes from the snapshot loop notify Telegram/Discord.
Dry-run is the default; set channel env vars and
`ALERTS_DRY_RUN=false` to send for real:

```bash
SNAPSHOT_INTERVAL_MIN=60 TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... \
DISCORD_WEBHOOK_URL=... npm start
npm run cli -- notify-test   # sample alert, dry-run unless disabled
```

Docs: [self-host](docs/self-host.md) ·
[tool & API reference](docs/tool-reference.md) ·
[risk methodology](docs/risk-methodology.md)

## REST API

```bash
npm run rest   # PORT env, default 8787
```

| Route | Description |
|---|---|
| `GET /health` | liveness |
| `GET /v1/vtokens?symbol=vDOT` | overview (all, or one) |
| `GET /v1/vtokens/:symbol/risk` | risk assessment |
| `GET /v1/compare?symbols=vDOT,vBNC` | ranked comparison |
| `GET /v1/alerts?since=ISO` | flag-change alerts |

## Snapshot store

`snapshot` appends to `data/store.json` (override with `VTOKEN_STORE`):
time-series snapshots, last flag per vToken, and an alert whenever a flag
changes. Run it from cron to build history and feed `alerts_since`.

## Known limits

- vDOT/vASTR/vETH/vGLMR exchange rates are not in the Bifrost
  `vtokenMinting` pallet, so they come from the Bifrost API
  (tvm ÷ totalIssuance) rather than a direct on-chain read.
- vGLMR/vMOVR APY is reported as `0.00` by the Bifrost API and absent
  from DeFiLlama, so APY is `null` (API gap) — never shown as 0%.
- APY/TVL history is DeFiLlama's aggregation, refreshed on their cadence.
- Risk rules are heuristics for triage, not financial advice.

## License

MIT
