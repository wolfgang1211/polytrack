const SITE_URL = 'https://www.alphaboard.xyz';

export const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'AlphaBoard',
  url: SITE_URL,
  description: 'Prediction market and LP analytics platform for Polymarket and Kalshi: liquidity reward pools, order book depth, traders and wallets.',
  email: 'contact@alphaboard.xyz',
  contactPoint: { '@type': 'ContactPoint', email: 'contact@alphaboard.xyz', contactType: 'customer support' },
  sameAs: ['https://t.me/alphaboard', 'https://www.alphaboard.xyz'],
};

export const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'AlphaBoard',
  url: SITE_URL,
  description: 'Real-time prediction market and LP analytics for Polymarket and Kalshi.',
  inLanguage: 'en-US',
  potentialAction: {
    '@type': 'SearchAction',
    target: `${SITE_URL}/markets?q={search_term_string}`,
    'query-input': 'required name=search_term_string',
  },
};
