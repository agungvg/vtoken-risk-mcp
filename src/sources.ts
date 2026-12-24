import { ApiPromise, HttpProvider } from "@polkadot/api";
import type { VTokenSnapshot } from "./types.js";

export const DEFILLAMA_POOLS = "https://yields.llama.fi/pools";
export const DEFILLAMA_CHART = (pool: string) => `https://yields.llama.fi/chart/${pool}`;
export const BIFROST_RPC = process.env.BIFROST_RPC ?? "https://bifrost-rpc.liebi.com";
/** Official Bifrost site API — the same endpoint @bifrostio/slpx-cli calls
 *  (301-redirects to dapi.bifrost.io/api/site; fetch follows). Covers all
 *  tracked vTokens incl. vGLMR/vMOVR. Its APY field reads "0.00" for
 *  vGLMR/vMOVR — an API gap, treated as unavailable, never as fact. */
export const BIFROST_API = process.env.BIFROST_API ?? "https://api.bifrost.app/api/site";

/** vTokens tracked. DeFiLlama covers vDOT/vETH/vKSM/vBNC/vASTR;
 *  Bifrost chain vtokenMinting pallet covers vBNC/vMOVR/vKSM on-chain;
 *  Bifrost API covers all seven (rate/TVL/staked/supply/holders).
 *  Fields a source does not provide stay null — never fabricated. */
export const TRACKED: Record<string, { underlying: string; llamaSymbol: string | null; onchain: string | null }> = {
  vDOT:  { underlying: "DOT",  llamaSymbol: "VDOT",  onchain: null },
  vASTR: { underlying: "ASTR", llamaSymbol: "VASTR", onchain: null },
  vGLMR: { underlying: "GLMR", llamaSymbol: null,    onchain: null },
  vMOVR: { underlying: "MOVR", llamaSymbol: null,    onchain: "MOVR" },
  vBNC:  { underlying: "BNC",  llamaSymbol: "VBNC",  onchain: "BNC" },
  vKSM:  { underlying: "KSM",  llamaSymbol: "VKSM",  onchain: "KSM" },
  vETH:  { underlying: "ETH",  llamaSymbol: "VETH",  onchain: null },
};

interface LlamaPool {
  project: string; symbol: string; tvlUsd: number; apy: number | null;
  apyBase: number | null; apyPct7D: number | null; apyPct30D: number | null; pool: string;
}
interface ChartPoint { timestamp: string; tvlUsd: number; apy: number | null }

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

function pctChange(now: number, then: number): number | null {
  if (!then) return null;
  return ((now - then) / then) * 100;
}

async function llamaData(): Promise<Map<string, Partial<VTokenSnapshot>>> {
  const out = new Map<string, Partial<VTokenSnapshot>>();
  const { data } = (await getJson(DEFILLAMA_POOLS)) as { data: LlamaPool[] };
  const pools = data.filter((p) => p.project === "bifrost-liquid-staking");
  for (const [symbol, meta] of Object.entries(TRACKED)) {
    if (!meta.llamaSymbol) continue;
    const pool = pools.find((p) => p.symbol === meta.llamaSymbol);
    if (!pool) continue;
    const snap: Partial<VTokenSnapshot> = {
      apy: pool.apy, apyBase: pool.apyBase, tvlUsd: pool.tvlUsd,
      apyChange7d: pool.apyPct7D, apyChange30d: pool.apyPct30D,
      tvlChange7dPct: null, tvlChange30dPct: null,
    };
    try {
      const chart = ((await getJson(DEFILLAMA_CHART(pool.pool))) as { data: ChartPoint[] }).data;
      const at = (daysAgo: number) => {
        const target = Date.now() - daysAgo * 86_400_000;
        let best: ChartPoint | null = null;
        for (const pt of chart)
          if (!best || Math.abs(Date.parse(pt.timestamp) - target) < Math.abs(Date.parse(best.timestamp) - target)) best = pt;
        return best;
      };
      const d7 = at(7), d30 = at(30);
      if (d7) snap.tvlChange7dPct = pctChange(pool.tvlUsd, d7.tvlUsd);
      if (d30) snap.tvlChange30dPct = pctChange(pool.tvlUsd, d30.tvlUsd);
    } catch { /* history optional; fields stay null */ }
    out.set(symbol, snap);
  }
  return out;
}

