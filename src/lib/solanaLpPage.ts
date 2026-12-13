/* /solana — "Did LPs beat holding?" scoreboard for Solana pools. Snapshot builder (pure) + loader (server only).
   Nothing here invents numbers: a pool without a reported fee tier is excluded and counted, and when CoinGecko data is
   unreachable the snapshot is "unavailable" rather than zeros. */
import {
  dexPools, poolDailyCandles, coingeckoPlan, type Fetcher, type SolanaPool,
} from './coingeckoOnchain';
import { kvEnabled, kvGet, kvSetBody } from './kv';
import {
  ageBucket, liquidityBucket, lpOutcome, scoreboard, scoreboardBy,
  type Candle, type LpOutcome, type Scoreboard, type ScoredPool,
} from './solanaLpMath';

export const SOLANA_LP_WINDOW_DAYS = 7;
export const SOLANA_LP_MIN_RESERVE_USD = 5_000; // a freshly graduated PumpSwap pool holds roughly 85 SOL a side, under $10K at current prices
export const SOLANA_LP_MIN_VOLUME_USD = 5_000;
export const SOLANA_LP_TOP_N = 15;
export const SOLANA_LP_CONCURRENCY = 8;
export const SOLANA_LP_MAX_POOLS = { pro: 300, demo: 100 } as const; // Demo: 10k calls/month, ~110 calls per refresh
export const SOLANA_LP_CACHE_SEC = { pro: 3600, demo: 8 * 3600 } as const;
const CACHE_KEY = 'solana-lp:snapshot:v7';
let memo: SolanaLpSnapshot | null = null; // warm-instance copy, used when KV is not configured

/* Scope: constant-product DEXes only. There the benchmark (a passive position across the whole price range) is how
   the pool actually works, and the LP's share of each trade is a published, protocol-wide number - which matters
   because the data source reports no fee tier for Solana pools. Concentrated-liquidity venues (Orca, Raydium CLMM,
   Meteora DLMM) are out of scope: per-pool fee tiers and ranges are not available from the data.
   LP shares checked against the protocols' own docs on 2026-12-11:
   - PumpSwap canonical pools: 0.20% of each trade stays in the pool for LPs; 0.02% while the coin's market cap is
     below 420 SOL (pump.fun/docs/fees). Non-canonical pools pay LPs 0.25%; they cannot be told apart in the data, so
     the lower canonical rate is used for all.
   - Raydium Standard AMM v4: 0.25% swap fee, 88% of it (0.22% of each trade) to LPs (docs.raydium.io). */
export interface DexConfig { id: string; label: string; lpFeePct: number; pages: number; source: string }
/* The headline covers the primary DEX only. On the free plan the PumpSwap list is dominated by pools under $5K of
   liquidity, so only a handful pass the filters; they are reported in a separate note, not mixed into the headline. */
export const SOLANA_LP_PRIMARY_DEX = 'raydium';
export const SOLANA_LP_DEXES: DexConfig[] = [
  { id: 'pumpswap', label: 'PumpSwap', lpFeePct: 0.2, pages: 6, source: 'https://pump.fun/docs/fees' },
  { id: 'raydium', label: 'Raydium AMM v4', lpFeePct: 0.22, pages: 4, source: 'https://docs.raydium.io/raydium/protocol/protocol-fees' },
];
export const PUMPSWAP_LOW_TIER_MAX_SOL = 420;
export const PUMPSWAP_LOW_TIER_LP_FEE_PCT = 0.02;

/** LP share of each trade for a pool, from its DEX's published schedule; null when the DEX is out of scope. */
export function lpFeePctFor(pool: SolanaPool, solPriceUsd: number | null): number | null {
  const cfg = SOLANA_LP_DEXES.find(d => d.id === pool.dex);
  if (!cfg) return null;
  if (cfg.id === 'pumpswap' && solPriceUsd && pool.fdvUsd != null && pool.fdvUsd / solPriceUsd < PUMPSWAP_LOW_TIER_MAX_SOL) return PUMPSWAP_LOW_TIER_LP_FEE_PCT;
  return cfg.lpFeePct;
}

const isSolQuoted = (name: string) => /\/\s*(SOL|WSOL)\s*$/i.test(name);

export interface SolanaLpRow {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  feePct: number;             // LP share of each trade, from the DEX's published schedule
  ageDays: number | null;
  outcome: LpOutcome;
}

export interface SegmentRow { value: string; board: Scoreboard }


export type SolanaLpSnapshot =
  | { status: 'unavailable'; generatedAt: string; reason: 'no_key' | 'no_data' }
  | {
    status: 'ok';
    generatedAt: string;
    windowDays: number;
    scanned: number;          // pools returned by the scan
    measured: number;         // pools in the result
    excluded: number;         // left out: abnormal volume or a token paired with itself
    complete: boolean;        // false when part of the scan failed
    board: Scoreboard;        // primary DEX only
    primaryDex: string;
    secondary: { dex: string; board: Scoreboard }[]; // other in-scope DEXes, reported as a note
    medianBreakEvenFeePct: number | null;
    winners: SolanaLpRow[];   // best LP result against holding first
    losers: SolanaLpRow[];    // worst first
    byAge: SegmentRow[];
    bySize: SegmentRow[];
  };

