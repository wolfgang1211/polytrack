import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AlphaBoard: Prediction Market & LP Analytics',
    short_name: 'AlphaBoard',
    description: 'Prediction market and LP analytics for Polymarket and Kalshi: reward pools, order book depth, leaderboards and wallets.',
    start_url: '/',
    display: 'standalone',
    background_color: '#111111',
    theme_color: '#111111',
    icons: [
      {
        src: '/alphaboard-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/alphaboard-icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
