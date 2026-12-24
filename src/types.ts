export interface VTokenSnapshot {
  symbol: string;               // e.g. "vDOT"
  underlying: string;           // e.g. "DOT"
  apy: number | null;           // percent, DeFiLlama yields
  apyBase: number | null;
  tvlUsd: number | null;
  apyChange7d: number | null;   // percentage points
  apyChange30d: number | null;
  tvlChange7dPct: number | null;
  tvlChange30dPct: number | null;
  exchangeRate: number | null;  // underlying per vToken, on-chain Bifrost RPC; null if unavailable
  poolUnderlying: string | null;    // raw units, on-chain
  vtokenIssuance: string | null;    // raw units, on-chain
  unlockingTotal: string | null;    // raw units, on-chain redeem queue
  holders: number | null;           // Bifrost API
  totalStaked: number | null;       // underlying units, Bifrost API (tvm)
  totalSupply: number | null;       // vToken units, Bifrost API (totalIssuance)
  sources: string[];
  fetchedAt: string;            // ISO timestamp
}

export type RiskFlag = "green" | "yellow" | "red";

export interface RiskAssessment {
  symbol: string;
  flag: RiskFlag;
  score: number;                // 0 (safest) .. 100 (riskiest)
  reasons: string[];
  snapshot: VTokenSnapshot;
}

export interface Alert {
  symbol: string;
  at: string;
  from: RiskFlag;
  to: RiskFlag;
  reasons: string[];
}
