import type { NextRequest } from 'next/server';
import { assertTicker, fetchKalshiOrderbook, kalshiErrorResponse } from '@/lib/kalshi';
import { kalshiDepth } from '@/lib/kalshiDepth';

// Kalshi market depth for the Liquidity Hub, in the same shape as /api/liquidity/depth (Polymarket).
export async function GET(req: NextRequest) {
  try {
    const ticker = assertTicker(req.nextUrl.searchParams.get('ticker'));
    const book = await fetchKalshiOrderbook(ticker);
    return Response.json(kalshiDepth(ticker, book), { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' } });
  } catch (e) {
    return kalshiErrorResponse(e);
  }
}
