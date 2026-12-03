import { readUniverseHistory } from '@/lib/rewardUniverseStore';

// Recent Polymarket reward-universe totals (newest first, one point per cron run): ts, total $/day, markets.
export const dynamic = 'force-dynamic';

export async function GET() {
  const points = await readUniverseHistory(96);
  return Response.json({ points }, { headers: { 'Cache-Control': 'no-store' } });
}
