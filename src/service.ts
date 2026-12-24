import { assessAll, assessRisk } from "./risk.js";
import { fetchSnapshots, TRACKED } from "./sources.js";
import { JsonStore, defaultStorePath } from "./store.js";
import type { RiskAssessment, VTokenSnapshot } from "./types.js";

let cache: { at: number; snaps: VTokenSnapshot[] } | null = null;
const TTL_MS = 5 * 60_000;

export async function getSnapshots(force = false): Promise<VTokenSnapshot[]> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.snaps;
  const snaps = await fetchSnapshots();
  cache = { at: Date.now(), snaps };
  return snaps;
}

export async function overview(symbol?: string) {
  const snaps = await getSnapshots();
  const list = symbol ? snaps.filter((s) => s.symbol.toLowerCase() === symbol.toLowerCase()) : snaps;
  if (symbol && list.length === 0)
    throw new Error(`unknown vToken "${symbol}"; tracked: ${Object.keys(TRACKED).join(", ")}`);
  return list;
}

export async function risk(symbol: string): Promise<RiskAssessment> {
  const [snap] = await overview(symbol);
  return assessRisk(snap);
}

export async function compare(symbols?: string[]): Promise<RiskAssessment[]> {
  const snaps = await getSnapshots();
  const list = symbols?.length
    ? snaps.filter((s) => symbols.some((x) => x.toLowerCase() === s.symbol.toLowerCase()))
    : snaps;
  return assessAll(list);
}

export async function snapshotNow(store = new JsonStore(defaultStorePath())) {
  const snaps = await getSnapshots(true);
  const assessments = assessAll(snaps);
  const alerts = store.record(snaps, assessments);
  return { snaps, assessments, alerts };
}

export function alertsSince(iso: string, store = new JsonStore(defaultStorePath())) {
  return store.alertsSince(iso);
}
