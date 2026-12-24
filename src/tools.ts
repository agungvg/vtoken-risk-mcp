import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { alertsSince, compare, overview, risk } from "./service.js";
import type { Alert, RiskAssessment, VTokenSnapshot } from "./types.js";

/** Data-access surface the MCP tools need; injectable for tests. */
export interface ToolDeps {
  overview: (symbol?: string) => Promise<VTokenSnapshot[]>;
  risk: (symbol: string) => Promise<RiskAssessment>;
  compare: (symbols?: string[]) => Promise<RiskAssessment[]>;
  alertsSince: (iso: string) => Alert[];
}

export const defaultDeps: ToolDeps = { overview, risk, compare, alertsSince };

const json = (v: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }],
});

/** Register the 4 vToken tools on an MCP server (stdio or HTTP). */
export function createMcpServer(deps: ToolDeps = defaultDeps): McpServer {
  const server = new McpServer({ name: "vtoken-risk-mcp", version: "0.2.0" });

  server.tool(
    "vtoken_overview",
    "Live Bifrost vToken data (APY, TVL, on-chain exchange rate, redeem queue). Omit symbol for all tracked vTokens. Null fields mean the source does not provide them.",
    { symbol: z.string().optional().describe("e.g. vDOT, vASTR, vBNC, vKSM, vMOVR, vGLMR, vETH") },
    async ({ symbol }) => json(await deps.overview(symbol)),
  );

  server.tool(
    "vtoken_risk",
    "Risk assessment for one Bifrost vToken: green/yellow/red flag, 0-100 score, and the reasons behind it.",
    { symbol: z.string().describe("e.g. vDOT") },
    async ({ symbol }) => json(await deps.risk(symbol)),
  );

  server.tool(
    "compare_vtokens",
    "Compare Bifrost vTokens ranked safest-first by risk score, with APY/TVL/exchange-rate evidence.",
    { symbols: z.array(z.string()).optional().describe("subset to compare; omit for all") },
    async ({ symbols }) => json(await deps.compare(symbols)),
  );

  server.tool(
    "alerts_since",
    "Risk-flag change alerts recorded by the snapshot store since an ISO timestamp.",
    { since: z.string().describe("ISO timestamp, e.g. 2026-12-24T00:00:00Z") },
    async ({ since }) => json(deps.alertsSince(since)),
  );

  return server;
}
