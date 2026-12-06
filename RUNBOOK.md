# Runbook — ETF Flow & Overlap Dashboard

Quick reference for running, testing, refreshing and deploying the dashboard.
Everything is browser-only: no install, no API key, no backend.

## Live links

- **Dashboard:** https://yestertommorrow-a11y.github.io/etf-flow-overlap-dashboard/
- **Volatility tab directly:** https://yestertommorrow-a11y.github.io/etf-flow-overlap-dashboard/#tab-vol
- **GitHub repo:** https://github.com/yestertommorrow-a11y/etf-flow-overlap-dashboard
- **Refresh workflow (manual run):** https://github.com/yestertommorrow-a11y/etf-flow-overlap-dashboard/actions/workflows/refresh-ohlc.yml
- **Data publisher status:** https://tickerinside.com/status/
- **Manual OHLC source (Yahoo Finance):** https://finance.yahoo.com/quote/SOXL/history/

## Run locally (recommended: no GitHub, no Vercel, no accounts)

Double-click **`start.bat`**. It needs only Python 3.9+ (free, python.org;
standard library only, nothing to `pip install`). It starts `tools/serve.py` and
opens **http://127.0.0.1:8765/**. Close the window to stop it. The same from a
terminal:

```powershell
python tools/serve.py --open            # --port 8766 if 8765 is busy
```

What the local server adds over a plain static host:
- **Any ticker in the Volatility tab:** `/<TICKER>-ohlc.csv` is fetched from Yahoo on
  request, not only the four published CSVs.
- **Fresh flow gap-fill:** `/issuer-flows.json` is rebuilt every 6 h from SPDR's
  NAV-history files (about 20 s) plus the iShares days saved on this PC. The previous
  copy is served while it rebuilds.
- **iShares flows, saved daily:** iShares publishes only today's NAV and net assets
  (one request covers all ~530 funds) and no history. While it runs, the server saves
  them every 6 h to `data/ishares-daily.json`, and flows start from the second saved
  day.
  - Until TickerInside publishes days that overlap those saved files, the page marks
    the iShares days **not yet checked**. TickerInside's flows have been stalled since
    2026-11-11. After that, the usual timing check applies.
- `cache/` is safe to delete. **`data/` is not:** it can't be downloaded again, so back
  it up.
- If Yahoo or an issuer is down, the last good copy is served.
- It listens on 127.0.0.1 only. Yahoo and issuer data is for personal use, so don't
  expose it on a network.

To save iShares days even when the dashboard isn't open, have Windows run
`collect.bat` on weekday evenings. Run this once in PowerShell, from this folder:

```powershell
schtasks /Create /TN "ETF dashboard iShares" /SC WEEKLY /D MON,TUE,WED,THU,FRI /ST 23:30 /TR ('"' + (Resolve-Path .\collect.bat) + '"')
```

Results go to `data/collect.log`. To remove the task:
`schtasks /Delete /TN "ETF dashboard iShares"`.

**Without leaving the PC on: the private cloud saver.** `ishares-collector/` is a
small self-contained repository that GitHub runs for you every weekday evening and
commits the day's iShares numbers to. Its `README.md` has the one-time setup (create
a **private** repository, upload the folder, run it once). Then, every week or two,
download its `data/ishares-daily.json` and merge it:

```powershell
python tools/issuer_data.py merge "$env:USERPROFILE\Downloads\ishares-daily.json"
```

The merge treats the file as untrusted data (strict format, number and ticker checks,
jump and disagreement checks, your own days always win, backup in `data/backup/`, and
`--allow-jumps` for real events such as splits). Both savers can run together; the merge
combines them. Run the tests with `python tools/test_issuer_data.py`.

With the local server, the scheduled GitHub workflow below is optional. It still
uses the Node scripts `tools/yahoo-ohlc-csv.mjs` and `tools/issuer-flows.mjs`, which
`tools/issuer_data.py` ports to Python. A plain `python -m http.server 8765` also
works, but then only the published files are available.

## Files

