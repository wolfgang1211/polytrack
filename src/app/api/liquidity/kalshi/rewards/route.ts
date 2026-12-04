import { kalshiErrorResponse } from '@/lib/kalshi';
import { readKalshiRewardsWarm } from '@/lib/kalshiRewardsCache';
import { recordKalshiSnapshot } from '@/lib/kalshiSnapshots';

// Kalshi liquidity incentive programs as reward farms (cached 5 min). Mirrors /api/liquidity/rewards.
export const maxDuration = 60;
const RECORD_MAX_AGE_MS = 10 * 60 * 1000;

export async function GET() {
  try {
    const { snapshot, candidates: _candidates, ...scan } = await readKalshiRewardsWarm(); // eslint-disable-line @typescript-eslint/no-unused-vars
    // Opportunistic history recording (rate-limited to one per 30 min inside; no-op without KV). Complete, recent scans only:
    // the KV copy can be up to 35 min old and must not be recorded as a new point.
    const recent = Date.now() - Date.parse(scan.receivedAt) < RECORD_MAX_AGE_MS;
    if (scan.complete && recent) recordKalshiSnapshot({ programs: scan.marketsWithRewards, totalDaily: Math.round(scan.totalDailyRewards), markets: snapshot }).catch(() => {});
    return Response.json(scan, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } });
  } catch (e) {
    return kalshiErrorResponse(e);
  }
}
