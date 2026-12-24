# Self-host guide

One process serves everything: status page (`/`), REST API (`/v1/*`),
and MCP over streamable HTTP (`POST /mcp`). Read-only, no API key,
no custody, no signing.

## Option A — Node server (recommended, durable alert history)

```bash
npm install
npm run build
npm start            # PORT env, default 8787
```

On boot the server pre-warms the upstream cache (a cold fetch takes
~30s: Polkadot.js metadata + DeFiLlama chart calls), then serves from
cache with stale-while-revalidate: requests never wait for upstream
once warm, and `/health` + the status page show the data timestamp
and cache age honestly.

### Snapshot + alert loop

```bash
SNAPSHOT_INTERVAL_MIN=60 \
TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... \
DISCORD_WEBHOOK_URL=... \
npm start
```

Every interval the server records snapshots to `data/store.json`
(override with `VTOKEN_STORE`) and notifies on risk-flag changes.
**Dry-run is the default**: alerts are logged, not sent, until you
set `ALERTS_DRY_RUN=false`. Test your channels first:

```bash
TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... npm run cli -- notify-test          # dry-run
ALERTS_DRY_RUN=false TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... npm run cli -- notify-test
```

Cron alternative: `npm run cli -- snapshot` on any schedule.

## Option B — Vercel (serverless, free tier)

The repo is deploy-ready: `api/index.ts` is the function entry and
`vercel.json` rewrites every route to it.

1. Import the GitHub repo in Vercel (or `vercel deploy` with the CLI).
2. No env vars required. Optionally set `CACHE_TTL_MS`.
3. Done — status page, REST and `POST /mcp` are live on your domain.

Serverless caveats, stated plainly:

- Cold starts pay the upstream fetch (~30s worst case; function
  `maxDuration` is set to 60s). Warm instances serve from the
  in-memory cache.
- The snapshot store falls back to `/tmp` (ephemeral), so
  `/v1/alerts` history does not survive cold starts and the alert
  loop does not run. Use Option A for durable alerts.

## Environment variables

| Var | Default | Meaning |
|---|---|---|
| `PORT` | `8787` | listen port (Node server) |
| `CACHE_TTL_MS` | `300000` | upstream cache TTL |
| `SNAPSHOT_INTERVAL_MIN` | unset | snapshot+alert cadence (Node server) |
| `VTOKEN_STORE` | `data/store.json` | snapshot store path |
| `BIFROST_RPC` | `https://bifrost-rpc.liebi.com` | Bifrost chain RPC |
| `BIFROST_API` | `https://api.bifrost.app/api/site` | Bifrost API endpoint |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | unset | Telegram alerts |
| `DISCORD_WEBHOOK_URL` | unset | Discord alerts |
| `ALERTS_DRY_RUN` | dry-run | set `false` to actually send |

## MCP client config (remote)

```json
{
  "mcpServers": {
    "vtoken-risk": { "url": "https://your-deployment.example/mcp" }
  }
}
```

Local stdio remains available: `npm run mcp`.
