import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../src/app.js";

// Vercel function entry: every route rewrites here (see vercel.json).
// Stateless MCP + REST + status page in one function. The snapshot
// store falls back to /tmp (ephemeral) on Vercel — alert history is
// best-effort there; run src/server.ts for durable history.
export const config = { maxDuration: 60 };

const handler = createApp();
export default function (req: IncomingMessage, res: ServerResponse) {
  return handler(req, res);
}
