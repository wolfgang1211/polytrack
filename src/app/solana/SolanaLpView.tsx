import {
  FLAG_LABEL, formatFeeTier, formatPctSigned, formatShare, formatTurnover, formatUsdCompact, formatUtcMinute, poolUrl,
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
      {' '}(Solana onchain pool data).
    </p>
  );
}

function PoolTable({ rows, caption, refFee }: { rows: SolanaLpRow[]; caption: string; refFee: string }) {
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
            <th scope="col" className="px-3 py-2 text-right font-medium">Impermanent loss</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Break-even fee</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">LP vs hold at {refFee}</th>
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
              <td className="px-3 py-2 text-right text-ink/80">{formatPctSigned(r.outcome.il)}</td>
              <td className="px-3 py-2 text-right font-semibold text-ink">{formatFeeTier(r.outcome.breakEvenFeePct)}</td>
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
  const refFee = formatFeeTier(ok?.referenceFeePct ?? 0.25);
  return (
    <article className="mx-auto max-w-5xl">
      <header className="mb-8">
        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink/55">Solana LP Scoreboard</p>
        <h1 className="mt-2 text-3xl font-bold text-ink sm:text-4xl">Did providing liquidity on Solana beat just holding?</h1>
        {ok ? (
          <>
            <p className="mt-6 text-6xl font-black text-ink sm:text-7xl" data-testid="headline-share">{formatShare(ok.board.beatHoldShare)}</p>
            <p className="mt-3 text-base leading-relaxed text-ink/80">
              Over the last {ok.windowDays} days, a passive LP position charging a {refFee} fee would have beaten holding the same tokens in{' '}
              <strong>{ok.board.beatHold} of {ok.board.pools}</strong> actively traded Solana pools. The median pool needed a{' '}
              <strong>{formatFeeTier(ok.medianBreakEvenFeePct)}</strong> fee just to break even against impermanent loss.
            </p>
          </>
        ) : (
          <p className="mt-4 text-base leading-relaxed text-ink/80">
            Solana pool data is temporarily unavailable. This page refreshes several times a day; please check back shortly.
          </p>
        )}
        <p className="mt-3 text-xs text-ink/55">
          Last updated: <time dateTime={snapshot.generatedAt}>{formatUtcMinute(snapshot.generatedAt)}</time>
          {ok && <> · {ok.scanned} pools scanned, {ok.measured} measured, {ok.excluded} excluded (abnormal or no volume)</>}
        </p>
        {ok && !ok.complete && (
          <p role="status" className="mt-3 rounded-lg px-3 py-2 text-xs" style={{ border: '1px solid rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.06)', color: 'var(--warning)' }}>
            Partial data: part of the pool scan could not be loaded in this refresh, so fewer pools are covered than usual.
          </p>
        )}
        <div className="mt-3"><Attribution /></div>
      </header>

      {ok && (
        <section aria-labelledby="tiers-heading" className="mb-10">
          <h2 id="tiers-heading" className="mb-1 text-xl font-semibold text-ink">It depends on the fee tier</h2>
          <p className="mb-3 text-sm text-ink/70">The same {ok.windowDays} days of trading and price moves, priced at four common fee tiers.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {ok.tiers.map(t => (
              <div key={t.feePct} className="rounded-xl p-4" style={border}>
                <p className="text-xs uppercase tracking-wider text-ink/55">{formatFeeTier(t.feePct)} fee</p>
                <p className="mt-1 text-3xl font-bold text-ink">{formatShare(t.board.beatHoldShare)}</p>
                <p className="mt-1 text-xs text-ink/70">of pools beat holding · median <span style={{ color: netColor(t.board.medianNet) }}>{formatPctSigned(t.board.medianNet)}</span></p>
              </div>
            ))}
          </div>
        </section>
      )}

      {ok && ok.winners.length > 0 && (
        <section aria-labelledby="winners-heading" className="mb-10">
          <h2 id="winners-heading" className="mb-1 text-xl font-semibold text-ink">Easiest pools to come out ahead</h2>
          <p className="mb-3 text-sm text-ink/70">Lots of trading against little price drift: even a small fee would have covered impermanent loss.</p>
          <PoolTable rows={ok.winners} refFee={refFee} caption="Solana pools with the lowest break-even fee" />
        </section>
      )}

      {ok && ok.losers.length > 0 && (
        <section aria-labelledby="losers-heading" className="mb-10">
          <h2 id="losers-heading" className="mb-1 text-xl font-semibold text-ink">Hardest pools to come out ahead</h2>
          <p className="mb-3 text-sm text-ink/70">High volume is not the same as profit: here the price moved so far that only a very high fee would have covered the loss.</p>
          <PoolTable rows={ok.losers} refFee={refFee} caption="Solana pools with the highest break-even fee" />
        </section>
      )}

      {ok && (
        <section aria-labelledby="segments-heading" className="mb-10">
          <h2 id="segments-heading" className="mb-1 text-xl font-semibold text-ink">Who it worked for</h2>
          <p className="mb-3 text-sm text-ink/70">Share of pools beating holding at a {refFee} fee.</p>
          <div className="grid gap-4 md:grid-cols-3">
            <SegmentTable title="By DEX" rows={ok.byDex} />
            <SegmentTable title="By pool age" rows={ok.byAge} />
            <SegmentTable title="By liquidity" rows={ok.bySize} />
          </div>
        </section>
      )}

      <section aria-labelledby="method-heading" className="mb-10">
        <h2 id="method-heading" className="mb-3 text-xl font-semibold text-ink">How this is measured</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink/80">
          <li><strong>Benchmark position:</strong> a passive, full-range LP position held for the whole window. Concentrated or actively managed ranges (CLMM, DLMM) can do better or worse; this page does not model them.</li>
          <li><strong>Why a fee tier is assumed:</strong> the data source does not report a fee tier for the Solana pools scanned, so this page does not claim what LPs actually earned. It shows what the trading and price data alone can prove.</li>
          <li><strong>Volume / liquidity:</strong> pool volume over the window ÷ pool liquidity. Liquidity is taken at its current value, because only the current figure is available.</li>
          <li><strong>Impermanent loss:</strong> the standard constant-product formula applied to the price change from the first open to the last close of the window.</li>
          <li><strong>Break-even fee:</strong> impermanent loss ÷ (volume / liquidity). The fee tier at which fees would exactly offset the loss; a pool charging more than this left LPs ahead of holding.</li>
          <li><strong>LP vs hold at a fee tier:</strong> (volume / liquidity × fee) plus impermanent loss. Positive means the LP ended ahead of someone who simply held both tokens.</li>
          <li><strong>Exclusions:</strong> pools whose daily volume is more than 20 times their liquidity, and tokens paired with themselves, are left out as not organic trading. Flags mark thin liquidity and short history.</li>
          <li><strong>Coverage:</strong> the most-traded Solana pools above a minimum liquidity and volume. Past results do not predict future results; this is not financial advice.</li>
        </ul>
        <div className="mt-4"><Attribution /></div>
      </section>
    </article>
  );
}
