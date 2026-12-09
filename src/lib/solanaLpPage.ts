/* /solana — "Did LPs beat holding?" scoreboard for Solana pools. Snapshot builder (pure) + loader (server only).
   Nothing here invents numbers: a pool without a reported fee tier is excluded and counted, and when CoinGecko data is
   unreachable the snapshot is "unavailable" rather than zeros. */
import {
  megafilter, topPools, poolsMulti, poolDailyCandles, coingeckoPlan, type Fetcher, type SolanaPool,
} from './coingeckoOnchain';
import { kvEnabled, kvGet, kvSetBody } from './kv';
import {
  ageBucket, atFee, liquidityBucket, lpOutcome, scoreboard, scoreboardBy,
  type Candle, type LpOutcome, type Scoreboard, type ScoredPool,
} from './solanaLpMath';

export const SOLANA_LP_WINDOW_DAYS = 7;
export const SOLANA_LP_PAGES = 10;            // megafilter pages per scan, 20 pools each
export const SOLANA_LP_MIN_RESERVE_USD = 10_000;
export const SOLANA_LP_MIN_VOLUME_USD = 5_000;
export const SOLANA_LP_TOP_N = 15;
export const SOLANA_LP_CONCURRENCY = 8;
export const SOLANA_LP_DEMO_MAX_POOLS = 120;   // Demo plan: 10k calls/month, so each refresh is kept near 140 calls
export const SOLANA_LP_CACHE_SEC = { pro: 3600, demo: 6 * 3600 } as const;
const CACHE_KEY = 'solana-lp:snapshot:v3';
let memo: SolanaLpSnapshot | null = null; // warm-instance copy, used when KV is not configured

export interface SolanaLpRow {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  feePct: number | null;      // fee tier reported by the data source, when it reports one
  ageDays: number | null;
  outcome: LpOutcome;         // priced at the reference fee tier
}

export interface SegmentRow { value: string; board: Scoreboard }
export interface TierRow { feePct: number; board: Scoreboard }

/* The data source returns no fee tier for the Solana pools scanned (verified on live responses, Dec 2026), so the page
   does not claim what LPs earned. It reports the measurable part - turnover and impermanent loss - as the fee tier a
   pool would have needed to break even, and the share of pools that clear a set of common fee tiers. */
