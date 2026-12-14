# SolPulse Atlas — Solana Ecosystem Momentum & Liquidity Analytics

![SolPulse Atlas logo](assets/logo.png)

A live analytics dashboard for the Solana ecosystem: **what is moving, how
broad the move is, and where the liquidity sits** — built for the Superteam
Long Tail **Analytics, Data & Media** track.

- **Momentum map** — every tracked token as a bubble (7d change →, 24h change ↑,
  size = 24h volume), split into Leading / Cooling / Rebounding / Lagging quadrants
- **Breadth KPIs** — % of tokens green in 24h, median 24h/7d change, combined
  volume, and how concentrated volume is in the top 5 tokens
- **Transparent momentum score (0–100)** per token with an itemised breakdown:
  1h trend 15 · 24h trend 30 · 7d trend 30 · liquidity turnover (volume/market
  cap, log scale) 15 · stability from 7d sparkline volatility 10
- **Token table** — search, stablecoin filter, sorting, click-through detail with
  7-day sparkline and full score breakdown, **CSV export** for further analysis
- **Solana network pulse** — live non-vote TPS, slot and epoch progress from
  read-only mainnet JSON-RPC, so market moves can be read next to real chain usage

This is deliberately different from a per-token safety checker: SolPulse Atlas
is ecosystem-level data/media analytics, not a pre-swap check. No wallet
connection, no signing, and no seed phrase is ever requested. It is analytics,
not financial advice.

## Live demo

<!-- TODO (owner): replace with the deployed URL after GitHub Pages is enabled -->
**Demo:** _add deployed URL here_

## Run locally

No build step, no dependencies:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Tests (Node, no install needed):

```bash
node tests/core.test.js
```

## How CoinGecko API is used

CoinGecko is the core market-data source, fetched live in the browser:

| Endpoint | Where it's used |
|---|---|
| `GET /coins/markets?category=solana-ecosystem&sparkline=true&price_change_percentage=1h,24h,7d` | The whole dashboard: top 100 Solana-ecosystem tokens by 24h volume with price, 1h/24h/7d change, market cap, volume and 7-day sparkline (volatility + detail chart). |

The app runs **keyless** against CoinGecko's public API. Rate limits (HTTP 429)
and other errors are shown to the user verbatim; affected panels say
"unavailable" instead of inventing numbers. `config.example.js` documents an
optional Demo API key / dedicated RPC for higher limits — never commit a real key.

**Attribution:** Market data by [CoinGecko](https://www.coingecko.com) — shown
in the app footer and here, per CoinGecko API terms.

## Solana integration

Read-only JSON-RPC against Solana mainnet (no wallet, no signing):

- `getRecentPerformanceSamples` — average non-vote TPS
- `getSlot` — current slot
- `getEpochInfo` — epoch and epoch progress

If the RPC fails, only the network panel degrades; market analytics keep working.

## Methodology & limits

- Universe = CoinGecko's `solana-ecosystem` category (top 100 by 24h volume).
  Category membership is CoinGecko's call and includes some cross-chain tokens
  that also trade on Solana; the dashboard does not claim they are Solana-native.
- Stablecoins are hidden by default (toggle in the UI) because they flatten
  every momentum signal; breadth/KPIs recompute from the filtered set.
- Momentum-map axes are clipped at roughly the 3rd/97th percentile so outliers
  don't flatten the map; clipped points are counted in a note under the map and
  exact values stay in the table/CSV.
- Volatility = standard deviation of hourly log returns from the 7d sparkline.
- Missing inputs score 0 and are labelled "unavailable" in the breakdown —
  never imputed.

## Project structure

```
index.html          single-page dashboard shell
styles.css          styling
app.js              CoinGecko + Solana RPC calls, rendering, CSV export
core.js             pure analytics logic (score, breadth, volatility, CSV, TPS)
config.example.js   optional API key / RPC config template
assets/logo.svg     project logo (vector)
assets/logo.png     project logo (1024×1024, for submission forms)
tests/core.test.js  Node unit tests, no dependencies
```

## Roadmap

- Historical breadth snapshots (needs a small backend/cron) to chart regime shifts
- Per-token DEX liquidity depth alongside CoinGecko volume
- Shareable quadrant snapshots for social/media use
- Alerts when breadth crosses regime thresholds

## License

MIT
