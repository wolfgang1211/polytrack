import type { NextRequest } from 'next/server';
import { assertTicker, fetchKalshiMarket, kalshiErrorResponse } from '@/lib/kalshi';
import { fetchKalshiHistory, type KalshiHistoryRange } from '@/lib/kalshiHistory';
import type { PriceHistory, PricePoint } from '@/app/api/liquidity/price-history/route';

/* Kalshi price history for the Liquidity Hub, in the same shape as /api/liquidity/price-history (Polymarket).
   Kalshi candlesticks are read for 1 day (hourly) or 1 week (hourly); the YES trade close is charted and periods
   with no trade are skipped. */
const WINDOWS: Record<string, KalshiHistoryRange> = { '1d': '24h', '1w': '7d' };

export async function GET(req: NextRequest) {
  try {
    const ticker = assertTicker(req.nextUrl.searchParams.get('ticker'));
    const interval = req.nextUrl.searchParams.get('interval') ?? '1w';
    const range = WINDOWS[interval] ?? '7d';
    const { market } = await fetchKalshiMarket(ticker);
    const h = await fetchKalshiHistory(market, range);
    if (!h.candles.ok) return Response.json({ error: h.candles.error }, { status: h.candles.status });
    const points: PricePoint[] = h.candles.data.points
      .filter(c => c.yesClose !== null && c.yesClose > 0 && c.yesClose < 1)
      .map(c => ({ t: c.endTs * 1000, p: c.yesClose as number }));
    const prices = points.map(p => p.p);
    const first = prices.length ? prices[0] : null;
    const last = prices.length ? prices[prices.length - 1] : null;
    const out: PriceHistory = {
      tokenId: ticker, interval: WINDOWS[interval] ? interval : '1w', points, first, last,
      min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null,
      changePct: first && last ? (last - first) / first : null,
    };
    return Response.json(out, { headers: { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=240' } });
  } catch (e) {
    return kalshiErrorResponse(e);
  }
}
