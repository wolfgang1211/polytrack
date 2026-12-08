import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Liquidity Hub',
  description: 'Compare LP opportunities and liquidity reward pools on Polymarket and Kalshi: market depth, spreads and a maker reward simulator.',
  alternates: {
    canonical: '/liquidity',
  },
  openGraph: {
    title: 'Liquidity Hub | AlphaBoard',
    description: 'Compare LP opportunities and liquidity reward pools on Polymarket and Kalshi: market depth, spreads and a maker reward simulator.',
    url: '/liquidity',
  },
  twitter: {
    title: 'Liquidity Hub | AlphaBoard',
    description: 'Compare LP opportunities and liquidity reward pools on Polymarket and Kalshi: market depth, spreads and a maker reward simulator.',
  },
};

export default function LiquidityLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
