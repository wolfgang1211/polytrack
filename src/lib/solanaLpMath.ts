/* Solana LP scoreboard math — pure functions, no server imports, safe for the client bundle.
   Benchmark: a passive, full-range (constant-product) LP position held over the window, compared with simply
   holding the two tokens. Concentrated or actively managed positions (CLMM / DLMM ranges) will differ; the UI must
   say so wherever these numbers are shown. */

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }

export interface LpOutcome {
  days: number;             // candles used
  priceRatio: number;       // last close / first open
  il: number;               // impermanent loss vs holding, <= 0 (fraction)
  feeYield: number | null;  // fees earned / liquidity over the window (fraction); null when the fee tier is unknown
  net: number | null;       // feeYield + il: LP result relative to holding (fraction)
  beatHold: boolean | null; // net > 0
  turnover: number;         // window volume / liquidity
  breakEvenFeePct: number | null; // fee tier at which fees exactly offset impermanent loss; null without volume
  flags: LpFlag[];
}

export type LpFlag = 'fee_unknown' | 'thin_liquidity' | 'turnover_spike' | 'short_history';

export const THIN_LIQUIDITY_USD = 10_000;
export const TURNOVER_SPIKE_PER_DAY = 20; // daily volume above 20x liquidity is usually one hot day, not a yield
export const MIN_CANDLES = 2;

/** Impermanent loss of a 50/50 constant-product position when the price moves by `ratio` (new / old). 0 at ratio 1. */
export function impermanentLoss(ratio: number): number {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return 0;
  return (2 * Math.sqrt(ratio)) / (1 + ratio) - 1;
}

/** Realised outcome of the benchmark position over `candles` (oldest first).
    Assumption, shown in the UI: liquidity is taken as constant at `reserveUsd` (the API gives the current value only). */
export function lpOutcome(candles: Candle[], feePct: number | null, reserveUsd: number): LpOutcome | null {
  const cs = candles.filter(c => c.o > 0 && c.c > 0);
  if (cs.length === 0 || !(reserveUsd > 0)) return null;
  const priceRatio = cs[cs.length - 1].c / cs[0].o;
  const il = impermanentLoss(priceRatio);
  const volume = cs.reduce((s, c) => s + (c.v > 0 ? c.v : 0), 0);
  const turnover = volume / reserveUsd;
  const feeYield = feePct != null && feePct >= 0 ? turnover * (feePct / 100) : null;
  const net = feeYield == null ? null : feeYield + il;
  const flags: LpFlag[] = [];
  if (feeYield == null) flags.push('fee_unknown');
  if (reserveUsd < THIN_LIQUIDITY_USD) flags.push('thin_liquidity');
  if (turnover / cs.length > TURNOVER_SPIKE_PER_DAY) flags.push('turnover_spike');
  if (cs.length < MIN_CANDLES) flags.push('short_history');
  return { days: cs.length, priceRatio, il, feeYield, net, beatHold: net == null ? null : net > 0, turnover, breakEvenFeePct: turnover > 0 ? (-il / turnover) * 100 : null, flags };
}

/** The same outcome re-priced at an assumed fee tier (percent). Used when the data source reports no fee tier. */
export function atFee(o: LpOutcome, feePct: number): LpOutcome {
  const feeYield = o.turnover * (feePct / 100);
  const net = feeYield + o.il;
  return { ...o, feeYield, net, beatHold: net > 0, flags: o.flags.filter(f => f !== 'fee_unknown') };
}

export interface ScoredPool { key: string; outcome: LpOutcome; segment?: Record<string, string> }

export interface Scoreboard {
  pools: number;          // pools with a known net result
  excluded: number;       // pools left out (fee unknown)
  beatHold: number;
  beatHoldShare: number | null;
  medianNet: number | null;
  medianFeeYield: number | null;
  medianIl: number | null;
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Market-wide answer: in what share of pools did the benchmark LP beat holding? Pools with an unknown fee tier are
    counted as excluded, never guessed. */
export function scoreboard(pools: ScoredPool[]): Scoreboard {
  const known = pools.filter(p => p.outcome.net != null);
  const beat = known.filter(p => p.outcome.beatHold).length;
  return {
    pools: known.length,
    excluded: pools.length - known.length,
    beatHold: beat,
    beatHoldShare: known.length ? beat / known.length : null,
    medianNet: median(known.map(p => p.outcome.net as number)),
    medianFeeYield: median(known.map(p => p.outcome.feeYield as number)),
    medianIl: median(known.map(p => p.outcome.il)),
  };
}

/** Same scoreboard per segment value (e.g. by DEX, age bucket, pool type). Largest groups first. */
export function scoreboardBy(pools: ScoredPool[], segment: string): { value: string; board: Scoreboard }[] {
  const groups = new Map<string, ScoredPool[]>();
  for (const p of pools) {
    const v = p.segment?.[segment] ?? 'unknown';
    const g = groups.get(v);
    if (g) g.push(p); else groups.set(v, [p]);
  }
  return [...groups.entries()]
    .map(([value, g]) => ({ value, board: scoreboard(g) }))
    .sort((a, b) => (b.board.pools + b.board.excluded) - (a.board.pools + a.board.excluded));
}

export function ageBucket(createdAtMs: number | null, nowMs: number): string {
  if (!createdAtMs || createdAtMs > nowMs) return 'unknown';
  const days = (nowMs - createdAtMs) / 86_400_000;
  if (days < 7) return '< 7 days';
  if (days < 30) return '7-30 days';
  if (days < 180) return '1-6 months';
  return '6+ months';
}

export function liquidityBucket(reserveUsd: number): string {
  if (reserveUsd < 50_000) return '< $50K';
  if (reserveUsd < 250_000) return '$50K-$250K';
  if (reserveUsd < 1_000_000) return '$250K-$1M';
  return '$1M+';
}