| Purpose | File |
|---|---|
| The dashboard (single HTML file) | `index.html` |
| Published daily prices for the one-click button | `SOXL-ohlc.csv`, `SOXX-ohlc.csv`, `JPM-ohlc.csv`, `SPY-ohlc.csv` |
| Demo snapshot (JPM vs SPY, Python-library output) | `volatility-snapshot-demo.json` |
| Local server + launcher (on-demand Yahoo / SPDR / iShares) | `start.bat`, `tools/serve.py`, `tools/issuer_data.py` → `cache/`, `data/` |
| Private cloud saver for iShares days (upload as its own private repo) | `ishares-collector/` (`collect.py`, `.github/workflows/collect.yml`, `README.md`) |
| iShares / SPDR saver tests | `tools/test_issuer_data.py` |
| Fetch/refresh daily OHLC from Yahoo, no key | `tools/yahoo-ohlc-csv.mjs` |
| SPDR shares outstanding for the flow gap-fill | `tools/issuer-flows.mjs` → `issuer-flows.json` |
| Python-library snapshot builder | `tools/vol_snapshot.py` |
| Volatility tests | `tools/vol_smoke_test.mjs`, `tools/vol_render_test.mjs`, `tools/vol_parity_check.mjs` |
| Scheduled CSV refresh | `.github/workflows/refresh-ohlc.yml` |
| Data sources / credits | `README.md`, `ATTRIBUTION.md` |

## Tests

```powershell
cd C:\Projects\fintools\etf-dashboard
node tools/vol_smoke_test.mjs      # parsing, formulas, snapshots
node tools/vol_render_test.mjs     # DOM-stub render + button paths
node tools/vol_parity_check.mjs    # browser JS vs Python library
```

Last known results: 40/40, 30/30 and 32 series with 0 failures
(tolerance 0.00005). These three need Node, which is no longer installed on this PC.

**Feature tests (no Node needed, run in the browser).** Start the local server
(`start.bat`), then open **http://127.0.0.1:8765/tests/run.html**. The top line reads
`SCORE <passed> FAIL <failed> ERR <page errors> TESTS <total>`; everything should pass with
FAIL 0 and ERR 0. The tests live in `tests/features.js`. They load the real page in a frame,
check its calculations against hand-worked values, and check the rendered cards. They use the
published CSVs and the demo snapshot. For TickerInside they use made-up data, so they don't
depend on anything outside this PC except what the local server already serves.
`window.ETF` (read-only helper functions) is how they reach the page.

The 5 Dec 2026 features were built with an "autoresearch" keep-or-revert loop: every experiment
had to raise the score with zero failures. The experiment log is
`autoresearch/dec5/results.tsv`, notes are in `autoresearch/dec5/NOTES.md`, and the method is
in the user skill `dashboard-autoresearch`.

## Refresh the published OHLC CSVs

```powershell
cd C:\Projects\fintools\etf-dashboard
node tools/yahoo-ohlc-csv.mjs SOXL SOXL-ohlc.csv
node tools/yahoo-ohlc-csv.mjs SOXX SOXX-ohlc.csv
node tools/yahoo-ohlc-csv.mjs JPM JPM-ohlc.csv
node tools/yahoo-ohlc-csv.mjs SPY SPY-ohlc.csv
node tools/issuer-flows.mjs issuer-flows.json   # SPDR flow gap-fill, ~20 s
```

The helper reads Yahoo's public `v8/finance/chart` JSON (no key, no login) and
writes `Date,Open,High,Low,Close,Adj Close,Volume`. The free workflow refreshes
the files at 03:30 UTC Tue–Sat and can be triggered manually from the Actions
tab linked above. For another ticker, generate `<TICKER>-ohlc.csv`, commit it,
add a line to the workflow — the Volatility button picks it up as soon as you
type that ticker (optionally add it to `VOL_PUBLISHED` in `index.html` so the
"not published" error lists it too).

## Deploy

```powershell
cd C:\Projects\fintools\etf-dashboard
git add -A
git commit -m "your message"
git push origin master:main
```

Local branch is `master`; the published branch is `main`. GitHub Pages + CDN
usually show the change in 1–5 minutes. Check `git log -1 --oneline` for the
currently deployed commit.

## Notes / troubleshooting

- **Why publish CSVs instead of fetching Yahoo in the tab?** Yahoo sends no
  `Access-Control-Allow-Origin` header and its CSV download URL requires a
  login, so a browser-only page cannot call it. The CSVs are served from the
  page's own folder and the Volatility button reads whatever ticker you type.
- **Freshness chip:** judges lateness by missed 02:00 UTC weekday build
  deadlines. When flows stall, it names the dates and counts the fund files
  still stuck on that date, using the publisher's own status files only.
- **Known publisher state (as of 2026-11-21):** nightly builds, prices and
  holdings were current, but the flow series had been frozen since
  2026-11-11 with 78 of 476 fund files ending on that date. This is upstream,
  not a dashboard bug; re-check the publisher status before assuming it still
  applies.
- **Do not commit** `.opencode/` (local editor config) or
  `single-file-etf-dashboard-data-sources.json` (unreferenced scratch file).
- Never redirect `git show` through PowerShell into `index.html` — it has
  corrupted the file's encoding before. Use `git checkout <commit> -- <path>`.
