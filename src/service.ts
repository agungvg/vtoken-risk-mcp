import { assessAll, assessRisk } from "./risk.js";
import { fetchSnapshots, TRACKED } from "./sources.js";
import { JsonStore, defaultStorePath } from "./store.js";
import type { RiskAssessment, VTokenSnapshot } from "./types.js";

/**
 * Upstream cache with stale-while-revalidate.
 *
 * A cold fetch takes ~30s (Polkadot.js metadata + DeFiLlama chart
 * calls), so requests must never pay it repeatedly:
 * - fresh (< TTL): served from cache;
 * - stale: served immediately, one background refresh is kicked off;
 * - empty: the first caller waits, concurrent callers share the
 *   same in-flight promise (no stampede).
 * TTL via CACHE_TTL_MS (default 5 min). Data age is always exposed
 * via cacheInfo() so UIs can show an honest timestamp.
 */
const TTL_MS = Number(process.env.CACHE_TTL_MS ?? 5 * 60_000);

let cache: { at: number; snaps: VTokenSnapshot[] } | null = null;
let inflight: Promise<VTokenSnapshot[]> | null = null;

function refresh(): Promise<VTokenSnapshot[]> {
  if (!inflight) {
    inflight = fetchSnapshots()
      .then((snaps) => {
        cache = { at: Date.now(), snaps };
        return snaps;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export async function getSnapshots(force = false): Promise<VTokenSnapshot[]> {
  if (force) return refresh();
  if (!cache) return refresh();
  if (Date.now() - cache.at >= TTL_MS) {
    // Stale: serve now, revalidate in background. A failed refresh
    // keeps the stale copy rather than erroring the request.
    refresh().catch(() => {});
  }
  return cache.snaps;
}

/** Pre-warm the cache (server boot) so the first request is fast. */
export function warmCache(): Promise<VTokenSnapshot[]> {
  return refresh();
}

export function cacheInfo(): { fetchedAt: string | null; ageMs: number | null; stale: boolean; ttlMs: number } {
  if (!cache) return { fetchedAt: null, ageMs: null, stale: true, ttlMs: TTL_MS };
  const ageMs = Date.now() - cache.at;
  return {
    fetchedAt: new Date(cache.at).toISOString(),
    ageMs,
    stale: ageMs >= TTL_MS,
    ttlMs: TTL_MS,
  };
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
