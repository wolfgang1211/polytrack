import type { Metadata } from 'next';
import Logo from '@/components/Logo';

export const metadata: Metadata = {
  title: 'About',
  description: 'Learn about AlphaBoard, the prediction market and LP analytics platform for Polymarket and Kalshi.',
  alternates: { canonical: '/about' },
  openGraph: {
    title: 'About | AlphaBoard',
    description: 'Learn about AlphaBoard, the prediction market and LP analytics platform for Polymarket and Kalshi.',
    url: '/about',
  },
  twitter: {
    title: 'About | AlphaBoard',
    description: 'Learn about AlphaBoard, the prediction market and LP analytics platform for Polymarket and Kalshi.',
  },
};

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-3xl py-8">
      {/* ── Hero ── */}
      <div className="flex items-center gap-4 mb-3">
        <Logo size={48} />
        <div>
          <h1 className="text-3xl font-bold text-ink">About AlphaBoard</h1>
          <p className="text-sm text-ink/50 font-medium">Prediction market &amp; LP analytics</p>
        </div>
      </div>
      <p className="text-xs text-ink/30 mb-10">Independent prediction market and LP analytics platform</p>

      <div className="prose-custom space-y-8">
        <section>
          <h2>What is AlphaBoard?</h2>
          <p>
            AlphaBoard is an independent analytics platform for prediction markets and the liquidity
            providers who make them. We compare liquidity reward pools across Polymarket and Kalshi, show
            live order book depth, and track the traders and wallets behind the volume.
          </p>
          <p>
            Whether you&apos;re a liquidity provider choosing where to quote, a trader looking for an edge,
            or just curious about prediction markets, AlphaBoard provides the data and insights you need.
          </p>
        </section>

        <section>
          <h2>What We Offer</h2>
          <div className="grid gap-4 sm:grid-cols-2 not-prose">
            {[
              { icon: '💧', title: 'Liquidity Hub', desc: 'Polymarket and Kalshi reward pools side by side: LP opportunities, depth, spreads and a maker reward simulator.' },
              { icon: '📊', title: 'Markets Explorer', desc: 'Browse active Polymarket and Kalshi markets with real-time prices, volume and liquidity data.' },
              { icon: '🏆', title: 'Trader Leaderboard', desc: 'Top Polymarket traders ranked by P&L, volume and our proprietary Smart Score.' },
              { icon: '⚡', title: 'Live Activity Feed', desc: 'Watch Polymarket trades happen in real time with dynamic treemap visualization.' },
              { icon: '🔍', title: 'Wallet Checker', desc: 'Analyze any Ethereum wallet: P&L, win rate, trade history and more.' },
              { icon: '🔔', title: 'Smart Alerts', desc: 'Get Telegram notifications for whale trades, market moves and LP opportunities.' },
            ].map(({ icon, title, desc }) => (
              <div
                key={title}
                className="rounded-xl p-4"
                style={{
                  background: 'rgba(var(--ink-rgb),0.03)',
                  border: '1px solid rgba(var(--ink-rgb),0.06)',
                }}
              >
                <span className="text-xl">{icon}</span>
                <h3 className="mt-2 text-sm font-semibold text-ink/80">{title}</h3>
                <p className="mt-1 text-xs text-ink/40 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2>Our Mission</h2>
          <p>
            Prediction markets are one of the most powerful tools for information aggregation and price
            discovery. Our mission is to make this ecosystem more transparent, accessible, and data-driven.
          </p>
          <p>
            We believe that showing where liquidity is paid, how deep each book is, and who the best traders
            are helps level the playing field for everyone.
          </p>
        </section>

        <section>
          <h2>Technology</h2>
          <p>
            AlphaBoard is built with modern web technologies for maximum speed and reliability:
          </p>
          <ul>
            <li><strong>Next.js 16</strong> with Turbopack for lightning-fast page loads</li>
            <li><strong>Real-time data</strong> from the public Polymarket and Kalshi APIs and on-chain sources</li>
            <li><strong>Edge-optimized</strong> deployment on Vercel&apos;s global CDN</li>
            <li><strong>Proprietary algorithms</strong> for Smart Score, LP scoring, and trend detection</li>
          </ul>
        </section>

        <section>
          <h2>Important Notice</h2>
          <p>
            AlphaBoard is an <strong>independent project</strong> and is not affiliated with, endorsed by,
            or officially connected to Polymarket or Kalshi. We are an analytics and data visualization tool only;
            we do not facilitate trading, custody funds, or provide financial advice.
          </p>
          <p>
            For more information, please read our{' '}
            <a href="/disclaimer" className="underline text-ink/60 hover:text-ink">Disclaimer</a>,{' '}
            <a href="/terms" className="underline text-ink/60 hover:text-ink">Terms of Service</a>, and{' '}
            <a href="/privacy" className="underline text-ink/60 hover:text-ink">Privacy Policy</a>.
          </p>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Questions, data corrections, partnerships or listing requests: <a href="mailto:contact@alphaboard.xyz" className="underline text-ink/60 hover:text-ink">contact@alphaboard.xyz</a>.
          </p>
        </section>
      </div>
    </article>
  );
}
