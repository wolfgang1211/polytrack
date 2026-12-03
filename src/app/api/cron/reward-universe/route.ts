import { NextRequest, NextResponse } from 'next/server';
import { kvEnabled } from '@/lib/kv';
import { computeUniverse, saveUniverse } from '@/lib/rewardUniverseStore';

/* Refreshes the Polymarket reward-universe totals every 30 min (Vercel Cron, see vercel.json) and stores them in
   KV with a history point. Vercel Cron sends CRON_SECRET as a Bearer token when it is set. */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!kvEnabled) return NextResponse.json({ ok: false, reason: 'KV not configured' });
  const s = await computeUniverse();
  if (!s) return NextResponse.json({ ok: false, error: 'Polymarket rewards list unavailable' }, { status: 502 });
  const saved = await saveUniverse(s);
  return NextResponse.json({ ok: s.complete, saved, totalDailyRewards: Math.round(s.totalDailyRewards), markets: s.marketsWithRewards, pages: s.pages, receivedAt: s.receivedAt });
}
