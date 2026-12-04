import { NextRequest, NextResponse } from 'next/server';
import { kvEnabled } from '@/lib/kv';
import { scanKalshiTopMarkets } from '@/lib/kalshiTop';
import { scanKalshiRewardFarms } from '@/lib/kalshiRewards';
import { KALSHI_REWARDS_KEY, KALSHI_TOP_KEY, saveScan } from '@/lib/kalshiScanStore';

/* Keeps the Kalshi rewards scan and the open-market scan warm in KV (Vercel Cron every 15 min, see vercel.json),
   so visitors read a stored copy instead of waiting 20-45 s for a cold scan. Sequential to stay under Kalshi's
   rate limit. Vercel Cron sends CRON_SECRET as a Bearer token when it is set. */
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!kvEnabled) return NextResponse.json({ ok: false, reason: 'KV not configured' });
  const out: Record<string, unknown> = {};
  try {
    const r = await scanKalshiRewardFarms();
    out.rewards = { complete: r.complete, saved: await saveScan(KALSHI_REWARDS_KEY, r), programs: r.marketsWithRewards };
  } catch (e) { out.rewards = { error: String(e) }; }
  try {
    const t = await scanKalshiTopMarkets();
    out.top = { complete: t.complete, saved: await saveScan(KALSHI_TOP_KEY, t), events: t.events.length, scanMs: t.scanMs };
  } catch (e) { out.top = { error: String(e) }; }
  return NextResponse.json({ ok: true, ...out, ts: Date.now() });
}
