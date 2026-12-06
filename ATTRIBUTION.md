# Attribution

All dashboard data other than the Volatility tab's prices comes from **TickerInside** (<https://tickerinside.com>), published under **CC BY 4.0**. The Volatility tab's prices are supplied by the user (see below).

How it is credited in the product:
- The dashboard footer links to tickerinside.com by name (required by the licence wherever a link is possible).
- Each API response includes a per-file `cite_as` line; quoted figures should carry it, e.g.:

> TickerInside, Invesco QQQ Trust (QQQ), holdings from SEC Form N-PORT for the period ended 2026-06-30, filed 2026-08-28, <https://tickerinside.com/etf/qqq/>, CC BY 4.0

Sources behind the data: issuers' own daily holdings files (iShares, SPDR, Global X and others), SEC EDGAR filings (Form N-PORT, annual reports), and Nasdaq Trader's symbol directory for the fund universe.

Data licence: <https://creativecommons.org/licenses/by/4.0/>
API terms: <https://tickerinside.com/api/sections/terms.md>

## Flow gap-fill (SPDR issuer files)

When TickerInside's flow series lags its own issuer files, the Flows tab fills the missing days for SPDR funds from State Street Global Advisors' daily NAV-history files (ssga.com), via `issuer-flows.json` built by `tools/issuer-flows.mjs`. The file holds raw NAV / shares outstanding / net assets for the last 70 sessions; flows are derived in the page. Note: SSGA's files state they may not be reproduced without SSGA's written consent; check their terms before publishing `issuer-flows.json` publicly.

## Flow gap-fill (iShares, saved locally)

`tools/issuer_data.py collect` saves BlackRock iShares' product-screener NAV and net assets once a day to `data/ishares-daily.json` on the user's own PC; shares outstanding = net assets / NAV. The data belongs to BlackRock and is for personal use: `data/` is git-ignored and must not be published. The optional `ishares-collector/` folder does the same in the cloud and is meant for a **private** GitHub repository only; its workflow refuses to save anything if the repository is not private.

## Volatility prices and methods

The Volatility tab does **not** use TickerInside data. Prices come from daily Yahoo Finance OHLC, either as the published CSVs next to this page (`<TICKER>-ohlc.csv`, e.g. `SOXL-ohlc.csv` / `SOXX-ohlc.csv` / `JPM-ohlc.csv` / `SPY-ohlc.csv`, loaded by the **Load latest prices** button for the tickers typed in the input boxes), a daily OHLC CSV the user picks, or a snapshot produced by `tools/vol_snapshot.py`.

- Published CSVs: daily prices from [Yahoo Finance](https://finance.yahoo.com/quote/SOXL/history/) via its public `v8/finance/chart` endpoint, converted by `tools/yahoo-ohlc-csv.mjs` (`Date,Open,High,Low,Close,Adj Close,Volume`). The prices belong to Yahoo Finance / its exchanges and are included for personal use only; the dashboard credits the source in the tab.

- Estimator formulas: Euan Sinclair, *Volatility Trading* (Garman-Klass, Parkinson, Rogers-Satchell, Yang-Zhang, Hodges-Tompkins, close-to-close, skew, kurtosis).
- Reference implementation mirrored by the browser port and imported by the snapshot builder: [jasonstrimpel/volatility-trading](https://github.com/jasonstrimpel/volatility-trading), **GPL-3.0**. The package is an optional dependency and is not redistributed in this repository; the browser code is an independent implementation of the published formulas.
- `volatility-snapshot-demo.json` is output of that library run over three years of daily JPM and SPY prices fetched from Yahoo Finance via `yfinance` (`auto_adjust=True`, 2023-11-17 → 2026-11-17). The prices belong to their original source; they are included only as a demo and can be regenerated with:

```sh
python tools/vol_snapshot.py --fund JPM --bench SPY --period 3y --repo <repo>
```

The library's own `tests/JPM.csv` is deliberately not used for the demo: its `Close` sits outside `High`/`Low` after the `Adj Close` disagreement in that file, which makes Garman-Klass negative for most windows.

- Browser/CSV price adjustment: when a CSV carries both `Close` and `Adj Close`, Open/High/Low are scaled by `Adj Close / Close` so all four prices share one dividend-adjusted basis. This mirrors yfinance's `auto_adjust=True`, which the snapshot builder uses.

Method parity is enforced, not assumed: `node tools/vol_parity_check.mjs` compares every estimator/window series against the Python library's own output on identical prices.
