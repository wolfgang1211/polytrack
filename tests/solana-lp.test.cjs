/* Solana LP scoreboard: pure math (src/lib/solanaLpMath.ts) and CoinGecko onchain parsing (src/lib/coingeckoOnchain.ts).
   Upstream is injected; every fixture is SYNTHETIC. No live API proof here. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoader } = require('./helpers/load-ts.cjs');
const load = createLoader();
const m = load('src/lib/solanaLpMath.ts');
const cg = load('src/lib/coingeckoOnchain.ts');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);
const candle = (t, o, c, v) => ({ t, o, h: Math.max(o, c), l: Math.min(o, c), c, v });

test('impermanent loss: zero at ratio 1, symmetric for x and 1/x, known values', () => {
  assert.equal(m.impermanentLoss(1), 0);
  near(m.impermanentLoss(2), -0.0571909584, 1e-9);
  near(m.impermanentLoss(4), -0.2, 1e-12);
  near(m.impermanentLoss(0.25), m.impermanentLoss(4), 1e-12);
  assert.equal(m.impermanentLoss(0), 0);
  assert.equal(m.impermanentLoss(NaN), 0);
});

test('lpOutcome: fees minus IL decides whether LP beat holding', () => {
  // price doubles (IL -5.72%); liquidity is rebuilt per day from the price path: sqrt(mid / last close)
  const lose = m.lpOutcome([candle(1, 1, 1.5, 1_000_000), candle(2, 1.5, 2, 1_000_000)], 0.25, 1_000_000);
  const turn = 1 / Math.sqrt(1.25 / 2) + 1 / Math.sqrt(1.75 / 2);
  near(lose.turnover, turn);
  near(lose.feeYield, turn * 0.0025);
  near(lose.net, turn * 0.0025 + m.impermanentLoss(2));
  // a coin that fell 75%: the pool was twice as deep when the volume happened, so the yield is half the naive figure
  const crash = m.lpOutcome([candle(1, 4, 4, 1_000_000), candle(2, 4, 1, 0)], 0.25, 1_000_000);
  near(crash.turnover, 0.5);
  assert.equal(lose.beatHold, false);
  // flat price, same volume -> LP wins by the fee yield
  const win = m.lpOutcome([candle(1, 1, 1.02, 1_000_000), candle(2, 1.02, 1, 1_000_000)], 0.25, 1_000_000);
  near(win.il, 0);
  assert.equal(win.beatHold, true);
  assert.deepEqual(win.flags, []);
});

test('lpOutcome: unknown fee tier is never guessed; flags mark weak data', () => {
  const o = m.lpOutcome([candle(1, 1, 1, 5_000_000)], null, 5_000);
  assert.equal(o.feeYield, null);
  assert.equal(o.net, null);
  assert.equal(o.beatHold, null);
  assert.deepEqual(o.flags.sort(), ['fee_unknown', 'short_history', 'thin_liquidity', 'turnover_spike']);
  assert.equal(m.lpOutcome([], 0.25, 1000), null);
  assert.equal(m.lpOutcome([candle(1, 1, 1, 1)], 0.25, 0), null);
});

test('scoreboard: share of pools beating hold, medians, exclusions and segments', () => {
  const mk = (key, net, dex) => ({ key, segment: { dex }, outcome: { days: 7, priceRatio: 1, il: -0.01, feeYield: net == null ? null : net + 0.01, net, beatHold: net == null ? null : net > 0, turnover: 1, flags: [] } });
  const pools = [mk('a', 0.02, 'orca'), mk('b', -0.03, 'orca'), mk('c', 0.01, 'raydium'), mk('d', null, 'raydium')];
  const b = m.scoreboard(pools);
  assert.equal(b.pools, 3);
  assert.equal(b.excluded, 1);
  assert.equal(b.beatHold, 2);
  near(b.beatHoldShare, 2 / 3);
  near(b.medianNet, 0.01);
  const by = m.scoreboardBy(pools, 'dex');
  assert.deepEqual(by.map(g => g.value), ['orca', 'raydium']);
  near(by[0].board.beatHoldShare, 0.5);
  assert.equal(by[1].board.excluded, 1);
  assert.equal(m.scoreboard([]).beatHoldShare, null);
});

test('buckets', () => {
  const now = Date.parse('2026-12-08T00:00:00Z');
  assert.equal(m.ageBucket(now - 3 * 86_400_000, now), '< 7 days');
  assert.equal(m.ageBucket(now - 20 * 86_400_000, now), '7-30 days');
  assert.equal(m.ageBucket(now - 400 * 86_400_000, now), '6+ months');
  assert.equal(m.ageBucket(null, now), 'unknown');
  assert.equal(m.liquidityBucket(10_000), '< $50K');
  assert.equal(m.liquidityBucket(2_000_000), '$1M+');
});

const resource = (extra = {}) => ({
  id: 'solana_POOL1', type: 'pool',
  attributes: {
    address: 'POOL1', name: 'AAA / SOL', pool_created_at: '2026-11-01T00:00:00Z', reserve_in_usd: '120000.5',
    pool_fee_percentage: '0.25', volume_usd: { h24: '300000' }, transactions: { h24: { buys: 10, sells: 15 } }, ...extra,
  },
  relationships: { dex: { data: { id: 'raydium' } }, base_token: { data: { id: 'solana_AAA' } }, quote_token: { data: { id: 'solana_SOL' } } },
});

test('parsePool: numeric strings, relationships, missing fee stays null', () => {
  const p = cg.parsePool(resource());
  assert.deepEqual(
    { a: p.address, d: p.dex, r: p.reserveUsd, v: p.volume24hUsd, t: p.tx24h, f: p.feePct, c: p.createdAtMs },
    { a: 'POOL1', d: 'raydium', r: 120000.5, v: 300000, t: 25, f: 0.25, c: Date.parse('2026-11-01T00:00:00Z') },
  );
  assert.equal(cg.parsePool(resource({ pool_fee_percentage: null })).feePct, null);
  assert.equal(cg.parsePool({ attributes: {} }), null);
});

test('parseOhlcv: rows sorted oldest first, malformed rows dropped', () => {
  const cs = cg.parseOhlcv({ data: { attributes: { ohlcv_list: [[200, 2, 3, 1, 2.5, 50], [100, 1, 2, 1, 2, 40], ['x'], [300, 'bad', 1, 1, 1, 1]] } } });
  assert.deepEqual(cs.map(c => c.t), [100_000, 200_000]);
  assert.equal(cs[1].c, 2.5);
  assert.deepEqual(cg.parseOhlcv({}), []);
});

test('megafilterPath: Solana only, filters mapped to documented parameter names', () => {
  const q = new URLSearchParams(cg.megafilterPath({ page: 3, sort: 'h24_volume_usd_desc', reserveMinUsd: 10000, volume24hMinUsd: 5000, createdHourMin: 168, quoteTokenPreset: 'rwa_stock' }).split('?')[1]);
  assert.equal(q.get('networks'), 'solana');
  assert.equal(q.get('page'), '3');
  assert.equal(q.get('reserve_in_usd_min'), '10000');
  assert.equal(q.get('h24_volume_usd_min'), '5000');
  assert.equal(q.get('pool_created_hour_min'), '168');
  assert.equal(q.get('quote_token_preset'), 'rwa_stock');
});

test('client: no key -> no request and empty result; with key -> header auth, 50 addresses per multi call', async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push({ url, init }); return { ok: true, json: async () => ({ data: [resource()] }) }; };
  const saved = process.env.COINGECKO_API_KEY;
  delete process.env.COINGECKO_API_KEY;
  assert.deepEqual(await cg.megafilter({}, fetcher), []);
  assert.equal(calls.length, 0);
  process.env.COINGECKO_API_KEY = 'SYNTHETIC-KEY';
  try {
    const pools = await cg.poolsMulti(Array.from({ length: 120 }, (_, i) => `P${i}`), fetcher);
    assert.equal(calls.length, 3);
    assert.equal(pools.length, 3);
    assert.equal(calls[0].init.headers['x-cg-pro-api-key'], 'SYNTHETIC-KEY');
    assert.ok(!calls[0].url.includes('SYNTHETIC-KEY'), 'key must not be placed in the URL');
    const failing = async () => ({ ok: false, json: async () => ({}) });
    assert.deepEqual(await cg.poolDailyCandles('POOL1', 7, failing), []);
  } finally {
    if (saved === undefined) delete process.env.COINGECKO_API_KEY; else process.env.COINGECKO_API_KEY = saved;
  }
});

/* ---------- page snapshot + SSR markup (not visual proof) ---------- */
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const page = load('src/lib/solanaLpPage.ts');
const View = load('src/app/solana/SolanaLpView.tsx').default;
const AT = new Date('2026-12-08T00:00:00Z');
const pool = (address, o = {}) => ({
  address, name: `SYN${address} / SOL`, dex: 'pumpswap', createdAtMs: AT.getTime() - 40 * 86_400_000, reserveUsd: 500_000,
  volume24hUsd: 200_000, tx24h: 100, feePct: 0.2, fdvUsd: 5_000_000, quotePriceUsd: 200, baseTokenId: null, quoteTokenId: null, ...o,
});
const flat = v => [candle(1, 1, 1, v), candle(2, 1, 1, v)];
const pump = v => [candle(1, 1, 2, v), candle(2, 2, 4, v)];

