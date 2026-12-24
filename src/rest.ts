#!/usr/bin/env node
import { createServer } from "node:http";
import { alertsSince, compare, overview, risk } from "./service.js";

const port = Number(process.env.PORT ?? 8787);
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body, null, 2));
  };
  try {
    if (url.pathname === "/health") return send(200, { ok: true });
    if (url.pathname === "/v1/vtokens") return send(200, await overview(url.searchParams.get("symbol") ?? undefined));
    const m = url.pathname.match(/^\/v1\/vtokens\/(\w+)\/risk$/);
    if (m) return send(200, await risk(m[1]));
    if (url.pathname === "/v1/compare")
      return send(200, await compare(url.searchParams.get("symbols")?.split(",").filter(Boolean)));
    if (url.pathname === "/v1/alerts")
      return send(200, alertsSince(url.searchParams.get("since") ?? "1970-01-01T00:00:00Z"));
    return send(404, { error: "not found", routes: ["/health", "/v1/vtokens?symbol=vDOT", "/v1/vtokens/:symbol/risk", "/v1/compare?symbols=vDOT,vBNC", "/v1/alerts?since=ISO"] });
  } catch (e) {
    return send(400, { error: (e as Error).message });
  }
});
server.listen(port, () => console.error(`vtoken-risk REST on http://localhost:${port}`));
