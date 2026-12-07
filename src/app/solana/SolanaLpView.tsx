import {
  FLAG_LABEL, formatPctSigned, formatShare, formatUsdCompact, formatUtcMinute, poolUrl,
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
            <th scope="col" className="px-3 py-2 text-right font-medium">Fee tier</th>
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
              <td className="px-3 py-2 text-right text-ink/80">{r.feePct == null ? '—' : `${r.feePct}%`}</td>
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
        {ok && ok.board.beatHoldShare != null ? (
          <>
            <p className="mt-6 text-6xl font-black text-ink sm:text-7xl" data-testid="headline-share">{formatShare(ok.board.beatHoldShare)}</p>
            <p className="mt-3 text-base leading-relaxed text-ink/80">
              Over the last {ok.windowDays} days, a passive LP position earned more than holding the same tokens in{' '}
              <strong>{ok.board.beatHold} of {ok.board.pools}</strong> actively traded Solana pools. The median pool returned{' '}
              <strong style={{ color: netColor(ok.board.medianNet) }}>{formatPctSigned(ok.board.medianNet)}</strong> against holding:{' '}
              {formatPctSigned(ok.board.medianFeeYield)} in fees, {formatPctSigned(ok.board.medianIl)} from impermanent loss.
            </p>
          </>
        ) : ok ? (
          <p className="mt-4 text-base leading-relaxed text-ink/80">
            {ok.measured} pools were scanned, but none reported a fee tier, so no result can be stated without guessing.
          </p>
        ) : (
          <p className="mt-4 text-base leading-relaxed text-ink/80">
            Solana pool data is temporarily unavailable. This page refreshes about every hour; please check back shortly.
          </p>
        )}
        <p className="mt-3 text-xs text-ink/55">
          Last updated: <time dateTime={snapshot.generatedAt}>{formatUtcMinute(snapshot.generatedAt)}</time>
          {ok && <> · {ok.scanned} pools scanned, {ok.board.pools} measured, {ok.board.excluded} excluded (fee tier not reported)</>}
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
          <p className="mb-3 text-sm text-ink/70">Pools where fees outran impermanent loss by the widest margin, last {ok.windowDays} days.</p>
          <PoolTable rows={ok.winners} caption="Solana pools where the LP benchmark beat holding by the most" />
        </section>
      )}

      {ok && ok.losers.length > 0 && (
        <section aria-labelledby="losers-heading" className="mb-10">
          <h2 id="losers-heading" className="mb-1 text-xl font-semibold text-ink">Where LPs lost</h2>
          <p className="mb-3 text-sm text-ink/70">High volume is not the same as profit: in these pools the price move cost LPs more than fees paid.</p>
          <PoolTable rows={ok.losers} caption="Solana pools where the LP benchmark trailed holding by the most" />
        </section>
      )}

      {ok && (
        <section aria-labelledby="segments-heading" className="mb-10">
          <h2 id="segments-heading" className="mb-3 text-xl font-semibold text-ink">Who it worked for</h2>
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
          <li><strong>Fees earned:</strong> pool volume over the window × the pool&apos;s reported fee tier ÷ pool liquidity. Liquidity is taken at its current value, because only the current figure is available.</li>
          <li><strong>Impermanent loss:</strong> the standard constant-product formula applied to the price change from the first open to the last close of the window.</li>
          <li><strong>LP vs hold:</strong> fees earned plus impermanent loss. Positive means the LP ended ahead of someone who simply held both tokens.</li>
          <li><strong>Exclusions:</strong> pools without a reported fee tier are counted as excluded, never estimated. Flags mark thin liquidity, one-day volume spikes and short history.</li>
          <li><strong>Coverage:</strong> the most-traded Solana pools above a minimum liquidity and volume. Past results do not predict future results; this is not financial advice.</li>
        </ul>
        <div className="mt-4"><Attribution /></div>
      </section>
    </article>
  );
}
