# AlphaBoard

AlphaBoard ([alphaboard.xyz](https://www.alphaboard.xyz)) is a prediction-market and LP analytics site. This repository holds the whole site; the part entered in the **Long Tail hackathon (Coingecko API x Superteam, Analytics, Data & Media track)** is the **Solana LP Scoreboard** at `/solana`.

## Solana LP Scoreboard

**Question it answers:** did providing liquidity on long-tail Solana pools beat simply holding the same two tokens?

For the most-traded Raydium Standard AMM v4 pools, the page takes the last 7 days of onchain data, compares the trading fees an LP earned with the impermanent loss from price movement, and shows:

- a headline share of pools where LPs came out ahead of holding, with the median result
- the pools where LPs won and lost by the widest margin
- breakdowns by pool age and pool liquidity
- a separate note for PumpSwap, measured the same way; too few of its most-traded pools pass the liquidity filter to be part of the headline
- a method section that states every assumption and limit, including the survivorship bias of the scan

Every screen that shows data carries "Data by Coingecko API". Pools with missing or abnormal data are excluded and counted, never guessed.

### Built during the hackathon (from 1 Dec 2026)

AlphaBoard existed before the hackathon as an LP analytics site for Polymarket and Kalshi. The Solana LP Scoreboard is a new, separate feature built on the `solana-lp` branch from 8 Dec 2026:

| File | What it does |
| --- | --- |
| `src/lib/coingeckoOnchain.ts` | Server-only Coingecko onchain client for the `solana` network (paid or Demo key, request pacing) |
| `src/lib/solanaLpMath.ts` | Fee yield, impermanent loss and LP-vs-hold math, scoreboards and segments |
| `src/lib/solanaLpPage.ts` | Snapshot builder and loader: scan, filters, LP fee schedules, cache |
| `src/app/solana/page.tsx`, `SolanaLpView.tsx` | The `/solana` page (server-rendered, refreshed at most hourly) |
| `tests/solana-lp.test.cjs` | Tests for the math and the snapshot builder |

Nothing else on the site depends on it.

### How Coingecko API is used

All pool data comes from the Coingecko API onchain endpoints:

- `GET /onchain/networks/solana/dexes/{dex}/pools?sort=h24_volume_usd_desc`: the most-traded pools on each DEX (PumpSwap, Raydium), with each pool's liquidity (reserve), 24h volume, FDV, quote token price and creation time
- `GET /onchain/networks/solana/pools/{address}/ohlcv/day`: 7 days of daily OHLCV per pool, used for the price path, the daily volume and impermanent loss

The client works with a paid key (`pro-api.coingecko.com`, header `x-cg-pro-api-key`) or the free Demo key (`api.coingecko.com`, header `x-cg-demo-api-key`). The paid key wins when both are set. Requests are paced to stay inside the plan's per-minute limit, and the finished snapshot is cached, so a visitor never triggers a scan.

### How Solana is used

The product is built on Solana onchain data: it measures what liquidity providers in Solana AMM pools (PumpSwap and Raydium Standard AMM v4) actually earned and lost. The LP share of each trade comes from each protocol's published fee schedule (0.20% on PumpSwap, 0.02% while a coin's market cap is under 420 SOL; 0.22% on Raydium AMM v4), and the PumpSwap tier is read from the coin's market cap in SOL (SOL's price is the median quote price of the SOL-paired pools in the scan). Each pool links to its page on GeckoTerminal for the onchain details.

### Method in short

- **Fees earned:** pool volume over the window × LP fee share ÷ pool liquidity. Each earlier day's liquidity is rebuilt from the price path (in constant-product pools liquidity moves with the square root of price).
- **Impermanent loss:** the constant-product formula on the price change from the window's first open to its last close.
- **LP vs hold:** fees earned plus impermanent loss. Positive means the LP ended ahead of someone who held both tokens.
- **Exclusions:** pools whose average daily volume is more than 50 times their liquidity, and tokens paired with themselves.
- **Coverage:** the most-traded pools on each DEX above $5K liquidity and $5K daily volume. Concentrated-liquidity pools (Orca, Raydium CLMM, Meteora DLMM) are out of scope.

The full method, with its limits, is on the page itself. This is analytics, not financial advice.

### Screenshots

Live page: https://www.alphaboard.xyz/solana (snapshot of 11 Dec 2026).

![Headline: share of Solana pools where LPs beat holding](docs/solana/1-headline.png)

![Where LPs lost: pools where price movement outran fees](docs/solana/2-where-lps-lost.png)

![Who it worked for: results by DEX, pool age and liquidity](docs/solana/3-who-it-worked-for.png)

## Run it locally

Requirements: Node.js 20 or newer and npm.

```bash
git clone https://github.com/wolfgang1211/polytrack.git
cd polytrack
git checkout solana-lp
npm install
cp .env.example .env.local   # then put your own Coingecko key in .env.local
npm run dev
```

Open [http://localhost:3000/solana](http://localhost:3000/solana). The first load runs a full scan, which takes about two minutes on the Demo plan because requests are paced; after that the page is served from the cache.

Without any Coingecko key the page shows "Solana pool data is temporarily unavailable" instead of numbers.

### Tests

```bash
npm test          # node --test, includes tests/solana-lp.test.cjs
npx tsc --noEmit
npm run lint
```

## Environment variables

See `.env.example`. Only one Coingecko key is needed for `/solana`. Never commit a real key; `.env.local` is ignored by git.

## Data attribution

Pool data: [Coingecko API](https://www.coingecko.com/en/api). LP fee schedules: [pump.fun docs](https://pump.fun/docs/fees) and [Raydium docs](https://docs.raydium.io/raydium/protocol/protocol-fees).
