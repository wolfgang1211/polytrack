import type { Metadata } from 'next';
import { getSolanaLpSnapshot } from '@/lib/solanaLpPage';
import SolanaLpView from '@/app/solana/SolanaLpView';

// Rebuilt in the background at most once an hour (ISR); visitors and crawlers get full HTML without JavaScript.
export const revalidate = 3600;
// A cold refresh on the free plan is paced to respect its per-minute limit and can take about two minutes.
export const maxDuration = 300;

const TITLE = 'Solana LP Scoreboard: Did Liquidity Providers Beat Holding?';
const DESCRIPTION = 'The share of long-tail Solana pools on PumpSwap and Raydium where liquidity providers beat holding over the last 7 days: fees earned versus impermanent loss, by DEX, pool age and liquidity. Data by Coingecko API.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/solana' },
  openGraph: { title: `${TITLE} | AlphaBoard`, description: DESCRIPTION, url: '/solana' },
  twitter: { title: `${TITLE} | AlphaBoard`, description: DESCRIPTION },
};

export default async function SolanaLpPage() {
  return <SolanaLpView snapshot={await getSolanaLpSnapshot()} />;
}
