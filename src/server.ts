#!/usr/bin/env node
import { createServer } from "node:http";
import { createApp } from "./app.js";
import { configFromEnv, notifyAlerts } from "./notify.js";
import { snapshotNow, warmCache } from "./service.js";

/**
 * Hosted endpoint (M2): status page + REST + MCP over HTTP on one port.
 *
 * Env:
 *   PORT                    default 8787
 *   CACHE_TTL_MS            upstream cache TTL (default 300000)
 *   SNAPSHOT_INTERVAL_MIN   if set, record snapshots on this cadence
 *                           and notify on flag changes
 *   TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID / DISCORD_WEBHOOK_URL
 *   ALERTS_DRY_RUN          dry-run unless set to "false" (default dry)
 */
const port = Number(process.env.PORT ?? 8787);
const server = createServer(createApp());
server.listen(port, () => console.error(`vtoken-risk on http://localhost:${port} (status /, REST /v1/*, MCP POST /mcp)`));

// Pre-warm so the first request doesn't pay the ~30s cold fetch.
warmCache()
  .then((snaps) => console.error(`cache warmed: ${snaps.length} vTokens`))
  .catch((e) => console.error(`cache warm failed (will retry on request): ${(e as Error).message}`));

const intervalMin = Number(process.env.SNAPSHOT_INTERVAL_MIN ?? 0);
if (intervalMin > 0) {
  const tick = async () => {
    try {
      const { alerts } = await snapshotNow();
      if (alerts.length) {
        const results = await notifyAlerts(alerts, configFromEnv());
        console.error(`alerts: ${JSON.stringify(results)}`);
      }
    } catch (e) {
      console.error(`snapshot tick failed: ${(e as Error).message}`);
    }
  };
  setInterval(tick, intervalMin * 60_000);
  console.error(`snapshot+alert loop every ${intervalMin} min (dry-run=${configFromEnv().dryRun})`);
}
