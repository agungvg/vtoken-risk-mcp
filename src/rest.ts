#!/usr/bin/env node
// Back-compat entry: the hosted app (status page + REST + MCP HTTP).
// Prefer `npm run serve` (src/server.ts) which also pre-warms the cache.
import { createServer } from "node:http";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 8787);
createServer(createApp()).listen(port, () =>
  console.error(`vtoken-risk REST on http://localhost:${port}`),
);
