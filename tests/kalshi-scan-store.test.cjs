/* Kalshi scans kept warm in KV by the kalshi-warm cron. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createLoader } = require('./helpers/load-ts.cjs');
const store = createLoader()('src/lib/kalshiScanStore.ts');

const now = Date.parse('2026-12-04T15:00:00Z');
const scan = (min, complete = true) => JSON.stringify({ complete, receivedAt: new Date(now - min * 60000).toISOString() });

test('fresh complete KV scans are served, stale or partial ones are not', async () => {
  const get = v => async () => v;
  assert.ok(await store.readFreshScan('k', 35 * 60000, now, get(scan(10))));
  assert.equal(await store.readFreshScan('k', 35 * 60000, now, get(scan(40))), null);
  assert.equal(await store.readFreshScan('k', 35 * 60000, now, get(scan(5, false))), null);
  assert.equal(await store.readFreshScan('k', 35 * 60000, now, get(null)), null);
  assert.equal(await store.readFreshScan('k', 35 * 60000, now, get('not json')), null);
});

test('partial scans are never saved', async () => {
  assert.equal(await store.saveScan('k', { complete: false, receivedAt: new Date().toISOString() }), false);
});

test('readers prefer the KV copy and the cron is scheduled', () => {
  assert.match(fs.readFileSync('src/lib/kalshiTopCache.ts', 'utf8'), /\(await readStoredTop\(\)\) \?\? readKalshiTop\(cachedCompleteScan\)/);
  assert.match(fs.readFileSync('src/lib/kalshiRewardsCache.ts', 'utf8'), /\(await readStoredRewards\(\)\) \?\? readKalshiRewards\(\)/);
  for (const r of ['opportunities', 'rewards']) assert.match(fs.readFileSync(`src/app/api/liquidity/kalshi/${r}/route.ts`, 'utf8'), /readKalshiRewardsWarm\(\)/);
  const crons = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).crons.map(c => c.path);
  assert.ok(crons.includes('/api/cron/kalshi-warm'));
});

test('Kalshi titles drop Markdown emphasis', () => {
  const { plainTitle } = createLoader()('src/lib/kalshi.ts');
  assert.equal(plainTitle('Will average **gas prices** be above $3.46?'), 'Will average gas prices be above $3.46?');
  assert.equal(plainTitle('No markup here'), 'No markup here');
  assert.equal(plainTitle('2 * 3 is **six**'), '2 * 3 is six');
});

test('pools pinned at 1c or 99c are recognised (no room to quote both sides)', () => {
  const { pinnedAtBound } = createLoader()('src/lib/kalshiRewards.ts');
  assert.equal(pinnedAtBound({ yes_bid_dollars: null, yes_ask_dollars: '0.0100' }), true);
  assert.equal(pinnedAtBound({ yes_bid_dollars: '0.9900', yes_ask_dollars: null }), true);
  assert.equal(pinnedAtBound({ yes_bid_dollars: '0.4000', yes_ask_dollars: '0.4200' }), false);
  assert.equal(pinnedAtBound({ yes_bid_dollars: null, yes_ask_dollars: '0.3000' }), false); // one-sided but room to bid
  assert.equal(pinnedAtBound({}), false); // empty book: anyone can quote
  assert.equal(pinnedAtBound(undefined), false);
});
