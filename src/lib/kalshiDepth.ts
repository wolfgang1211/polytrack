/* Kalshi order book → the Liquidity Hub's MarketDepth shape (same as /api/liquidity/depth for Polymarket):
   up to 15 levels a side, best price first, cumulative $ outward. Yes asks are implied from No bids. */
import type { DepthLevel, MarketDepth } from '@/app/api/liquidity/depth/route';
import type { KalshiLevel, KalshiOrderbook } from '@/lib/kalshi';

const MAX_LEVELS = 15;

function levels(raw: KalshiLevel[], side: 'bid' | 'ask'): DepthLevel[] {
  const parsed = raw.filter(l => l.price > 0 && l.price < 1 && l.size > 0)
    .sort((a, b) => (side === 'bid' ? b.price - a.price : a.price - b.price));
  let cum = 0;
  return parsed.slice(0, MAX_LEVELS).map(l => { cum += l.price * l.size; return { price: l.price, size: l.size, total: cum }; });
}

export function kalshiDepth(ticker: string, book: KalshiOrderbook): MarketDepth {
  const bids = levels(book.yesBids, 'bid');
  const asks = levels(book.yesAsks, 'ask');
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 1;
  const spread = Math.max(0, bestAsk - bestBid);
  const midPrice = (bestBid + bestAsk) / 2;
  const spreadPct = midPrice > 0 ? spread / midPrice : 0;
  const bidDepthTotal = bids.at(-1)?.total ?? 0;
  const askDepthTotal = asks.at(-1)?.total ?? 0;
  const totalDepth = bidDepthTotal + askDepthTotal;
  const imbalance = totalDepth > 0 ? (bidDepthTotal - askDepthTotal) / totalDepth : 0;
  // Same quality score as the Polymarket depth route: tight spread + deep book.
  const spreadScore = Math.max(0, 1 - spreadPct * 10) * 50;
  const depthScore = Math.min(50, Math.log10(Math.max(1, totalDepth)) * 10);
  return {
    tokenId: ticker, bestBid, bestAsk, spread, spreadPct, midPrice, bids, asks, bidDepthTotal, askDepthTotal, imbalance,
    qualityScore: Math.round(spreadScore + depthScore),
  };
}
