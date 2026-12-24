import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { cacheInfo } from "./service.js";
import { createMcpServer, defaultDeps, type ToolDeps } from "./tools.js";
import type { RiskAssessment } from "./types.js";

/**
 * One HTTP handler for everything M2 hosts:
 *   GET  /                      status page (HTML, honest data timestamp)
 *   GET  /health                liveness + cache info
 *   GET  /v1/vtokens?symbol=    REST overview
 *   GET  /v1/vtokens/:s/risk    REST risk assessment
 *   GET  /v1/compare?symbols=   REST ranked comparison
 *   GET  /v1/alerts?since=      REST flag-change alerts
 *   POST /mcp                   MCP over streamable HTTP (stateless)
 *
 * Works as a plain Node server (src/server.ts) and as a Vercel
 * function (api/index.ts). Deps are injectable for tests.
 */

export interface AppDeps extends ToolDeps {
  cacheInfo: typeof cacheInfo;
}

const defaultAppDeps: AppDeps = { ...defaultDeps, cacheInfo };

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const fmtUsd = (n: number | null) =>
  n === null ? "—" : "$" + Math.round(n).toLocaleString("en-US");
const fmtPct = (n: number | null) => (n === null ? "—" : n.toFixed(2) + "%");
const fmtRate = (n: number | null) => (n === null ? "—" : n.toFixed(4));

export function statusPage(assessments: RiskAssessment[], info: ReturnType<typeof cacheInfo>): string {
  const fetchedAt = assessments[0]?.snapshot.fetchedAt ?? info.fetchedAt ?? "unknown";
  const ageS = info.ageMs === null ? "?" : Math.round(info.ageMs / 1000);
  const rows = assessments
    .map(
      (a) => `<tr>
        <td><strong>${esc(a.symbol)}</strong></td>
        <td><span class="flag ${a.flag}">${a.flag}</span></td>
        <td>${a.score}</td>
        <td>${fmtPct(a.snapshot.apy)}</td>
        <td>${fmtUsd(a.snapshot.tvlUsd)}</td>
        <td>${fmtRate(a.snapshot.exchangeRate)}</td>
        <td class="reasons">${a.reasons.map(esc).join("; ")}</td>
      </tr>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="300">
<title>vToken Risk &amp; Yield — Bifrost status</title>
<style>
  body{font-family:system-ui,sans-serif;margin:2rem auto;max-width:960px;padding:0 1rem;color:#111}
  table{border-collapse:collapse;width:100%} th,td{border-bottom:1px solid #ddd;padding:.45rem .5rem;text-align:left;vertical-align:top}
  .flag{padding:.1rem .5rem;border-radius:1rem;font-size:.85em;font-weight:600}
  .green{background:#d7f5dd}.yellow{background:#fff3bf}.red{background:#ffd6d6}
  .reasons{color:#444;font-size:.9em} .meta{color:#555}
  code{background:#f2f2f2;padding:.1rem .3rem;border-radius:.25rem}
</style></head><body>
<h1>Bifrost vToken risk &amp; yield</h1>
<p class="meta">Data fetched at <strong>${esc(fetchedAt)}</strong> (cache age ${ageS}s${info.stale ? ", refreshing in background" : ""}).
Sources: Bifrost chain RPC, Bifrost API, DeFiLlama Yields. Missing fields are shown as —, never fabricated.
Risk rules are triage heuristics, not financial advice.</p>
<table><thead><tr><th>vToken</th><th>Flag</th><th>Score</th><th>APY</th><th>TVL</th><th>Exchange rate</th><th>Reasons</th></tr></thead>
<tbody>${rows}</tbody></table>
<p class="meta">API: <code>GET /v1/vtokens</code> · <code>GET /v1/vtokens/vDOT/risk</code> ·
<code>GET /v1/compare</code> · <code>GET /v1/alerts?since=ISO</code> · MCP (streamable HTTP): <code>POST /mcp</code></p>
<p class="meta">Open source (MIT): <a href="https://github.com/agungvg/vtoken-risk-mcp">github.com/agungvg/vtoken-risk-mcp</a></p>
</body></html>`;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

export function createApp(deps: AppDeps = defaultAppDeps) {
  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const sendJson = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body, null, 2));
    };
    try {
      if (url.pathname === "/mcp") {
        if (req.method !== "POST") {
          return sendJson(405, { error: "MCP endpoint is stateless; POST JSON-RPC to /mcp" });
        }
        // Stateless streamable HTTP: fresh server+transport per request.
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        const server = createMcpServer(deps);
        res.on("close", () => {
          transport.close().catch(() => {});
          server.close().catch(() => {});
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, await readBody(req));
        return;
      }
      if (url.pathname === "/health")
        return sendJson(200, { ok: true, version: "0.2.0", cache: deps.cacheInfo() });
      if (url.pathname === "/") {
        const assessments = await deps.compare();
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(statusPage(assessments, deps.cacheInfo()));
        return;
      }
      if (url.pathname === "/v1/vtokens")
        return sendJson(200, await deps.overview(url.searchParams.get("symbol") ?? undefined));
      const m = url.pathname.match(/^\/v1\/vtokens\/(\w+)\/risk$/);
      if (m) return sendJson(200, await deps.risk(m[1]));
      if (url.pathname === "/v1/compare")
        return sendJson(200, await deps.compare(url.searchParams.get("symbols")?.split(",").filter(Boolean)));
      if (url.pathname === "/v1/alerts")
        return sendJson(200, deps.alertsSince(url.searchParams.get("since") ?? "1970-01-01T00:00:00Z"));
      return sendJson(404, {
        error: "not found",
        routes: ["/", "/health", "/v1/vtokens?symbol=vDOT", "/v1/vtokens/:symbol/risk",
          "/v1/compare?symbols=vDOT,vBNC", "/v1/alerts?since=ISO", "POST /mcp"],
      });
    } catch (e) {
      if (!res.headersSent) sendJson(400, { error: (e as Error).message });
      else res.end();
    }
  };
}