test('snapshot: headline covers Raydium only; PumpSwap is a separate note; out-of-scope and abnormal pools left out', () => {
  const ray = (address, o = {}) => pool(address, { dex: 'raydium', feePct: 0.22, ...o });
  const s = page.buildSolanaLpSnapshot([
    { pool: ray('A'), candles: flat(1_000_000) },                                    // no IL, fees 0.88% -> wins
    { pool: ray('B'), candles: pump(1_000_000) },                                    // IL -20% -> loses
    { pool: pool('P'), candles: flat(1_000_000) },                                   // PumpSwap: note only
    { pool: pool('C', { dex: 'orca', feePct: null }), candles: flat(1_000_000) },    // out of scope
    { pool: ray('W', { reserveUsd: 10_000 }), candles: flat(5_000_000) },            // 500x daily turnover: excluded
    { pool: ray('S', { name: 'XX / XX' }), candles: flat(1_000_000) },               // token paired with itself: excluded
    { pool: ray('D', { reserveUsd: 0 }), candles: flat(1) },                         // unusable
  ], AT, { scanned: 7 });
  assert.equal(s.status, 'ok');
  assert.equal(s.primaryDex, 'Raydium AMM v4');
  assert.equal(s.measured, 2);
  assert.equal(s.excluded, 2);
  assert.equal(s.board.pools, 2);
  near(s.board.beatHoldShare, 0.5);
  near(s.winners[0].outcome.net, 4 * 0.0022);
  assert.deepEqual(s.winners.map(r => r.address), ['A']);
  assert.deepEqual(s.losers.map(r => r.address), ['B']);
  const turnB = 2 / Math.sqrt(1.5 / 4) + 2 / Math.sqrt(3 / 4);
  near(s.losers[0].outcome.net, turnB * 0.0022 - 0.2);
  near(s.losers[0].outcome.breakEvenFeePct, (0.2 / turnB) * 100);
  assert.deepEqual(s.secondary.map(x => [x.dex, x.board.pools, x.board.beatHold]), [['PumpSwap', 1, 1]]);
  assert.ok(![...s.winners, ...s.losers].some(r => r.address === 'P'), 'PumpSwap pools stay out of the headline tables');
  assert.equal(page.buildSolanaLpSnapshot([], AT).status, 'unavailable');
  assert.equal(page.buildSolanaLpSnapshot([{ pool: pool('C', { feePct: null }), candles: flat(1) }], AT).status, 'unavailable');
  assert.equal(page.buildSolanaLpSnapshot([{ pool: pool('P'), candles: flat(1_000_000) }], AT).status, 'unavailable', 'no primary-DEX pools -> no headline');
});

