# M2 Report — vToken Risk & Yield MCP

Built 2026-12-24 (WIB), local only. Nothing posted, pushed, or sent.
No real Telegram/Discord messages were sent (dry-run only).

## What was built

1. **Hosted endpoint** (`src/app.ts`, `src/server.ts`, `src/tools.ts`)
   - `GET /` status page: all 7 vTokens, flag, score, APY, TVL,
     exchange rate, reasons, honest "Data fetched at … (cache age Ns)".
   - REST: `/health` (now includes cache info), `/v1/vtokens`,
     `/v1/vtokens/:symbol/risk`, `/v1/compare`, `/v1/alerts`.
   - MCP over **stateless streamable HTTP** at `POST /mcp`
     (fresh server+transport per request, JSON responses), sharing
     the exact 4 tools with the stdio server via `src/tools.ts`.
   - Cache upgraded to stale-while-revalidate + in-flight dedupe +
     boot pre-warm (`src/service.ts`); `CACHE_TTL_MS` configurable.
     `cacheInfo()` exposes fetchedAt/age/stale for honest UI.
   - Vercel-ready: `api/index.ts` function entry + `vercel.json`
     (rewrites all routes, `maxDuration` 60). Snapshot store falls
     back to `/tmp` on Vercel (ephemeral — documented).
2. **Alert bot** (`src/notify.ts`)
   - Telegram (`TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`) + Discord
     (`DISCORD_WEBHOOK_URL`) notifier on risk-flag changes from the
     snapshot store. **Dry-run default**; sends only with
     `ALERTS_DRY_RUN=false`. Unconfigured channels skip cleanly;
     HTTP errors reported per channel, never thrown.
   - Wired into `cli snapshot`, new `cli notify-test`, and the
     server loop (`SNAPSHOT_INTERVAL_MIN`).
3. **Docs** (`docs/`)
   - `self-host.md` — Node server + Vercel paths, env table, caveats.
   - `tool-reference.md` — MCP tools, REST routes, CLI, snapshot fields.
   - `risk-methodology.md` — every score input/threshold mirrored
     from `src/risk.ts`, null-data policy, sources, limits.
4. README M2 section; version bumped to 0.2.0; `npm start` /
   `npm run serve` scripts; fixed `bin` path to `dist/src/cli.js`.

## Verification

- `tsc` clean (build + `--noEmit`).
- Tests **18/18 pass** (9 M1 + 5 notify + 4 app). New coverage:
  dry-run sends nothing, unconfigured skip, mocked-fetch payload
  assertions for Telegram/Discord, HTTP-500 handling; status page
  shows 7 vTokens + timestamp; REST health/compare/risk; MCP HTTP
  initialize + tools/list (4 tools) + tools/call; GET /mcp → 405.
  App tests run on the recorded-live M1 fixture, no network.
- Secret-grep clean (no bot tokens, webhook URLs, keys in repo).

## Local live smoke (2026-12-24 ~10:17 WIB, `node dist/src/server.js`, PORT=8791)

Cache warmed on boot: `cache warmed: 7 vTokens` (~32s cold fetch).

```
GET /health → {"ok":true,"version":"0.2.0","cache":{"fetchedAt":"2026-12-24T03:17:19.252Z","ageMs":4769,"stale":false,"ttlMs":300000}}
GET /       → Data fetched at 2026-12-24T03:16:47.703Z; vDOT/vASTR/vBNC/vKSM/vETH green, vGLMR/vMOVR yellow
GET /v1/compare → vDOT green 0, vASTR green 10, vBNC green 10, vKSM green 10, vETH green 20, vGLMR yellow 35, vMOVR yellow 35
POST /mcp tools/call vtoken_risk vGLMR → yellow 35, reasons: APY API-gap + very low TVL ($1,109)
cli notify-test (dummy env) → telegram dry-run, discord dry-run; nothing sent
```

## Deployment status: LIVE (2026-12-24 ~10:31 WIB)

Production URL: **https://vtoken-risk-mcp.vercel.app**
(Vercel project `vtoken-risk-mcp`, deployment
`dpl_RrUE2mXASb6ATGQUJJvEDqsAL2iN`, state READY; deployed via REST
API file upload from the local repo, Lyso's tap "Lu ja bro"
2026-12-24 10:27 WIB).

First attempt failed: `STATIC_BUILD_NO_OUT_DIR` — no `public`
output directory. Fix committed locally: `public/robots.txt` +
`"outputDirectory": "public"` in `vercel.json`; redeploy READY.

Live verification (curl, 2026-12-24):
- `GET /health` → 200, `{"ok":true,"version":"0.2.0",...}`
- `GET /` → 200 status page, 7 vTokens, data fetched
  2026-12-24T03:31:54Z
- `GET /v1/compare` → 200; flags: vDOT green 0, vASTR/vBNC/vKSM
  green 10, vETH green 20, vGLMR/vMOVR yellow 35
- `POST /mcp` initialize → 200 (serverInfo vtoken-risk-mcp 0.2.0);
  tools/call `vtoken_risk` vGLMR → 200, yellow 35, APY null named
  as API gap. First-ever MCP hit timed out at 90s (cold start);
  warm requests ~2.4s.

Honest serverless caveats (in docs): cold starts can pay the ~30s
upstream fetch; alert history in `/tmp` is ephemeral on Vercel —
durable alerts need the Node server.

## Proposal-claim check (M2)

Proposal M2 promised: hosted public endpoint (REST + MCP over HTTP)
+ status page — **live at https://vtoken-risk-mcp.vercel.app,
curl-verified 2026-12-24**; Telegram/Discord alert bot on flag
changes — **done, dry-run default**; docs (self-host, tool
reference, methodology) — **done**.
