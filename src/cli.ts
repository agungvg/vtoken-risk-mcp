#!/usr/bin/env node
import { alertsSince, compare, overview, risk, snapshotNow } from "./service.js";

const [cmd, arg] = process.argv.slice(2);
const print = (v: unknown) => console.log(JSON.stringify(v, null, 2));

switch (cmd) {
  case "overview": print(await overview(arg)); break;
  case "risk":
    if (!arg) { console.error("usage: vtoken-risk risk <symbol>"); process.exit(1); }
    print(await risk(arg)); break;
  case "compare": print(await compare(arg?.split(","))); break;
  case "snapshot": {
    const { assessments, alerts } = await snapshotNow();
    print({ recorded: assessments.map((a) => ({ symbol: a.symbol, flag: a.flag, score: a.score })), alerts });
    break;
  }
  case "alerts": print(alertsSince(arg ?? "1970-01-01T00:00:00Z")); break;
  default:
    console.log("vtoken-risk — Bifrost vToken risk & yield data\n\nCommands:\n  overview [symbol]     live APY/TVL/exchange-rate data\n  risk <symbol>         green/yellow/red risk assessment\n  compare [a,b,c]       ranked comparison, safest first\n  snapshot              record snapshots to the local store (alerts on flag change)\n  alerts [since-iso]    recorded risk-flag change alerts");
}
