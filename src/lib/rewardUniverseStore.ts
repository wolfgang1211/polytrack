/* Polymarket reward-universe totals, refreshed by cron every 30 min and kept in KV, so readers (the comparison
   card, Hermes' 16:50 draft) get data at most ~30 min old instead of whatever the last visitor left in the cache.
   Each complete refresh is also appended to a history list, so a jump or drop in the total can be checked later. */
import { fetchRewardUniverse, type RewardUniverse } from '@/lib/rewardsUniverse';
import { kvEnabled, kvGet, kvSet, kvLPush, kvLTrim, kvLRange } from '@/lib/kv';

export interface RewardUniverseSummary {
  totalDailyRewards: number; marketsWithRewards: number; medianDailyRate: number; maxDailyRate: number; maxConditionId: string | null;
  pages: number; complete: boolean; receivedAt: string;
}
// max / maxId (added 2026-12-04): the largest single pool, so a sudden jump in the total can be traced to a market.
export interface UniverseHistoryPoint { ts: string; total: number; markets: number; max?: number; maxId?: string | null }

export const UNIVERSE_LATEST_KEY = 'poly:universe:latest';
export const UNIVERSE_HISTORY_KEY = 'poly:universe:history';
export const UNIVERSE_HISTORY_MAX = 1500;            // ~31 days at 30-min cadence
export const UNIVERSE_FRESH_MS = 2 * 60 * 60 * 1000; // older than this → recompute instead of serving KV

export function summarize(u: RewardUniverse, now = Date.now()): RewardUniverseSummary {
  const rates = u.markets.map(m => m.dailyRate).sort((a, b) => a - b);
  const top = u.markets.reduce<(typeof u.markets)[number] | null>((best, m) => (!best || m.dailyRate > best.dailyRate ? m : best), null);
  return {
    totalDailyRewards: u.markets.reduce((s, m) => s + m.dailyRate, 0),
    marketsWithRewards: u.markets.length,
    medianDailyRate: rates.length ? rates[Math.floor(rates.length / 2)] : 0,
    maxDailyRate: top?.dailyRate ?? 0,
    maxConditionId: top?.conditionId ?? null,
    pages: u.pages,
    complete: u.complete,
    receivedAt: new Date(now).toISOString(),
  };
}

/** Fresh, uncached walk of every page. Null when not even the first page loads. */
export async function computeUniverse(fetchUniverse: () => Promise<RewardUniverse | null> = fetchRewardUniverse): Promise<RewardUniverseSummary | null> {
  const u = await fetchUniverse();
  return u ? summarize(u) : null;
}

/** Stores a complete summary as the latest value and appends it to the history. Partial summaries are never stored. */
export async function saveUniverse(s: RewardUniverseSummary): Promise<boolean> {
  if (!kvEnabled || !s.complete) return false;
  await kvSet(UNIVERSE_LATEST_KEY, JSON.stringify(s));
  await kvLPush(UNIVERSE_HISTORY_KEY, JSON.stringify({ ts: s.receivedAt, total: Math.round(s.totalDailyRewards), markets: s.marketsWithRewards, max: Math.round(s.maxDailyRate), maxId: s.maxConditionId }));
  await kvLTrim(UNIVERSE_HISTORY_KEY, 0, UNIVERSE_HISTORY_MAX - 1);
  return true;
}

export async function readLatestUniverse(): Promise<RewardUniverseSummary | null> {
  const raw = await kvGet(UNIVERSE_LATEST_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as RewardUniverseSummary; } catch { return null; }
}

export const isFresh = (s: RewardUniverseSummary | null, now = Date.now()): boolean =>
  !!s && now - Date.parse(s.receivedAt) < UNIVERSE_FRESH_MS;

export async function readUniverseHistory(limit = 96): Promise<UniverseHistoryPoint[]> {
  const raw = await kvLRange(UNIVERSE_HISTORY_KEY, 0, limit - 1);
  const out: UniverseHistoryPoint[] = [];
  for (const r of raw ?? []) { try { out.push(JSON.parse(r) as UniverseHistoryPoint); } catch { /* skip */ } }
  return out;
}
