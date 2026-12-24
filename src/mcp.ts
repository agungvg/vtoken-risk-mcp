#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { alertsSince, compare, overview, risk } from "./service.js";

const server = new McpServer({ name: "vtoken-risk-mcp", version: "0.1.0" });
const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });

server.tool(
  "vtoken_overview",
  "Live Bifrost vToken data (APY, TVL, on-chain exchange rate, redeem queue). Omit symbol for all tracked vTokens. Null fields mean the source does not provide them.",
  { symbol: z.string().optional().describe("e.g. vDOT, vASTR, vBNC, vKSM, vMOVR, vGLMR, vETH") },
  async ({ symbol }) => json(await overview(symbol)),
);

server.tool(
  "vtoken_risk",
  "Risk assessment for one Bifrost vToken: green/yellow/red flag, 0-100 score, and the reasons behind it.",
  { symbol: z.string().describe("e.g. vDOT") },
  async ({ symbol }) => json(await risk(symbol)),
);

server.tool(
  "compare_vtokens",
  "Compare Bifrost vTokens ranked safest-first by risk score, with APY/TVL/exchange-rate evidence.",
  { symbols: z.array(z.string()).optional().describe("subset to compare; omit for all") },
  async ({ symbols }) => json(await compare(symbols)),
);

server.tool(
  "alerts_since",
  "Risk-flag change alerts recorded by the snapshot store since an ISO timestamp.",
  { since: z.string().describe("ISO timestamp, e.g. 2026-12-24T00:00:00Z") },
  async ({ since }) => json(alertsSince(since)),
);

await server.connect(new StdioServerTransport());
