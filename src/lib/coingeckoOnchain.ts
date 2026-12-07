/* CoinGecko API onchain client for Solana pools — SERVER ONLY (reads COINGECKO_API_KEY; never import from a client
   component). Response shapes follow docs.coingecko.com; fields marked VERIFY are to be confirmed against live
   responses once the hackathon key is active. Every helper returns null / [] on failure instead of throwing, so pages
   degrade to an "unavailable" state rather than showing invented numbers. */
import type { Candle } from './solanaLpMath';

const BASE = 'https://pro-api.coingecko.com/api/v3/onchain';
export const NETWORK = 'solana';
export const coingeckoEnabled = () => Boolean(process.env.COINGECKO_API_KEY);

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface SolanaPool {
  address: string;
  name: string;
  dex: string | null;
  createdAtMs: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  tx24h: number;
  feePct: number | null;   // pool_fee_percentage; null when the API does not report it
  baseTokenId: string | null;
  quoteTokenId: string | null;
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});

/** One JSON:API pool resource -> SolanaPool. Exported for tests. */
export function parsePool(resource: unknown): SolanaPool | null {
  const r = obj(resource);
  const a = obj(r.attributes);
  const address = typeof a.address === 'string' ? a.address : null;
  if (!address) return null;
  const rel = obj(r.relationships);
  const relId = (k: string) => {
    const id = obj(obj(rel[k]).data).id;
    return typeof id === 'string' ? id : null;
  };
  const tx = obj(obj(a.transactions).h24);
  const created = typeof a.pool_created_at === 'string' ? Date.parse(a.pool_created_at) : NaN;
  return {
    address,
    name: typeof a.name === 'string' ? a.name : address,
    dex: relId('dex'),
    createdAtMs: Number.isFinite(created) ? created : null,
    reserveUsd: num(a.reserve_in_usd),
    volume24hUsd: num(obj(a.volume_usd).h24),
    tx24h: num(tx.buys) + num(tx.sells),
    feePct: numOrNull(a.pool_fee_percentage),
    baseTokenId: relId('base_token'),
    quoteTokenId: relId('quote_token'),
  };
}

/** ohlcv_list rows are [timestamp_sec, open, high, low, close, volume_usd], newest first (VERIFY). Returns oldest first. */
export function parseOhlcv(body: unknown): Candle[] {
  const list = obj(obj(obj(body).data).attributes).ohlcv_list;
  if (!Array.isArray(list)) return [];
  const out: Candle[] = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const [t, o, h, l, c, v] = row.map(Number);
    if ([t, o, h, l, c].every(Number.isFinite)) out.push({ t: t * 1000, o, h, l, c, v: Number.isFinite(v) ? v : 0 });
  }
  return out.sort((x, y) => x.t - y.t);
}

async function get(path: string, fetcher: Fetcher): Promise<unknown | null> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return null;
  try {
    const res = await fetcher(`${BASE}${path}`, { headers: { 'x-cg-pro-api-key': key, accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface MegafilterQuery {
  page?: number;
  sort?: string;                 // e.g. h24_volume_usd_desc, pool_created_at_desc
  reserveMinUsd?: number;
  volume24hMinUsd?: number;
  createdHourMin?: number;       // pool age in hours
  createdHourMax?: number;
  quoteTokenPreset?: 'rwa_stock';
}

export function megafilterPath(q: MegafilterQuery): string {
  const p = new URLSearchParams({ networks: NETWORK, page: String(q.page ?? 1), include: 'dex' });
  if (q.sort) p.set('sort', q.sort);
  if (q.reserveMinUsd != null) p.set('reserve_in_usd_min', String(q.reserveMinUsd));
  if (q.volume24hMinUsd != null) p.set('h24_volume_usd_min', String(q.volume24hMinUsd));
  if (q.createdHourMin != null) p.set('pool_created_hour_min', String(q.createdHourMin));
  if (q.createdHourMax != null) p.set('pool_created_hour_max', String(q.createdHourMax));
  if (q.quoteTokenPreset) p.set('quote_token_preset', q.quoteTokenPreset);
  return `/pools/megafilter?${p}`;
}

/** One megafilter page (up to 20 pools). */
export async function megafilter(q: MegafilterQuery, fetcher: Fetcher = fetch): Promise<SolanaPool[]> {
  const body = obj(await get(megafilterPath(q), fetcher));
  return Array.isArray(body.data) ? body.data.map(parsePool).filter((p): p is SolanaPool => p !== null) : [];
}

export const MULTI_MAX = 50;

/** Pool data for up to 50 addresses per call; this is where pool_fee_percentage comes from. */
export async function poolsMulti(addresses: string[], fetcher: Fetcher = fetch): Promise<SolanaPool[]> {
  const out: SolanaPool[] = [];
  for (let i = 0; i < addresses.length; i += MULTI_MAX) {
    const chunk = addresses.slice(i, i + MULTI_MAX);
    const body = obj(await get(`/networks/${NETWORK}/pools/multi/${chunk.join(',')}?include=dex`, fetcher));
    if (Array.isArray(body.data)) for (const r of body.data) { const p = parsePool(r); if (p) out.push(p); }
  }
  return out;
}

/** Daily candles for one pool, oldest first. */
export async function poolDailyCandles(address: string, days: number, fetcher: Fetcher = fetch): Promise<Candle[]> {
  const limit = Math.max(1, Math.min(1000, Math.floor(days)));
  return parseOhlcv(await get(`/networks/${NETWORK}/pools/${address}/ohlcv/day?aggregate=1&limit=${limit}&currency=usd`, fetcher));
}
