/* Kalshi liquidity-reward estimate — pure functions shared by the server scan and the Liquidity Hub client
   (calculator, simulator). No server imports here, so the client bundle stays small. */
import type { LPOpportunity } from '@/app/api/liquidity/opportunities/route';

export const DEFAULT_CAPITAL = 1_000;          // $ of quoting capital the table estimate assumes, split across both sides

/** Share of one side's pool for `contracts` resting at the reference price, against competing size of
    max(Target Size, size already at the best bid) — a floor, like the Polymarket screener's $10K. */
export function sideShare(contracts: number, targetSize: number | null, sizeAtBest: number): number {
  if (!(contracts > 0)) return 0;
  // Scoring counts at most Target Size per side, so size beyond it earns nothing extra (cheap 1¢ contracts would
  // otherwise look like a near-total share).
  const scored = targetSize ? Math.min(contracts, targetSize) : contracts;
  const competing = Math.max(targetSize ?? 0, sizeAtBest, 0);
  return scored / (competing + scored);
}

/** $1K split evenly: half buys Yes at the best Yes bid, half buys No at the best No bid (1 − yes ask). */
export function estimateDailyReward(dailyRate: number, q: { yesBid: number; yesAsk: number; yesBidSize: number; yesAskSize: number }, targetSize: number | null, capital = DEFAULT_CAPITAL): number {
  const half = capital / 2;
  const yesContracts = q.yesBid > 0 ? half / q.yesBid : 0;
  const noPrice = 1 - q.yesAsk;
  const noContracts = noPrice > 0 ? half / noPrice : 0;
  const share = (sideShare(yesContracts, targetSize, q.yesBidSize) + sideShare(noContracts, targetSize, q.yesAskSize)) / 2;
  return dailyRate * share;
}


/** Kalshi's reward estimate for any amount, for the calculator and simulator: the amount split evenly between the
    best Yes bid and best No bid, each side scored up to the Target Size against max(Target Size, size at best).
    Same rule as the reward table's $1K estimate. */
export function kalshiRewardEstimate(o: LPOpportunity, amount: number): { share: number; daily: number } {
  if (!(amount > 0) || !(o.rewardsDailyRate > 0)) return { share: 0, daily: 0 };
  const daily = estimateDailyReward(
    o.rewardsDailyRate,
    { yesBid: o.bestBid, yesAsk: o.bestAsk, yesBidSize: o.bidSizeAtBest ?? 0, yesAskSize: o.askSizeAtBest ?? 0 },
    o.rewardsMinSize ?? null,
    amount,
  );
  return { share: daily / o.rewardsDailyRate, daily };
}
