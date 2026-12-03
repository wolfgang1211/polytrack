import { computeUniverse, isFresh, readLatestUniverse, saveUniverse } from '@/lib/rewardUniverseStore';

/* Totals over EVERY Polymarket market with an active reward pool (CLOB rewards list, all pages), for the
   Polymarket vs Kalshi comparison and the daily X draft. Served from KV, which the reward-universe cron refreshes
   every 30 min; if KV is missing or older than 2 h, the totals are recomputed here (and stored when complete). */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export type { RewardUniverseSummary } from '@/lib/rewardUniverseStore';

const headers = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' };

export async function GET() {
  const stored = await readLatestUniverse();
  if (stored && isFresh(stored)) return Response.json({ ...stored, source: 'cron' }, { headers });

  const live = await computeUniverse();
  if (live?.complete) {
    await saveUniverse(live);
    return Response.json({ ...live, source: 'live' }, { headers });
  }
  // Fall back to the last complete totals, clearly dated, rather than a partial sum.
  if (stored) return Response.json({ ...stored, source: 'stale' }, { headers });
  if (!live) return Response.json({ error: 'Polymarket rewards list unavailable' }, { status: 502 });
  return Response.json({ error: 'Polymarket rewards list incomplete right now' }, { status: 503 });
}