async function onchainData(): Promise<Map<string, Partial<VTokenSnapshot>>> {
  const out = new Map<string, Partial<VTokenSnapshot>>();
  const api = await ApiPromise.create({ provider: new HttpProvider(BIFROST_RPC) });
  try {
    const pools = new Map<string, bigint>();
    for (const [k, v] of await api.query.vtokenMinting.tokenPool.entries())
      pools.set(k.args[0].toString(), BigInt(v.toString()));
    const issuance = new Map<string, bigint>();
    for (const [k, v] of await api.query.vtokenMinting.vtokenIssuance.entries())
      issuance.set(k.args[0].toString(), BigInt(v.toString()));
    const unlocking = new Map<string, bigint>();
    for (const [k, v] of await api.query.vtokenMinting.unlockingTotal.entries())
      unlocking.set(k.args[0].toString(), BigInt(v.toString()));

    for (const [symbol, meta] of Object.entries(TRACKED)) {
      if (!meta.onchain) continue;
      // storage keys are JSON like {"vToken":"BNC"} / {"token":"KSM"} / {"native":"BNC"}
      const find = (m: Map<string, bigint>) => {
        for (const [k, v] of m) if (k.includes(`"${meta.onchain}"`)) return v;
        return null;
      };
      const pool = find(pools), iss = find(issuance), unl = find(unlocking);
      if (pool === null && iss === null) continue;
      out.set(symbol, {
        exchangeRate: pool !== null && iss !== null && iss > 0n
          ? Number((pool * 1_000_000_000_000n) / iss) / 1e12 : null,
        poolUnderlying: pool?.toString() ?? null,
        vtokenIssuance: iss?.toString() ?? null,
        unlockingTotal: unl?.toString() ?? null,
      });
    }
  } finally {
    await api.disconnect();
  }
  return out;
}

interface BifrostApiToken {
  apy: string | number | null; apyBase: string | number | null;
  tvl: number | null; tvm: number | null;
  totalIssuance: number | null; holders: number | null;
}

async function bifrostApiData(): Promise<Map<string, Partial<VTokenSnapshot>>> {
  const out = new Map<string, Partial<VTokenSnapshot>>();
  const data = (await getJson(BIFROST_API)) as Record<string, BifrostApiToken>;
  for (const symbol of Object.keys(TRACKED)) {
    const raw = data[symbol];
    if (!raw || typeof raw !== "object") continue;
    const apy = raw.apy === null ? null : Number(raw.apy);
    const apyBase = raw.apyBase === null ? null : Number(raw.apyBase);
    out.set(symbol, {
      // APY "0.00" (vGLMR/vMOVR) is an API gap, not a real 0% — null it.
      apy: apy !== null && apy > 0 ? apy : null,
      apyBase: apyBase !== null && apyBase > 0 ? apyBase : null,
      tvlUsd: raw.tvl !== null && raw.tvl > 0 ? raw.tvl : null,
      exchangeRate: raw.tvm && raw.totalIssuance ? raw.tvm / raw.totalIssuance : null,
      holders: raw.holders ?? null,
      totalStaked: raw.tvm ?? null,
      totalSupply: raw.totalIssuance ?? null,
    });
  }
  return out;
}

export async function fetchSnapshots(): Promise<VTokenSnapshot[]> {
  const fetchedAt = new Date().toISOString();
  let llama = new Map<string, Partial<VTokenSnapshot>>();
  let chain = new Map<string, Partial<VTokenSnapshot>>();
  let api = new Map<string, Partial<VTokenSnapshot>>();
  const errors: string[] = [];
  try { llama = await llamaData(); } catch (e) { errors.push(`defillama: ${(e as Error).message}`); }
  try { chain = await onchainData(); } catch (e) { errors.push(`bifrost-rpc: ${(e as Error).message}`); }
  try { api = await bifrostApiData(); } catch (e) { errors.push(`bifrost-api: ${(e as Error).message}`); }
  if (llama.size === 0 && chain.size === 0 && api.size === 0)
    throw new Error(`all data sources failed: ${errors.join("; ")}`);

  return Object.entries(TRACKED).map(([symbol, meta]) => {
    const l = llama.get(symbol) ?? {};
    const c = chain.get(symbol) ?? {};
    const a = api.get(symbol) ?? {};
    const sources: string[] = [];
    if (llama.has(symbol)) sources.push("defillama-yields");
    if (chain.has(symbol)) sources.push("bifrost-rpc:vtokenMinting");
    if (api.has(symbol)) sources.push("bifrost-api");
    return {
      symbol, underlying: meta.underlying,
      // DeFiLlama first (has history), Bifrost API fills gaps (vGLMR/vMOVR)
      apy: l.apy ?? a.apy ?? null, apyBase: l.apyBase ?? a.apyBase ?? null,
      tvlUsd: l.tvlUsd ?? a.tvlUsd ?? null,
      apyChange7d: l.apyChange7d ?? null, apyChange30d: l.apyChange30d ?? null,
      tvlChange7dPct: l.tvlChange7dPct ?? null, tvlChange30dPct: l.tvlChange30dPct ?? null,
      // on-chain rate first, Bifrost API rate (tvm/issuance) fills gaps
      exchangeRate: c.exchangeRate ?? a.exchangeRate ?? null,
      poolUnderlying: c.poolUnderlying ?? null,
      vtokenIssuance: c.vtokenIssuance ?? null,
      unlockingTotal: c.unlockingTotal ?? null,
      holders: a.holders ?? null,
      totalStaked: a.totalStaked ?? null,
      totalSupply: a.totalSupply ?? null,
      sources, fetchedAt,
    };
  });
}
