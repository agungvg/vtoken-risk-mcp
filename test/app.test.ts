import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { createApp, type AppDeps } from "../src/app.js";
import { assessAll, assessRisk } from "../src/risk.js";
import type { VTokenSnapshot } from "../src/types.js";

// Recorded-live fixture from M1 — no network in tests.
const snaps = JSON.parse(
  readFileSync(new URL("../fixtures/live-overview.json", import.meta.url), "utf8"),
) as VTokenSnapshot[];

const deps: AppDeps = {
  overview: async (symbol) =>
    symbol ? snaps.filter((s) => s.symbol === symbol) : snaps,
  risk: async (symbol) => assessRisk(snaps.find((s) => s.symbol === symbol)!),
  compare: async () => assessAll(snaps),
  alertsSince: () => [],
  cacheInfo: () => ({
    fetchedAt: snaps[0].fetchedAt,
    ageMs: 42_000,
    stale: false,
    ttlMs: 300_000,
  }),
};

let server: Server;
let base: string;

before(async () => {
  server = createServer(createApp(deps));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
after(() => server.close());

test("status page shows all 7 vTokens, flags and honest timestamp", async () => {
  const res = await fetch(base + "/");
  assert.equal(res.status, 200);
  const html = await res.text();
  for (const s of snaps) assert.ok(html.includes(s.symbol), `missing ${s.symbol}`);
  assert.ok(html.includes(snaps[0].fetchedAt), "data timestamp shown");
  assert.match(html, /class="flag (green|yellow|red)"/);
});

test("REST health/compare/risk", async () => {
  const health = await (await fetch(base + "/health")).json();
  assert.equal(health.ok, true);
  assert.equal(health.cache.stale, false);

  const compare = await (await fetch(base + "/v1/compare")).json();
  assert.equal(compare.length, 7);
  assert.ok(compare[0].score <= compare.at(-1).score, "safest first");

  const risk = await (await fetch(base + "/v1/vtokens/vGLMR/risk")).json();
  assert.equal(risk.symbol, "vGLMR");
  assert.equal(risk.flag, "yellow");
});

test("MCP over streamable HTTP: initialize, tools/list, tools/call", async () => {
  const post = async (body: unknown) => {
    const res = await fetch(base + "/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 200);
    return res.json();
  };

  const init = await post({
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "0.0.1" },
    },
  });
  assert.equal(init.result.serverInfo.name, "vtoken-risk-mcp");

  const list = await post({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  assert.deepEqual(
    list.result.tools.map((t: any) => t.name).sort(),
    ["alerts_since", "compare_vtokens", "vtoken_overview", "vtoken_risk"],
  );

  const call = await post({
    jsonrpc: "2.0", id: 3, method: "tools/call",
    params: { name: "vtoken_risk", arguments: { symbol: "vDOT" } },
  });
  const payload = JSON.parse(call.result.content[0].text);
  assert.equal(payload.symbol, "vDOT");
  assert.ok(["green", "yellow", "red"].includes(payload.flag));
});

test("GET /mcp is 405 with explanation", async () => {
  const res = await fetch(base + "/mcp");
  assert.equal(res.status, 405);
});
