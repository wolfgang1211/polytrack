import type { RecentTrade } from '@/types';

// One request per wallet per page view: WalletSidebar and WalletActivity both need the
// same trade list, so they share this promise instead of fetching it twice.
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; promise: Promise<RecentTrade[] | null> }>();

export function loadWalletActivity(address: string): Promise<RecentTrade[] | null> {
  const key = address.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = fetch(`/api/wallet/${address}/activity`)
    .then(r => r.json())
    .then(d => (Array.isArray(d?.trades) ? (d.trades as RecentTrade[]) : null))
    .catch(() => null);
  cache.set(key, { at: Date.now(), promise });
  promise.then(v => { if (v === null) cache.delete(key); });
  return promise;
}