export interface PoolInput { pool: SolanaPool; candles: Candle[] }

const dexLabel = (id: string | null) => (id ? id.replace(/[-_]+/g, ' ') : 'unknown');
const sameTokenPair = (name: string) => { const [a, b] = name.split('/').map(x => x.trim().toLowerCase()); return Boolean(a) && a === b; };
const medianOf = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const v = [...xs].sort((x, y) => x - y); const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Pure: pools + their daily candles -> page snapshot. */
export function buildSolanaLpSnapshot(
  inputs: PoolInput[], generatedAt: Date, opts: { scanned?: number; complete?: boolean; windowDays?: number } = {},
): SolanaLpSnapshot {
  const at = generatedAt.toISOString();
  const now = generatedAt.getTime();
  const windowDays = opts.windowDays ?? SOLANA_LP_WINDOW_DAYS;
  const rows: SolanaLpRow[] = [];
  const scored: ScoredPool[] = [];
  let usable = 0;
  for (const { pool, candles } of inputs) {
    if (pool.feePct == null) continue; // DEX out of scope: no published LP share to apply
    const outcome = lpOutcome(candles.slice(-windowDays), pool.feePct, pool.reserveUsd);
    if (!outcome) continue;
    usable++;
    // Volume many times the pool's liquidity per day, or a token paired with itself, is not organic trading; counting
    // it would make LPs look better than they did.
    if (outcome.breakEvenFeePct == null || outcome.flags.includes('turnover_spike') || sameTokenPair(pool.name)) continue;
    const dex = SOLANA_LP_DEXES.find(d => d.id === pool.dex)?.label ?? dexLabel(pool.dex);
    rows.push({
      address: pool.address, name: pool.name, dex, reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd, feePct: pool.feePct,
      ageDays: pool.createdAtMs && pool.createdAtMs <= now ? (now - pool.createdAtMs) / 86_400_000 : null, outcome,
    });
    scored.push({ key: pool.address, outcome, segment: { dex, age: ageBucket(pool.createdAtMs, now), size: liquidityBucket(pool.reserveUsd) } });
  }
  const primaryLabel = SOLANA_LP_DEXES.find(d => d.id === SOLANA_LP_PRIMARY_DEX)?.label ?? SOLANA_LP_PRIMARY_DEX;
  const main = rows.filter(r => r.dex === primaryLabel);
  const mainScored = scored.filter(p => p.segment?.dex === primaryLabel);
  if (main.length === 0) return { status: 'unavailable', generatedAt: at, reason: 'no_data' };
  const byNet = [...main].sort((a, b) => (b.outcome.net as number) - (a.outcome.net as number) || a.address.localeCompare(b.address));
  return {
    status: 'ok', generatedAt: at, windowDays,
    scanned: opts.scanned ?? inputs.length, measured: main.length, excluded: usable - rows.length, complete: opts.complete ?? true,
    board: scoreboard(mainScored),
    primaryDex: primaryLabel,
    secondary: scoreboardBy(scored.filter(p => p.segment?.dex !== primaryLabel), 'dex').map(g => ({ dex: g.value, board: g.board })),
    medianBreakEvenFeePct: medianOf(main.map(r => r.outcome.breakEvenFeePct as number)),
    winners: byNet.filter(r => r.outcome.beatHold).slice(0, SOLANA_LP_TOP_N),
    losers: byNet.filter(r => !r.outcome.beatHold).slice(-SOLANA_LP_TOP_N).reverse(),
    byAge: scoreboardBy(mainScored, 'age'),
    bySize: scoreboardBy(mainScored, 'size'),
  };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

/** Server only: scan the in-scope DEXes, attach each pool's published LP share and daily candles, build the snapshot. */
export async function loadSolanaLpSnapshot(fetcher: Fetcher = fetch, generatedAt = new Date()): Promise<SolanaLpSnapshot> {
  const plan = coingeckoPlan();
  if (!plan) return { status: 'unavailable', generatedAt: generatedAt.toISOString(), reason: 'no_key' };
  const started = Date.now();
  const jobs = SOLANA_LP_DEXES.flatMap(d => Array.from({ length: d.pages }, (_, i) => ({ dex: d.id, page: i + 1 })));
  const pages = await mapLimit(jobs, 4, j => dexPools(j.dex, j.page, fetcher));
  const firstPagesEmpty = jobs.filter((j, i) => j.page === 1 && pages[i].length === 0).map(j => j.dex);
  const all = pages.flat();
  const solPrices = all.filter(p => isSolQuoted(p.name) && p.quotePriceUsd).map(p => p.quotePriceUsd as number);
  const solPriceUsd = medianOf(solPrices);
  // Interleave DEXes by volume rank so the pool cap does not starve the second DEX.
  const perDex = SOLANA_LP_DEXES.map(d => all.filter(p => p.dex === d.id && p.reserveUsd >= SOLANA_LP_MIN_RESERVE_USD && p.volume24hUsd >= SOLANA_LP_MIN_VOLUME_USD));
  const seen = new Map<string, SolanaPool>();
  for (let i = 0; seen.size < SOLANA_LP_MAX_POOLS[plan] && perDex.some(list => i < list.length); i++) {
    for (const list of perDex) {
      const p = list[i];
      if (p && !seen.has(p.address) && seen.size < SOLANA_LP_MAX_POOLS[plan]) seen.set(p.address, { ...p, feePct: lpFeePctFor(p, solPriceUsd) });
    }
  }
  const pools = [...seen.values()];
  const inputs = await mapLimit(pools, SOLANA_LP_CONCURRENCY, async pool => ({ pool, candles: await poolDailyCandles(pool.address, SOLANA_LP_WINDOW_DAYS, fetcher) }));
  const withHistory = inputs.filter(i => i.candles.length > 0);
  console.info('[solana-lp] snapshot', {
    plan, listed: all.length, floor: SOLANA_LP_DEXES.map(d => { const l = all.filter(p => p.dex === d.id); return `${d.id}: n=${l.length} res0=${l.filter(p => p.reserveUsd === 0).length} res<10k=${l.filter(p => p.reserveUsd < 10_000).length} vol<5k=${l.filter(p => p.volume24hUsd < 5_000).length}`; }), perDex: perDex.map((l, i) => `${SOLANA_LP_DEXES[i].id}:${l.length}`), pools: pools.length, firstPagesEmpty,
    withHistory: withHistory.length, solPriceUsd, lowTier: pools.filter(p => p.feePct === PUMPSWAP_LOW_TIER_LP_FEE_PCT).length, ms: Date.now() - started,
  });
  return buildSolanaLpSnapshot(withHistory, generatedAt, { scanned: pools.length, complete: firstPagesEmpty.length === 0 && withHistory.length === inputs.length });
}

/** Server only: the snapshot the page renders. A stored copy is reused while fresh, so page rebuilds and preview
    deployments do not spend API calls; a failed refresh keeps serving the last good copy rather than going blank. */
export async function getSolanaLpSnapshot(now = new Date()): Promise<SolanaLpSnapshot> {
  const plan = coingeckoPlan();
  let cached: SolanaLpSnapshot | null = memo;
  if (kvEnabled) {
    try { const raw = await kvGet(CACHE_KEY); cached = raw ? JSON.parse(raw) as SolanaLpSnapshot : null; } catch { cached = null; }
  }
  const maxAgeSec = SOLANA_LP_CACHE_SEC[plan ?? 'demo'];
  const fresh = cached?.status === 'ok' && now.getTime() - Date.parse(cached.generatedAt) < maxAgeSec * 1000;
  if (cached && (fresh || !plan)) return cached;
  console.info('[solana-lp] refresh', { plan, kv: kvEnabled, hadCopy: Boolean(cached) });
  const next = await loadSolanaLpSnapshot(fetch, now);
  // Only a snapshot with measured pools replaces the stored copy; an empty one is shown but not kept.
  if (next.status === 'ok' && next.board.pools > 0) {
    memo = next;
    if (kvEnabled) await kvSetBody(CACHE_KEY, JSON.stringify(next), 7 * 86_400).catch(() => false);
    return next;
  }
  return cached?.status === 'ok' && cached.board.pools > 0 ? cached : next;
}

/* ---------- formatting (shared by the view and tests) ---------- */
export const formatUsdCompact = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
export const formatPctSigned = (f: number | null, digits = 2): string =>
  f == null ? '—' : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(digits)}%`;
export const formatFeeTier = (pct: number | null): string =>
  pct == null ? '—' : pct >= 100 ? '100%+' : `${pct >= 10 ? pct.toFixed(0) : pct >= 1 ? pct.toFixed(1) : pct.toFixed(2)}%`;
export const formatTurnover = (x: number): string => `${x >= 10 ? x.toFixed(0) : x.toFixed(1)}×`;
export const formatShare = (f: number | null): string => (f == null ? '—' : `${Math.round(f * 100)}%`);
export const formatUtcMinute = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
export const poolUrl = (address: string): string => `https://www.geckoterminal.com/solana/pools/${encodeURIComponent(address)}`;

export const FLAG_LABEL: Record<string, string> = {
  fee_unknown: 'fee tier not reported',
  thin_liquidity: 'thin liquidity',
  turnover_spike: 'volume spike',
  short_history: 'short history',
};