export const SOLANA_LP_FEE_TIERS = [0.05, 0.25, 0.3, 1] as const;
export const SOLANA_LP_REFERENCE_FEE = 0.25;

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
    referenceFeePct: number;
    board: Scoreboard;        // at the reference fee tier
    tiers: TierRow[];
    medianBreakEvenFeePct: number | null;
    winners: SolanaLpRow[];   // lowest break-even fee first
    losers: SolanaLpRow[];    // highest break-even fee first
    byDex: SegmentRow[];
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
  const raw: { key: string; outcome: LpOutcome; segment: Record<string, string> }[] = [];
  let usable = 0;
  for (const { pool, candles } of inputs) {
    const outcome = lpOutcome(candles.slice(-windowDays), pool.feePct, pool.reserveUsd);
    if (!outcome) continue;
    usable++;
    // Volume many times the pool's liquidity per day, or a token paired with itself, is not organic trading; counting
    // it would make LPs look better than they did.
    if (outcome.breakEvenFeePct == null || outcome.flags.includes('turnover_spike') || sameTokenPair(pool.name)) continue;
    const dex = dexLabel(pool.dex);
    const priced = atFee(outcome, SOLANA_LP_REFERENCE_FEE);
    rows.push({
      address: pool.address, name: pool.name, dex, reserveUsd: pool.reserveUsd, volume24hUsd: pool.volume24hUsd, feePct: pool.feePct,
      ageDays: pool.createdAtMs && pool.createdAtMs <= now ? (now - pool.createdAtMs) / 86_400_000 : null, outcome: priced,
    });
    raw.push({ key: pool.address, outcome, segment: { dex, age: ageBucket(pool.createdAtMs, now), size: liquidityBucket(pool.reserveUsd) } });
  }
  if (rows.length === 0) return { status: 'unavailable', generatedAt: at, reason: 'no_data' };
  const scoredAt = (fee: number): ScoredPool[] => raw.map(r => ({ ...r, outcome: atFee(r.outcome, fee) }));
  const ref = scoredAt(SOLANA_LP_REFERENCE_FEE);
  const byBreakEven = [...rows].sort((a, b) => (a.outcome.breakEvenFeePct as number) - (b.outcome.breakEvenFeePct as number) || a.address.localeCompare(b.address));
  return {
    status: 'ok', generatedAt: at, windowDays,
    scanned: opts.scanned ?? inputs.length, measured: rows.length, excluded: usable - rows.length, complete: opts.complete ?? true,
    referenceFeePct: SOLANA_LP_REFERENCE_FEE,
    board: scoreboard(ref),
    tiers: SOLANA_LP_FEE_TIERS.map(feePct => ({ feePct, board: scoreboard(scoredAt(feePct)) })),
    medianBreakEvenFeePct: medianOf(rows.map(r => r.outcome.breakEvenFeePct as number)),
    winners: byBreakEven.slice(0, SOLANA_LP_TOP_N),
    losers: byBreakEven.slice(-SOLANA_LP_TOP_N).reverse().filter(r => !r.outcome.beatHold),
    byDex: scoreboardBy(ref, 'dex').slice(0, 8),
    byAge: scoreboardBy(ref, 'age'),
    bySize: scoreboardBy(ref, 'size'),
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

/** Server only: scan the most-traded Solana pools, attach fee tiers and daily candles, build the snapshot. */
export async function loadSolanaLpSnapshot(fetcher: Fetcher = fetch, generatedAt = new Date()): Promise<SolanaLpSnapshot> {
  const plan = coingeckoPlan();
  if (!plan) return { status: 'unavailable', generatedAt: generatedAt.toISOString(), reason: 'no_key' };
  const started = Date.now();
  // Paid plan: megafilter applies the liquidity and volume floor server-side. Demo plan: megafilter is not available,
  // so the top-pools list is scanned and the same floor is applied here.
  const pages = await mapLimit(Array.from({ length: SOLANA_LP_PAGES }, (_, i) => i + 1), 4, page => plan === 'pro'
    ? megafilter({ page, sort: 'h24_volume_usd_desc', reserveMinUsd: SOLANA_LP_MIN_RESERVE_USD, volume24hMinUsd: SOLANA_LP_MIN_VOLUME_USD }, fetcher)
    : topPools(page, fetcher));
  const seen = new Map<string, SolanaPool>();
  for (const p of pages.flat()) {
    if (seen.has(p.address) || p.reserveUsd < SOLANA_LP_MIN_RESERVE_USD || p.volume24hUsd < SOLANA_LP_MIN_VOLUME_USD) continue;
    if (plan === 'demo' && seen.size >= SOLANA_LP_DEMO_MAX_POOLS) break;
    seen.set(p.address, p);
  }
  // An empty page after the list has ended is normal; an empty page followed by a filled one is a failed request.
  const lastFilled = pages.reduce((last, p, i) => (p.length > 0 ? i : last), -1);
  const emptyPages = pages.slice(0, lastFilled + 1).filter(p => p.length === 0).length;
  // megafilter rows do not document a fee field; the multi endpoint does, so it is the source for fee tiers.
  const detailed = await poolsMulti([...seen.keys()], fetcher);
  for (const d of detailed) { const base = seen.get(d.address); if (base) seen.set(d.address, { ...base, ...d, dex: d.dex ?? base.dex }); }
  const pools = [...seen.values()];
  const inputs = await mapLimit(pools, SOLANA_LP_CONCURRENCY, async pool => ({ pool, candles: await poolDailyCandles(pool.address, SOLANA_LP_WINDOW_DAYS, fetcher) }));
  const withHistory = inputs.filter(i => i.candles.length > 0);
  console.info('[solana-lp] snapshot', { plan, pools: pools.length, emptyPages, withHistory: withHistory.length, feeKnown: pools.filter(p => p.feePct != null).length, ms: Date.now() - started });
  return buildSolanaLpSnapshot(withHistory, generatedAt, { scanned: pools.length, complete: emptyPages === 0 && withHistory.length === inputs.length });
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
