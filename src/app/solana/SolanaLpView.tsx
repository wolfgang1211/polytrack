import {
  FLAG_LABEL, formatPctSigned, formatShare, formatTurnover, formatUsdCompact, formatUtcMinute, poolUrl,
  type SegmentRow, type SolanaLpRow, type SolanaLpSnapshot,
} from '@/lib/solanaLpPage';

const border = { border: '1px solid rgba(var(--ink-rgb),0.08)' };
const rowBorder = { borderTop: '1px solid rgba(var(--ink-rgb),0.06)' };
const netColor = (n: number | null) => (n == null ? undefined : n > 0 ? 'var(--success)' : n < 0 ? 'var(--danger)' : undefined);

function Attribution() {
  return (
    <p className="text-xs text-ink/55">
      Data by{' '}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">Coingecko API</a>
      {' '}(Solana onchain pool data). LP fee shares from pump.fun and Raydium documentation.
    </p>
  );
}

function PoolTable({ rows, caption }: { rows: SolanaLpRow[]; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-xl" style={border}>
      <table className="w-full min-w-[720px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-xs uppercase tracking-wider text-ink/55">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Pool</th>
            <th scope="col" className="px-3 py-2 font-medium">DEX</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Liquidity</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Volume / liquidity</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Fees earned</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Impermanent loss</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">LP vs hold</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.address} style={rowBorder}>
              <td className="px-3 py-2">
                <a href={poolUrl(r.address)} target="_blank" rel="noopener noreferrer" className="font-medium text-ink/90 hover:text-ink hover:underline">{r.name}</a>
                {r.outcome.flags.length > 0 && (
                  <span className="ml-2 text-xs" style={{ color: 'var(--warning)' }}>{r.outcome.flags.map(f => FLAG_LABEL[f] ?? f).join(', ')}</span>
                )}
              </td>
              <td className="px-3 py-2 capitalize text-ink/80">{r.dex}</td>
              <td className="px-3 py-2 text-right text-ink/80">{formatUsdCompact(r.reserveUsd)}</td>
              <td className="px-3 py-2 text-right text-ink/80">{formatTurnover(r.outcome.turnover)}</td>
              <td className="px-3 py-2 text-right text-ink/80">{formatPctSigned(r.outcome.feeYield)}</td>
              <td className="px-3 py-2 text-right text-ink/80">{formatPctSigned(r.outcome.il)}</td>
              <td className="px-3 py-2 text-right font-semibold" style={{ color: netColor(r.outcome.net) }}>{formatPctSigned(r.outcome.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SegmentTable({ title, rows }: { title: string; rows: SegmentRow[] }) {
  return (
    <div className="rounded-xl p-4" style={border}>
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wider text-ink/55">
          <tr>
            <th scope="col" className="py-1 font-medium">Group</th>
            <th scope="col" className="py-1 text-right font-medium">Pools</th>
            <th scope="col" className="py-1 text-right font-medium">Beat hold</th>
            <th scope="col" className="py-1 text-right font-medium">Median</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(s => (
            <tr key={s.value} style={rowBorder}>
              <td className="py-1.5 capitalize text-ink/90">{s.value}</td>
              <td className="py-1.5 text-right text-ink/80">{s.board.pools}</td>
              <td className="py-1.5 text-right font-semibold text-ink">{formatShare(s.board.beatHoldShare)}</td>
              <td className="py-1.5 text-right" style={{ color: netColor(s.board.medianNet) }}>{formatPctSigned(s.board.medianNet)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SolanaLpView({ snapshot }: { snapshot: SolanaLpSnapshot }) {
  const ok = snapshot.status === 'ok' ? snapshot : null;
  return (
    <article className="mx-auto max-w-5xl">
      <header className="mb-8">
        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink/55">Solana LP Scoreboard</p>
        <h1 className="mt-2 text-3xl font-bold text-ink sm:text-4xl">Did providing liquidity on Solana beat just holding?</h1>
        {ok ? (
          <>
            <p className="mt-6 text-6xl font-black text-ink sm:text-7xl" data-testid="headline-share">{formatShare(ok.board.beatHoldShare)}</p>
            <p className="mt-3 text-base leading-relaxed text-ink/80">
              Over the last {ok.windowDays} days, liquidity providers came out ahead of simply holding the same tokens in{' '}
              <strong>{ok.board.beatHold} of {ok.board.pools}</strong> long-tail Solana pools on Raydium (Standard AMM v4). The median pool left LPs{' '}
              <strong style={{ color: netColor(ok.board.medianNet) }}>{formatPctSigned(ok.board.medianNet)}</strong> against holding:{' '}
              {formatPctSigned(ok.board.medianFeeYield)} earned in fees, {formatPctSigned(ok.board.medianIl)} lost to price movement.
            </p>
          </>
        ) : (
          <p className="mt-4 text-base leading-relaxed text-ink/80">
            Solana pool data is temporarily unavailable. This page refreshes several times a day; please check back shortly.
          </p>
        )}
        {ok && ok.secondary.map(x => (
          <p key={x.dex} className="mt-3 text-sm text-ink/70">
            {x.dex} is reported separately: only {x.board.pools} of its most-traded pools passed the liquidity and volume filters, and LPs beat holding in {x.board.beatHold} of them. That is too few pools to draw a conclusion, so they are not part of the figure above.
          </p>
        ))}
        <p className="mt-3 text-xs text-ink/55">
          Last updated: <time dateTime={snapshot.generatedAt}>{formatUtcMinute(snapshot.generatedAt)}</time>
          {ok && <> · {ok.scanned} pools scanned across Raydium and PumpSwap, {ok.measured} Raydium pools measured, {ok.excluded} excluded (abnormal or no volume)</>}
        </p>
        {ok && !ok.complete && (
          <p role="status" className="mt-3 rounded-lg px-3 py-2 text-xs" style={{ border: '1px solid rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.06)', color: 'var(--warning)' }}>
            Partial data: part of the pool scan could not be loaded in this refresh, so fewer pools are covered than usual.
          </p>
        )}
        <div className="mt-3"><Attribution /></div>
      </header>

      {ok && ok.winners.length > 0 && (
        <section aria-labelledby="winners-heading" className="mb-10">
          <h2 id="winners-heading" className="mb-1 text-xl font-semibold text-ink">Where LPs won</h2>
          <p className="mb-3 text-sm text-ink/70">Pools where trading fees outran the cost of price movement by the widest margin.</p>
          <PoolTable rows={ok.winners} caption="Solana pools where LPs beat holding by the most" />
        </section>
      )}

      {ok && ok.losers.length > 0 && (
        <section aria-labelledby="losers-heading" className="mb-10">
          <h2 id="losers-heading" className="mb-1 text-xl font-semibold text-ink">Where LPs lost</h2>
          <p className="mb-3 text-sm text-ink/70">High volume is not the same as profit: here the price moved so far that fees could not cover the loss.</p>
          <PoolTable rows={ok.losers} caption="Solana pools where LPs trailed holding by the most" />
        </section>
      )}

      {ok && (
        <section aria-labelledby="segments-heading" className="mb-10">
          <h2 id="segments-heading" className="mb-1 text-xl font-semibold text-ink">Who it worked for</h2>
          <p className="mb-3 text-sm text-ink/70">Share of pools where LPs beat holding, and the median result.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <SegmentTable title="By pool age" rows={ok.byAge} />
            <SegmentTable title="By liquidity" rows={ok.bySize} />
          </div>
        </section>
      )}

      <section aria-labelledby="method-heading" className="mb-10">
        <h2 id="method-heading" className="mb-3 text-xl font-semibold text-ink">How this is measured</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink/80">
          <li><strong>Which pools:</strong> Raydium Standard AMM v4 pools, with PumpSwap pools measured the same way and reported in a separate note. Both are constant-product pools where every LP is spread across the whole price range, so the calculation below describes what an LP actually held. Concentrated-liquidity pools (Orca, Raydium CLMM, Meteora DLMM) are not covered.</li>
          <li><strong>Fees earned:</strong> pool volume over the window × the LP share of each trade ÷ pool liquidity. The LP share comes from each protocol&apos;s published schedule: 0.20% on PumpSwap (0.02% while a coin&apos;s market cap is under 420 SOL) and 0.22% on Raydium AMM v4. Only today&apos;s liquidity is available, so each earlier day&apos;s liquidity is rebuilt from the price path (in these pools liquidity moves with the square root of price); deposits and withdrawals during the week are not captured.</li>
          <li><strong>Impermanent loss:</strong> the standard constant-product formula applied to the price change from the first open to the last close of the window.</li>
          <li><strong>LP vs hold:</strong> fees earned plus impermanent loss. Positive means the LP ended ahead of someone who simply held both tokens. It does not say whether either of them made money in dollars.</li>
          <li><strong>Exclusions:</strong> pools whose average daily volume is more than 50 times their liquidity, and tokens paired with themselves, are left out as not organic trading. Flags mark thin liquidity and short history.</li>
          <li><strong>Limits:</strong> PumpSwap pools created outside the launchpad pay LPs 0.25% and cannot be told apart in the data, so their fees are slightly understated. The market-cap tier is read at the time of the scan.</li>
          <li><strong>Survivorship:</strong> the scan takes the pools that are most traded today. Pools that collapsed earlier in the week have dropped off that list, so the share of pools where LPs won is likely overstated. Pools younger than the window are measured from their first day and flagged as short history.</li>
          <li><strong>Coverage:</strong> the most-traded pools on each DEX, above $5K liquidity and $5K daily volume. Most of PumpSwap&apos;s most-traded pools hold under $5K, which is why so few of them appear. Past results do not predict future results; this is not financial advice.</li>
        </ul>
        <div className="mt-4"><Attribution /></div>
      </section>
    </article>
  );
}
