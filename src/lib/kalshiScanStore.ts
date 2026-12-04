/* Kalshi scans kept warm in KV by the kalshi-warm cron (every 15 min), so no visitor waits for a cold scan
   (the open-market scan takes ~40 s, the rewards scan ~20 s). Readers use the KV copy while it is fresh and
   fall back to the in-process cached scan otherwise. Only complete scans are stored. */
import { kvEnabled, kvGet, kvSetBody } from '@/lib/kv';
import type { KalshiTopScan } from '@/lib/kalshiTop';
import type { KalshiRewardsScan } from '@/lib/kalshiRewards';

export const KALSHI_TOP_KEY = 'kalshi:top:latest';
export const KALSHI_REWARDS_KEY = 'kalshi:rewards:latest';
export const KALSHI_TOP_FRESH_MS = 45 * 60 * 1000;     // cron every 15 min → up to two missed runs
export const KALSHI_REWARDS_FRESH_MS = 35 * 60 * 1000;
const TTL_S = 3 * 60 * 60;
const MAX_BYTES = 900_000;

type Scan = { complete: boolean; receivedAt: string };

export async function saveScan(key: string, scan: Scan): Promise<boolean> {
  if (!kvEnabled || !scan.complete) return false;
  const raw = JSON.stringify(scan);
  if (raw.length > MAX_BYTES) return false;
  return kvSetBody(key, raw, TTL_S);
}

export async function readFreshScan<T extends Scan>(key: string, freshMs: number, now = Date.now(), get: (k: string) => Promise<string | null> = kvGet): Promise<T | null> {
  if (!kvEnabled && get === kvGet) return null;
  const raw = await get(key);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as T;
    return s.complete && now - Date.parse(s.receivedAt) < freshMs ? s : null;
  } catch { return null; }
}

export const readStoredTop = () => readFreshScan<KalshiTopScan>(KALSHI_TOP_KEY, KALSHI_TOP_FRESH_MS);
export const readStoredRewards = () => readFreshScan<KalshiRewardsScan>(KALSHI_REWARDS_KEY, KALSHI_REWARDS_FRESH_MS);
