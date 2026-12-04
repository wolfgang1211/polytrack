/* Minimal Upstash Redis REST client (no dependency). All helpers are
   graceful no-ops when UPSTASH_REDIS_REST_URL / _TOKEN are not configured,
   so features degrade cleanly instead of erroring. */

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

export const kvEnabled = Boolean(URL_ && TOKEN);

async function cmd<T = unknown>(parts: (string | number)[]): Promise<T | null> {
  if (!kvEnabled) return null;
  try {
    const res = await fetch(`${URL_}/${parts.map(p => encodeURIComponent(String(p))).join('/')}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.result ?? null) as T;
  } catch {
    return null;
  }
}

export const kvGet = (key: string) => cmd<string>(['GET', key]);
export const kvSet = (key: string, value: string, ttlSec?: number) =>
  ttlSec ? cmd(['SET', key, value, 'EX', ttlSec]) : cmd(['SET', key, value]);
export const kvLPush = (key: string, value: string) => cmd<number>(['LPUSH', key, value]);
export const kvLTrim = (key: string, start: number, stop: number) => cmd(['LTRIM', key, start, stop]);
export const kvLRange = (key: string, start: number, stop: number) => cmd<string[]>(['LRANGE', key, start, stop]);
export const kvLLen = (key: string) => cmd<number>(['LLEN', key]);
/** SET via a POST body, for values too large to put in a URL path (e.g. cached scans). */
export async function kvSetBody(key: string, value: string, ttlSec: number): Promise<boolean> {
  if (!kvEnabled) return false;
  try {
    const res = await fetch(`${URL_}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, value, 'EX', ttlSec]),
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  }
}