test('LP share per DEX: published rates, PumpSwap low market-cap tier, other DEXes out of scope', () => {
  assert.equal(page.lpFeePctFor(pool('A'), 200), 0.2);
  assert.equal(page.lpFeePctFor(pool('A', { fdvUsd: 419 * 200 }), 200), 0.02);
  assert.equal(page.lpFeePctFor(pool('A', { fdvUsd: 421 * 200 }), 200), 0.2);
  assert.equal(page.lpFeePctFor(pool('A', { fdvUsd: null }), 200), 0.2);
  assert.equal(page.lpFeePctFor(pool('A', { fdvUsd: 10 }), null), 0.2);
  assert.equal(page.lpFeePctFor(pool('A', { dex: 'raydium', fdvUsd: 10 }), 200), 0.22);
  assert.equal(page.lpFeePctFor(pool('A', { dex: 'orca' }), 200), null);
  assert.equal(page.lpFeePctFor(pool('A', { dex: 'raydium-clmm' }), 200), null);
});

test('view: Raydium headline, PumpSwap note, attribution and method; unavailable state shows no numbers', () => {
  const ray = (address, o = {}) => pool(address, { dex: 'raydium', feePct: 0.22, ...o });
  const ok = renderToStaticMarkup(React.createElement(View, { snapshot: page.buildSolanaLpSnapshot([
    { pool: ray('A'), candles: flat(1_000_000) }, { pool: ray('B'), candles: pump(1_000_000) }, { pool: pool('P'), candles: flat(1_000_000) },
  ], AT) }));
  assert.match(ok, /data-testid="headline-share">50%</);
  assert.match(ok, /<strong>1 of 2<\/strong>/);
  assert.match(ok, /pools on Raydium \(Standard AMM v4\)/);
  assert.match(ok, /PumpSwap<!-- --> is reported separately|PumpSwap is reported separately/);
  assert.match(ok, /too few pools to draw a conclusion/);
  assert.doesNotMatch(ok, /By DEX/);
  assert.match(ok, /Concentrated-liquidity pools/);
  assert.match(ok, /Data by/);
  assert.match(ok, /Coingecko API/);
  assert.match(ok, /geckoterminal\.com\/solana\/pools\/A/);
  assert.doesNotMatch(ok, /geckoterminal\.com\/solana\/pools\/P"/);
  assert.doesNotMatch(ok, /NaN|undefined/);
  const down = renderToStaticMarkup(React.createElement(View, { snapshot: { status: 'unavailable', generatedAt: AT.toISOString(), reason: 'no_key' } }));
  assert.match(down, /temporarily unavailable/);
  assert.doesNotMatch(down, /headline-share|NaN|undefined/);
  assert.match(down, /Coingecko API/);
});

test('loader: no key -> unavailable without requests; with key -> per-DEX scan, published LP share, candles per pool', async () => {
  const savedPro = process.env.COINGECKO_API_KEY, savedDemo = process.env.COINGECKO_DEMO_API_KEY;
  delete process.env.COINGECKO_API_KEY; delete process.env.COINGECKO_DEMO_API_KEY;
  let n = 0;
  assert.equal((await page.loadSolanaLpSnapshot(async () => { n++; return { ok: true, json: async () => ({}) }; }, AT)).reason, 'no_key');
  assert.equal(n, 0);
  process.env.COINGECKO_DEMO_API_KEY = 'SYNTHETIC-DEMO';
  const res = (address, o = {}) => ({ attributes: { address, name: `SYN${address} / SOL`, reserve_in_usd: '500000', volume_usd: { h24: '100000' }, fdv_usd: '5000000', quote_token_price_usd: '200', pool_fee_percentage: null, ...o } });
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    let body = {};
    if (url.includes('/dexes/pumpswap/pools?page=1&')) body = { data: [res('A'), res('TINY', { reserve_in_usd: '50' }), res('LOW', { fdv_usd: '20000' }), ...Array.from({ length: 150 }, (_, i) => res(`P${i}`))] };
    else if (url.includes('/dexes/raydium/pools?page=1&')) body = { data: [res('R1'), res('R2')] };
    else if (url.includes('/ohlcv/day')) body = { data: { attributes: { ohlcv_list: [[200, 1, 1, 1, 1, 1000000], [100, 1, 1, 1, 1, 1000000]] } } };
    return { ok: true, json: async () => body };
  };
  try {
    const s = await page.loadSolanaLpSnapshot(fetcher, AT);
    assert.equal(s.status, 'ok');
    assert.equal(s.scanned, page.SOLANA_LP_MAX_POOLS.demo);
    assert.equal(s.complete, true);
    const rows = [...s.winners, ...s.losers];
    assert.ok(calls.every(c => c.url.startsWith('https://api.coingecko.com/api/v3/onchain/') && c.init.headers['x-cg-demo-api-key'] === 'SYNTHETIC-DEMO' && !c.url.includes('SYNTHETIC-DEMO')));
    assert.ok(!calls.some(c => c.url.includes('/TINY/')));
    assert.ok(calls.some(c => c.url.includes('/R1/')) && calls.some(c => c.url.includes('/R2/')), 'second DEX is not starved by the pool cap');
    assert.equal(calls.filter(c => c.url.includes('/ohlcv/day')).length, page.SOLANA_LP_MAX_POOLS.demo);
    assert.equal(s.primaryDex, 'Raydium AMM v4');
    assert.deepEqual(s.secondary.map(x => x.dex), ['PumpSwap']);
    assert.ok(rows.every(r => [0.2, 0.22, 0.02].includes(r.feePct)));
    const empty = await page.loadSolanaLpSnapshot(async () => ({ ok: true, json: async () => ({}) }), AT);
    assert.equal(empty.status, 'unavailable');
  } finally {
    if (savedPro === undefined) delete process.env.COINGECKO_API_KEY; else process.env.COINGECKO_API_KEY = savedPro;
    if (savedDemo === undefined) delete process.env.COINGECKO_DEMO_API_KEY; else process.env.COINGECKO_DEMO_API_KEY = savedDemo;
  }
});

test('fee tier: taken from the fee field, else from the fee printed in the pool name, else unknown', () => {
  assert.equal(cg.feeFromName('SOL / USDC 0.04%'), 0.04);
  assert.equal(cg.feeFromName('AAA / SOL 1%'), 1);
  assert.equal(cg.feeFromName('AAA / SOL'), null);
  assert.equal(cg.feeFromName('100% / SOL'), null);
  assert.equal(cg.feeFromName(null), null);
  assert.equal(cg.parsePool(resource({ pool_fee_percentage: null, name: 'AAA / SOL 0.3%' })).feePct, 0.3);
  assert.equal(cg.parsePool(resource({ pool_fee_percentage: '0.25', name: 'AAA / SOL 0.3%' })).feePct, 0.25);
  assert.equal(cg.parsePool(resource({ pool_fee_percentage: null, name: 'AAA / SOL' })).feePct, null);
});
