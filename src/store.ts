import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Alert, RiskAssessment, VTokenSnapshot } from "./types.js";

interface StoreData {
  snapshots: VTokenSnapshot[];
  flags: Record<string, string>;
  alerts: Alert[];
}

export class JsonStore {
  constructor(private path: string) {}

  private load(): StoreData {
    if (!existsSync(this.path)) return { snapshots: [], flags: {}, alerts: [] };
    return JSON.parse(readFileSync(this.path, "utf8")) as StoreData;
  }
  private save(d: StoreData) {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(d, null, 2));
  }

  /** Append snapshots + assessments; returns alerts for flag changes. */
  record(snaps: VTokenSnapshot[], assessments: RiskAssessment[]): Alert[] {
    const d = this.load();
    d.snapshots.push(...snaps);
    const fresh: Alert[] = [];
    for (const a of assessments) {
      const prev = d.flags[a.symbol];
      if (prev && prev !== a.flag) {
        const alert: Alert = {
          symbol: a.symbol, at: a.snapshot.fetchedAt,
          from: prev as Alert["from"], to: a.flag, reasons: a.reasons,
        };
        d.alerts.push(alert); fresh.push(alert);
      }
      d.flags[a.symbol] = a.flag;
    }
    this.save(d);
    return fresh;
  }

  history(symbol?: string): VTokenSnapshot[] {
    const d = this.load();
    return symbol ? d.snapshots.filter((s) => s.symbol === symbol) : d.snapshots;
  }

  alertsSince(iso: string): Alert[] {
    return this.load().alerts.filter((a) => a.at >= iso);
  }
}

export const defaultStorePath = () =>
  process.env.VTOKEN_STORE ??
  // Serverless filesystems are read-only except /tmp (ephemeral:
  // alert history does not survive cold starts there — see docs).
  (process.env.VERCEL
    ? "/tmp/vtoken-store.json"
    : new URL("../data/store.json", import.meta.url).pathname);
