// Feature tests for tests/run.html. Existing assertions are frozen; experiments only append.
// Signature: T(name, async (win, doc, ETF) => { ... })

// ---- baseline (experiment 0): behaviour that already exists ----
T('csvCell quotes commas and defuses formulas', (w, d, E) => {
  eq(E.csvCell('a,b'), '"a,b"'); eq(E.csvCell('=1+1'), "'=1+1"); eq(E.csvCell(-5), '-5'); eq(E.csvCell(null), '');
});
T('sortKey parses money, percent and blanks', (w, d, E) => {
  eq(E.sortKey('$1.5B').n, 1.5e9); eq(E.sortKey('-2.5%').n, -2.5); eq(E.sortKey('—'), null); eq(E.sortKey('2026-01-02').s, '2026-01-02');
});
T('pearson of a line is 1 and of its mirror is -1', (w, d, E) => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  near(E.pearson(x, x.map(v => 2 * v)), 1, 1e-12); near(E.pearson(x, x.map(v => -v)), -1, 1e-12);
  ok(Number.isNaN(E.pearson([1, 2, 3], [1, 2, 3])), 'fewer than 10 points gives NaN');
});
T('vStd/vQuantile match hand values', (w, d, E) => {
  near(E.vStd([2, 4, 4, 4, 5, 5, 7, 9]), 2.138089935299395, 1e-12); near(E.vQuantile([1, 2, 3, 4, 5], 0.5), 3, 1e-12);
});
T('parseOhlc reads the published SOXL CSV', async (w, d, E) => {
  const txt = await (await fetch('../SOXL-ohlc.csv')).text(); const rows = E.parseOhlc(txt, 'SOXL');
  ok(rows.length > 200, 'rows ' + rows.length); ok(rows[0].d < rows[rows.length - 1].d, 'ascending'); ok(rows.every(r => r.c > 0), 'positive closes');
});
T('computeVol Raw equals sd*sqrt(252) on a known series', (w, d, E) => {
  const c = [100, 101, 99, 102, 100, 103]; const rows = c.map((x, i) => ({ d: '2026-01-0' + (i + 1), o: x, h: x, l: x, c: x }));
  const lr = c.slice(1).map((x, i) => Math.log(x / c[i])); const out = E.computeVol(rows, 'Raw', 5);
  near(out[5], E.vStd(lr) * Math.sqrt(252), 1e-12);
});
T('squarify fills the whole area', (w, d, E) => {
  const r = E.squarify([{ v: 6 }, { v: 3 }, { v: 1 }], 0, 0, 100, 50); near(r.reduce((q, x) => q + x.w * x.h, 0), 5000, 1e-6);
});
T('Volatility tab renders the demo snapshot', async (w, d) => {
  await until(() => d.querySelector('#volOut .card')); ok(!d.getElementById('tab-vol').hidden, 'vol tab visible');
});

// ---- exp 1: drawdown ----
T('drawdownSeries: hand-checked max drawdown, dates and recovery', (w, d, E) => {
  const c = [100, 120, 90, 60, 100, 130, 117];
  const rows = c.map((x, i) => ({ d: '2026-01-' + String(i + 1).padStart(2, '0'), c: x }));
  const D = E.drawdownSeries(rows);
  near(D.maxDD, -0.5, 1e-12); eq(D.peak, '2026-01-02'); eq(D.trough, '2026-01-04'); eq(D.recovered, '2026-01-06'); near(D.current, -0.1, 1e-12);
});
T('drawdownSeries: never-recovered and rising-only edges', (w, d, E) => {
  const D = E.drawdownSeries([{ d: 'a', c: 10 }, { d: 'b', c: 5 }, { d: 'c', c: 6 }]); eq(D.recovered, null); near(D.maxDD, -0.5);
  const U = E.drawdownSeries([{ d: 'a', c: 1 }, { d: 'b', c: 2 }]); eq(U.maxDD, 0); eq(U.trough, null);
});
T('Volatility tab shows a Drawdown card with a chart', async (w, d) => {
  const c = await until(() => d.getElementById('volDD')); ok(c.querySelector('svg'), 'chart'); ok(/Max drawdown/.test(c.textContent) && /-\d/.test(c.textContent), 'value');
});

// ---- exp 2: return & risk summary ----
T('returnStats: hand-checked total, CAGR, up days, best/worst', (w, d, E) => {
  const rows = [{ d: '2025-01-01', c: 100 }, { d: '2025-07-02', c: 110 }, { d: '2026-01-01', c: 121 }, { d: '2026-01-02', c: 108.9 }];
  const R = E.returnStats(rows);
  near(R.total, 0.089, 1e-12); near(R.best, 0.1, 1e-12); near(R.worst, -0.1, 1e-12); near(R.up, 2 / 3, 1e-12);
  near(R.cagr, Math.pow(1.089, 365.25 / 366) - 1, 1e-12);
});
T('returnStats: Sharpe/Sortino/VaR definitions and short input', (w, d, E) => {
  const c = [100, 102, 101, 104, 103, 107, 105, 110]; const rows = c.map((x, i) => ({ d: '2026-02-0' + (i + 1), c: x }));
  const r = c.slice(1).map((x, i) => x / c[i] - 1); const R = E.returnStats(rows);
  near(R.sharpe, E.vMean(r) / E.vStd(r) * Math.sqrt(252), 1e-12); near(R.var95, -E.vQuantile(r, 0.05), 1e-12);
  ok(R.cvar95 >= R.var95, 'CVaR at least VaR'); ok(R.sortino > R.sharpe, 'few small losses: Sortino > Sharpe');
  eq(E.returnStats([{ d: 'a', c: 1 }, { d: 'b', c: 2 }]), null);
});
T('Volatility tab shows a Return & risk card with nine figures', async (w, d) => {
  const c = await until(() => d.getElementById('volRisk')); eq(c.querySelectorAll('.overlap-big').length, 9); ok(/CAGR/.test(c.textContent) && /%/.test(c.textContent));
});

// ---- exp 3: fund vs benchmark returns ----
T('relativeStats: a 2x copy has beta 2, corr 1, capture 200%', (w, d, E) => {
  const b = [100], f = [100]; for (let i = 1; i < 40; i++) { const r = Math.sin(i) / 50; b.push(b[i - 1] * (1 + r)); f.push(f[i - 1] * (1 + 2 * r)); }
  const day = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const R = E.relativeStats(f.map((c, i) => ({ d: day(i), c })), b.map((c, i) => ({ d: day(i), c })));
  near(R.beta, 2, 1e-9); near(R.corr, 1, 1e-9); near(R.up, 2, 1e-9); near(R.down, 2, 1e-9); eq(R.n, 39);
});
T('relativeStats: identical series has zero tracking error; too few dates gives null', (w, d, E) => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ d: 'd' + String(i).padStart(2, '0'), c: 100 + (i % 3) }));
  const R = E.relativeStats(rows, rows); near(R.te, 0, 1e-12); eq(R.ir, null);
  eq(E.relativeStats(rows.slice(0, 10), rows), null);
});
T('Volatility tab shows the returns comparison card for the demo benchmark', async (w, d) => {
  const c = await until(() => d.getElementById('volRel')); ok(/Beta of daily returns/.test(c.textContent)); ok(/\d\.\d\d/.test(c.textContent), 'beta value');
});

// ---- exp 4: keyboard shortcuts for tabs ----
T('pressing 2 opens the Overlap tab, 7 returns to Volatility', async (w, d) => {
  d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: '2', bubbles: true }));
  ok(!d.getElementById('tab-overlap').hidden, 'overlap visible'); ok(d.getElementById('tab-vol').hidden, 'vol hidden');
  d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: '7', bubbles: true }));
  ok(!d.getElementById('tab-vol').hidden, 'vol visible again');
});
T('digit keys are ignored while typing and with Ctrl', async (w, d) => {
  const inp = d.getElementById('volFund'); inp.dispatchEvent(new w.KeyboardEvent('keydown', { key: '1', bubbles: true }));
  ok(!d.getElementById('tab-vol').hidden, 'typing does not switch');
  d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: '1', ctrlKey: true, bubbles: true }));
  ok(!d.getElementById('tab-vol').hidden, 'ctrl+1 left to the browser');
});
T('each tab advertises its shortcut', (w, d) => {
  const t = [...d.querySelectorAll('.tab')]; eq(t.length, 7); t.forEach((b, i) => eq(b.getAttribute('aria-keyshortcuts'), String(i + 1)));
});

// ---- exp 5: calendar-year returns ----
T('yearlyFromDaily: chains year-end closes and marks partial years', (w, d, E) => {
  const Y = E.yearlyFromDaily([{ d: '2024-03-01', c: 50 }, { d: '2024-12-31', c: 100 }, { d: '2025-06-30', c: 90 }, { d: '2025-12-31', c: 120 }, { d: '2026-03-02', c: 108 }]);
  eq(Y.map(x => x.y).join(), '2024,2025,2026'); near(Y[0].ret, 1, 1e-12); near(Y[1].ret, 0.2, 1e-12); near(Y[2].ret, -0.1, 1e-12);
  eq(Y[0].partial, true); eq(Y[1].partial, false); eq(Y[2].partial, true); eq(Y[2].from, '2025-12-31');
});
T('yearlyFromDaily: empty and single-row input', (w, d, E) => {
  eq(E.yearlyFromDaily([]).length, 0); eq(E.yearlyFromDaily([{ d: '2026-01-02', c: 5 }]).length, 0);
});
T('Volatility tab shows a calendar-year table with a benchmark column', async (w, d) => {
  const c = await until(() => d.getElementById('volYears')); const ths = c.querySelectorAll('th'); eq(ths.length, 4);
  ok(c.querySelectorAll('tbody tr').length >= 2, 'several years'); ok(/Difference/.test(ths[3].textContent));
});

// ---- exp 6: drawdown episodes table ----
T('drawdownEpisodes: splits episodes at new highs, deepest first', (w, d, E) => {
  const c = [100, 90, 100, 120, 60, 80, 130, 125];
  const rows = c.map((x, i) => ({ d: '2026-03-' + String(i + 1).padStart(2, '0'), c: x }));
  const X = E.drawdownEpisodes(rows);
  eq(X.length, 3); near(X[0].depth, -0.5, 1e-12); eq(X[0].peak, '2026-03-04'); eq(X[0].trough, '2026-03-05'); eq(X[0].recovered, '2026-03-07'); eq(X[0].days, 3);
  near(X[1].depth, -0.1, 1e-12); eq(X[1].recovered, '2026-03-03'); eq(X[2].recovered, null); eq(X[2].days, null);
});
T('drawdownEpisodes: k limits the list and a rising series has none', (w, d, E) => {
  const rows = [100, 90, 100, 80, 100, 70, 100].map((x, i) => ({ d: 'd' + i, c: x }));
  eq(E.drawdownEpisodes(rows, 2).length, 2); eq(E.drawdownEpisodes([{ d: 'a', c: 1 }, { d: 'b', c: 2 }]).length, 0);
});
T('Drawdown card lists the worst episodes, worst matching the headline', async (w, d) => {
  const t = await until(() => d.getElementById('volDDTable')); const rows = t.querySelectorAll('tbody tr'); ok(rows.length >= 1 && rows.length <= 5);
  const head = d.querySelector('#volDD .overlap-big').textContent.trim(); eq(rows[0].children[1].textContent.trim(), head);
});

// ---- exp 7: shareable Volatility links ----
T('Volatility inputs are part of the permalink set', (w, d, E) => {
  eq(E.permaKeys.vol.join(), 'volFund,volBench,volEstimator,volWindow');
});
T('#tab-vol?volFund=JPM&volBench=SPY&volWindow=20 loads those prices on open', async () => {
  const f = document.createElement('iframe'); f.style.cssText = 'width:900px;height:300px';
  f.src = '../index.html#tab-vol?volFund=JPM&volBench=SPY&volWindow=20'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF && f.contentWindow.ETF.volState.fund && f.contentWindow.ETF.volState.fund.ticker === 'JPM' && f.contentDocument.querySelector('#volOut .card'), 30000);
    const d2 = f.contentDocument; eq(d2.getElementById('volWindow').value, '20'); eq(f.contentWindow.ETF.volState.bench.ticker, 'SPY'); eq(f.contentWindow.ETF.volState.mode, 'csv');
  } finally { f.remove(); }
});
T('clicking Load latest prices writes the Volatility permalink', async (w, d) => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF && f.contentDocument.querySelector('#volOut .card'), 30000);
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'SPY'; d2.getElementById('volBench').value = '';
    d2.getElementById('volRepo').click();
    await until(() => /volFund=SPY/.test(f.contentWindow.location.hash)); ok(/^#tab-vol\?/.test(f.contentWindow.location.hash));
  } finally { f.remove(); }
});

// ---- exp 8: rolling one-year return ----
T('rollingReturn: n-step ratio with leading nulls', (w, d, E) => {
  const R = E.rollingReturn([10, 11, 12, 15, 9].map((c, i) => ({ d: 'd' + i, c })), 2);
  eq(R.vals[0], null); eq(R.vals[1], null); near(R.vals[2], 0.2, 1e-12); near(R.vals[3], 15 / 11 - 1, 1e-12); near(R.vals[4], -0.25, 1e-12);
});
T('rollingReturn: skips non-positive closes', (w, d, E) => {
  const R = E.rollingReturn([{ d: 'a', c: 10 }, { d: 'b', c: 0 }, { d: 'c', c: 20 }], 1); eq(R.dates.join(), 'a,c'); near(R.vals[1], 1, 1e-12);
});
T('Volatility tab draws the rolling-return chart with fund and benchmark lines', async (w, d) => {
  const c = await until(() => d.getElementById('volRoll')); ok(c.querySelector('svg')); ok(/positive in \d+%/.test(c.textContent)); ok(/vs SPY/.test(c.textContent), 'benchmark named');
});

// ---- exp 9: risk summary CSV ----
T('riskCsv: header, fund metrics and benchmark section for the loaded demo', (w, d, E) => {
  const S = E.volState, txt = E.riskCsv(S), lines = txt.split('\n');
  eq(lines[0], 'section,metric,value'); ok(lines.some(l => l.startsWith(S.fund.ticker + ',max_drawdown,-0.')), 'drawdown row');
  ok(lines.some(l => /,sharpe_rf0,-?\d+\.\d{6}$/.test(l)), 'sharpe row'); ok(lines.some(l => l.startsWith(S.fund.ticker + ' vs ' + S.bench.ticker + ',beta,')), 'bench rows');
});
T('riskCsv: values match the on-screen figures', (w, d, E) => {
  const S = E.volState, R = E.returnStats(S.fund.rows, S.tp), line = E.riskCsv(S).split('\n').find(l => l.includes(',cagr,'));
  near(+line.split(',')[2], R.cagr, 1e-6);
  const shown = d.querySelector('#volRisk').textContent; ok(shown.includes((R.cagr * 100).toFixed(1) + '%'), 'card shows the same CAGR');
});
T('a Download risk summary button sits next to the estimator CSV button', (w, d) => {
  const b = d.getElementById('volRiskCsv'); ok(b && b.tagName === 'BUTTON'); eq(b.previousElementSibling.id, 'volCsv');
});

// ---- exp 10: leveraged-fund compounding gap ----
T('leverageGap: up 10% then down 10% shows volatility drag for 3x', (w, d, E) => {
  const b = [{ d: 'a', c: 100 }, { d: 'b', c: 110 }, { d: 'c', c: 99 }], f = [{ d: 'a', c: 50 }, { d: 'b', c: 65 }, { d: 'c', c: 45.5 }];
  const G = E.leverageGap(f, b, 3);
  near(G.bench, -0.01, 1e-12); near(G.naive, -0.03, 1e-12); near(G.target, 1.3 * 0.7 - 1, 1e-12); near(G.fund, -0.09, 1e-12);
  near(G.gapVsNaive, -0.06, 1e-12); near(G.trackVsTarget, 0, 1e-12);
});
T('leverageGap: needs shared dates and a finite L', (w, d, E) => {
  eq(E.leverageGap([{ d: 'a', c: 1 }], [{ d: 'a', c: 1 }], 3), null); eq(E.leverageGap([{ d: 'a', c: 1 }, { d: 'b', c: 2 }], [{ d: 'x', c: 1 }], 3), null);
  eq(E.leverageGap([{ d: 'a', c: 1 }, { d: 'b', c: 2 }], [{ d: 'a', c: 1 }, { d: 'b', c: 2 }], NaN), null);
});
T('SOXL vs SOXX shows the leveraged-fund table; JPM vs SPY does not', async (w, d) => {
  ok(!d.getElementById('volLev'), 'no table for an unlevered stock');
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=SOXL&volBench=SOXX'; document.body.appendChild(f);
  try { const t = await until(() => f.contentDocument && f.contentDocument.getElementById('volLev'), 30000); ok(/3× daily fund/.test(t.textContent), t.textContent.slice(0, 80)); eq(t.querySelectorAll('tr').length, 6); }
  finally { f.remove(); }
});

// ---- exp 11: per-year tracking for leveraged funds ----
T('leverageGap: per-year tracking annualizes actual / target', (w, d, E) => {
  const b = [{ d: '2024-01-01', c: 100 }, { d: '2026-01-01', c: 100 }], f = [{ d: '2024-01-01', c: 100 }, { d: '2026-01-01', c: 81 }];
  const G = E.leverageGap(f, b, 2); near(G.target, 0, 1e-12); near(G.years, 731 / 365.25, 1e-12);
  near(G.trackPerYear, Math.pow(0.81, 365.25 / 731) - 1, 1e-12); ok(G.trackPerYear > -0.11 && G.trackPerYear < -0.09, 'about -10% a year');
});
T('leverageGap: per-year is null for a same-day range', (w, d, E) => {
  const G = E.leverageGap([{ d: 'x', c: 1 }, { d: 'x', c: 2 }], [{ d: 'x', c: 1 }], 2); ok(G === null || G.trackPerYear === null);
});
T('leveraged table shows the per-year figure in the tracking row', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=SOXL&volBench=SOXX'; document.body.appendChild(f);
  try { const t = await until(() => f.contentDocument && f.contentDocument.getElementById('volLev'), 30000); eq(t.querySelectorAll('tr').length, 6); ok(/[-+]\d+\.\d% per year/.test(t.querySelectorAll('tr')[5].textContent), 'per-year figure in the tracking row'); }
  finally { f.remove(); }
});

// ---- exp 12: data check for price files ----
T('ohlcQuality: finds a gap, a stale run, a split-like jump and a duplicate', (w, d, E) => {
  const c = [['2026-01-02', 100], ['2026-01-05', 101], ['2026-01-05', 101], ['2026-01-20', 102], ['2026-01-21', 102], ['2026-01-22', 102], ['2026-01-23', 102], ['2026-01-26', 51], ['2026-01-27', 52]];
  const Q = E.ohlcQuality(c.map(([dd, x]) => ({ d: dd, c: x })));
  eq(Q.dups, 1); eq(Q.gaps.length, 1); eq(Q.gaps[0].days, 15); eq(Q.stale.length, 1); eq(Q.stale[0].from, '2026-01-20'); eq(Q.stale[0].to, '2026-01-23');
  eq(Q.jumps.length, 1); eq(Q.jumps[0].split, true); eq(Q.clean, false);
});
T('ohlcQuality: a crash that is not a split ratio is not flagged as a split', (w, d, E) => {
  const Q = E.ohlcQuality([{ d: '2026-01-02', c: 100 }, { d: '2026-01-05', c: 45 }]); eq(Q.jumps.length, 1); eq(Q.jumps[0].split, false);
  ok(E.ohlcQuality([{ d: '2026-01-02', c: 100 }, { d: '2026-01-05', c: 101 }]).clean, 'clean series');
});
T('Volatility tab prints the data-check line for the loaded fund', async (w, d, E) => {
  const p = await until(() => d.getElementById('volQC')); ok(p.textContent.includes('Data check for ' + E.volState.fund.ticker)); ok(/sessions|gap|duplicate|stale|jump/.test(p.textContent));
});

// ---- exp 13: monthly summary + seasonality row ----
T('monthlyStats: ignores partial months, finds best/worst and the share positive', (w, d, E) => {
  const cells = new Map([['2025-01', { r: 0.5, partial: true }], ['2025-02', { r: 0.1 }], ['2025-03', { r: -0.2 }], ['2026-02', { r: 0.3 }], ['2026-03', { r: 0.0 }]]);
  const M = E.monthlyStats(cells);
  eq(M.n, 4); near(M.pos, 0.5, 1e-12); eq(M.best.k, '2026-02'); eq(M.worst.k, '2025-03'); near(M.avgUp, 0.2, 1e-12); near(M.avgDown, -0.2, 1e-12);
  near(M.byMonth[1].avg, 0.2, 1e-12); eq(M.byMonth[1].n, 2); eq(M.byMonth[0], null);
});
T('monthlyStats: null when only partial months', (w, d, E) => {
  eq(E.monthlyStats(new Map([['2026-01', { r: 0.1, partial: true }]])), null);
});
T('monthly heatmap shows the summary line and an Avg row for 2+ years of data', async (w, d) => {
  await until(() => d.querySelector('#volOut .monthly-stats'));
  const cardEl = [...d.querySelectorAll('#volOut .card')].find(c => /Monthly returns/.test(c.querySelector('h2').textContent));
  ok(cardEl.querySelector('tfoot th').textContent === 'Avg', 'Avg row'); eq(cardEl.querySelectorAll('tfoot td').length, 13);
  ok(/full months · positive in \d/.test(cardEl.querySelector('.monthly-stats').textContent));
});

// ---- exp 14: print / save as PDF ----
T('a print stylesheet hides tabs, controls and hidden panels', (w, d) => {
  const rules = []; for (const sh of d.styleSheets) { try { for (const r of sh.cssRules) if (r.media && /print/.test(r.media.mediaText)) rules.push(...r.cssRules); } catch (e) {} }
  const txt = rules.map(r => r.cssText).join('\n'); ok(rules.length >= 4, 'print rules ' + rules.length);
  ok(/\.tabs/.test(txt) && /display: none/.test(txt), 'tabs hidden'); ok(/\.panel\[hidden\]/.test(txt), 'hidden panels stay hidden'); ok(/break-inside: avoid/.test(txt), 'cards not split');
});
T('the Print button calls window.print', (w, d) => {
  const orig = w.print; let called = 0; w.print = () => { called++; };
  try { d.getElementById('printBtn').click(); eq(called, 1); } finally { w.print = orig; }
});
T('Print button is labelled and sits in the header', (w, d) => {
  const b = d.getElementById('printBtn'); ok(b && /Print/.test(b.textContent)); ok(b.title.length > 10); eq(b.parentElement.tagName, 'MAIN');
});
T('print rules reset the dark-theme colours to light', (w, d) => {
  const rules = []; for (const sh of d.styleSheets) { try { for (const r of sh.cssRules) if (r.media && /print/.test(r.media.mediaText)) rules.push(...r.cssRules); } catch (e) {} }
  const root = rules.find(r => /data-theme/.test(r.selectorText || '')); ok(root, 'theme reset rule'); eq(root.style.getPropertyValue('--ink').trim(), '#000'); eq(root.style.getPropertyValue('--surface').trim(), '#fff');
});

// ---- exp 15: Correlation tab portfolio mix ----
// offline stub for TickerInside's /batch endpoint: deterministic weekly returns, nothing leaves the PC
function stubBatch(win, funds) {
  const real = win.fetch.bind(win);
  win.fetch = async (url, opt) => {
    if (/tickerinside\.com\/api\/v1\/batch\?funds=/.test(String(url))) return new Response(JSON.stringify({ funds }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (/tickerinside\.com/.test(String(url))) return new Response('{}', { status: 404 });
    return real(url, opt);
  };
}
function weekly(seed, scale, n = 156) { return Array.from({ length: n }, (_, i) => scale * Math.sin(seed * (i + 1) * 1.7 + seed)); }
T('portfolioMix: orthogonal funds with 2x volatility get 2/3 and 1/3, equal risk', (w, d, E) => {
  const a = Array.from({ length: 40 }, (_, i) => (i % 2 ? -1 : 1) * 0.01), b = Array.from({ length: 40 }, (_, i) => (i % 4 < 2 ? 1 : -1) * 0.02);
  const P = E.portfolioMix([a, b]);
  near(P.vols[1] / P.vols[0], 2, 1e-12); near(P.cov[0][1], 0, 1e-15);
  near(P.iv.w[0], 2 / 3, 1e-12); near(P.iv.rc[0], 0.5, 1e-12); near(P.eq.rc[0], 0.2, 1e-12); near(P.eq.rc[1], 0.8, 1e-12);
  ok(P.iv.vol < P.eq.vol, 'inverse-vol mix is calmer here');
});
T('portfolioMix: risk shares sum to 1; too little data gives null', (w, d, E) => {
  const P = E.portfolioMix([weekly(1, 0.02, 60), weekly(2, 0.03, 60), weekly(3, 0.05, 60)]);
  near(P.eq.rc.reduce((q, x) => q + x, 0), 1, 1e-12); near(P.iv.w.reduce((q, x) => q + x, 0), 1, 1e-12);
  eq(E.portfolioMix([[0.1, 0.2]]), null);
});
T('Correlation tab shows the Portfolio mix card (stubbed data, offline)', async () => {
  const f = document.createElement('iframe'); f.style.cssText = 'width:900px;height:300px'; f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' }, CCC: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    const c = await until(() => d2.getElementById('corrMix'));
    eq(c.querySelectorAll('tbody tr').length, 4); ok(/Inverse-vol weight/.test(c.textContent));
  } finally { f.remove(); }
});

// ---- exp 16: rolling beta ----
T('rollingBeta: a 3x copy has beta 3 in every full window', (w, d, E) => {
  const b = [100], f = [100]; for (let i = 1; i < 30; i++) { const r = Math.cos(i * 1.3) / 40; b.push(b[i - 1] * (1 + r)); f.push(f[i - 1] * (1 + 3 * r)); }
  const R = E.rollingBeta(f.map((c, i) => ({ d: 'd' + String(i).padStart(2, '0'), c })), b.map((c, i) => ({ d: 'd' + String(i).padStart(2, '0'), c })), 10);
  eq(R.vals.length, 29); eq(R.vals[8], null); R.vals.slice(9).forEach(v => near(v, 3, 1e-9));
});
T('rollingBeta: matches the full-sample beta when the window is the whole sample', (w, d, E) => {
  const day = i => 'd' + String(i).padStart(2, '0');
  const fr = Array.from({ length: 25 }, (_, i) => ({ d: day(i), c: 100 + 5 * Math.sin(i) + i })), br = Array.from({ length: 25 }, (_, i) => ({ d: day(i), c: 100 + 3 * Math.sin(i * 0.7) + i }));
  const R = E.rollingBeta(fr, br, 24), X = E.relativeStats(fr, br); near(R.vals[23], X.beta, 1e-9);
});
T('returns comparison card draws the rolling beta chart', async (w, d) => {
  const c = await until(() => d.getElementById('volRollBeta')); ok(c.querySelector('svg')); ok(/63-session beta/.test(c.textContent));
});

// ---- exp 17: recently used tickers ----
T('pushRecent: newest first, de-duplicated, upper-cased, invalid dropped, capped', (w, d, E) => {
  eq(E.pushRecent(['SPY', 'QQQ'], ['qqq', 'xlk']).join(), 'XLK,QQQ,SPY');
  eq(E.pushRecent([], ['bad ticker!', '', 'IWM']).join(), 'IWM');
  eq(E.pushRecent(['A', 'B', 'C'], ['D'], 3).join(), 'D,A,B');
});
T('single-ticker boxes offer the recent-tickers list', (w, d) => {
  ['ovA', 'ovB', 'secA', 'secB', 'volFund', 'volBench'].forEach(id => eq(d.getElementById(id).getAttribute('list'), 'recentTickers', id));
  ok(d.getElementById('recentTickers').tagName === 'DATALIST');
});
T('changing a ticker box records it (and the test restores storage)', (w, d) => {
  const key = 'etfdash-recent', saved = w.localStorage.getItem(key), el = d.getElementById('volBench'), old = el.value;
  try {
    w.localStorage.removeItem(key); el.value = 'xlk'; el.dispatchEvent(new w.Event('change'));
    eq(JSON.parse(w.localStorage.getItem(key))[0], 'XLK'); ok([...d.querySelectorAll('#recentTickers option')].some(o => o.value === 'XLK'));
  } finally { el.value = old; if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});

// ---- exp 18: growth of 10,000 ----
T('growthOf: starts both at 10,000 on the first shared date', (w, d, E) => {
  const G = E.growthOf([{ d: 'a', c: 5 }, { d: 'b', c: 10 }, { d: 'c', c: 15 }], [{ d: 'b', c: 200 }, { d: 'c', c: 100 }]);
  eq(G.dates.join(), 'b,c'); eq(G.fund.join(), '10000,15000'); eq(G.bench.join(), '10000,5000');
});
T('growthOf: fund alone without a benchmark; null when too short', (w, d, E) => {
  const G = E.growthOf([{ d: 'a', c: 2 }, { d: 'b', c: 3 }], null); eq(G.bench, null); eq(G.fund[1], 15000);
  eq(E.growthOf([{ d: 'a', c: 2 }], null), null);
});
T('Volatility tab shows Growth of 10,000 with both end values', async (w, d) => {
  const c = await until(() => d.getElementById('volGrowth')); eq(c.querySelectorAll('.overlap-big').length, 2); ok(c.querySelector('svg')); ok(/\d{1,3}(,\d{3})+/.test(c.querySelector('.overlap-big').textContent));
});

// ---- exp 19: jump-to links over the long Volatility results ----
T('Volatility results start with a Jump to bar, one link per card', async (w, d) => {
  const nav = await until(() => d.querySelector('#volOut > nav.card-nav')); eq(d.getElementById('volOut').firstElementChild, nav);
  const cards = d.querySelectorAll('#volOut > .card, #volOut > .grid2 > .card'), links = nav.querySelectorAll('a');
  eq(links.length, cards.length); ok(links.length >= 8, 'many sections');
  links.forEach(a => ok(d.getElementById(a.getAttribute('href').slice(1)), 'target ' + a.getAttribute('href')));
});
T('cardNav keeps existing card ids and skips short pages', (w, d, E) => {
  const box = d.createElement('div'); box.innerHTML = '<div class="card" id="x1"><h2>A</h2></div><div class="card"><h2>B</h2></div>';
  eq(E.cardNav(box, 't'), null);
  box.innerHTML += '<div class="card"><h2>C</h2></div><div class="card"><h2>D</h2></div>';
  const nav = E.cardNav(box, 't'); eq(nav.querySelectorAll('a').length, 4); eq(nav.querySelector('a').getAttribute('href'), '#x1'); eq(box.querySelectorAll('.card')[1].id, 't-sec-2');
});
T('clicking a jump link scrolls instead of changing the page hash', async (w, d) => {
  const nav = d.querySelector('#volOut > nav.card-nav'), before = w.location.hash; nav.querySelectorAll('a')[2].click(); eq(w.location.hash, before);
});

// ---- exp 20: Jump-to bar on Correlation (and Flows) results ----
T('Correlation results get a Jump to bar (stubbed data)', async () => {
  const f = document.createElement('iframe'); f.style.cssText = 'width:900px;height:300px'; f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const nav = await until(() => d2.querySelector('#corrOut > nav.card-nav'));
    ok([...nav.querySelectorAll('a')].some(a => /Portfolio mix/.test(a.textContent)), 'links to the mix card');
    ok([...nav.querySelectorAll('a')].some(a => /Weekly return correlation/.test(a.textContent)), 'links to the matrix');
  } finally { f.remove(); }
});
T('changing the Correlation window re-renders with exactly one Jump to bar', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => d2.getElementById('corrWin')); const sel = d2.getElementById('corrWin'); sel.value = '52'; sel.dispatchEvent(new f.contentWindow.Event('change'));
    await until(() => d2.getElementById('corrWin') && d2.getElementById('corrWin').value === '52'); eq(d2.querySelectorAll('#corrOut nav.card-nav').length, 1);
  } finally { f.remove(); }
});

// ---- exp 21: trailing returns ----
T('trailingReturns: YTD from last close of prior year, 1Y and annualized 3Y', (w, d, E) => {
  const rows = [['2023-06-30', 50], ['2024-12-31', 80], ['2025-06-30', 100], ['2025-12-31', 120], ['2026-05-29', 110], ['2026-06-30', 132]].map(([dd, c]) => ({ d: dd, c }));
  const R = Object.fromEntries(E.trailingReturns(rows).map(x => [x.label, x]));
  near(R.YTD.ret, 0.1, 1e-12); eq(R.YTD.from, '2025-12-31'); near(R['1Y'].ret, 0.32, 1e-12); near(R['1M'].ret, 0.2, 1e-12);
  near(R['3Y'].ret, 132 / 50 - 1, 1e-12); near(R['3Y'].ann, Math.pow(132 / 50, 1 / 3) - 1, 1e-12); eq(R['5Y'].ret, null);
});
T('trailingReturns: uses the close on or before the start date (weekends)', (w, d, E) => {
  const rows = [{ d: '2026-01-30', c: 10 }, { d: '2026-02-27', c: 11 }, { d: '2026-03-02', c: 12 }];   // 1M start 2026-02-02 (Mon) -> 2026-01-30 (Fri)
  const R = E.trailingReturns(rows).find(x => x.label === '1M'); eq(R.from, '2026-01-30'); near(R.ret, 0.2, 1e-12);
});
T('Volatility tab shows the trailing returns table for fund and benchmark', async (w, d) => {
  const c = await until(() => d.getElementById('volTrail')); eq(c.querySelectorAll('thead th').length, 9); eq(c.querySelectorAll('tbody tr').length, 2); ok(/YTD/.test(c.textContent));
});

// ---- exp 22: Fund Browser CSV ----
T('fundsCsv: header, defused/quoted text, blank for missing numbers', (w, d, E) => {
  const t = E.fundsCsv([{ ticker: 'AAA', name: 'Alpha, Inc', category: '=cmd', expense_ratio: 0.09, net_assets: 1.5e9, positions: 500 }, { ticker: 'BBB', name: 'Beta' }]).split('\n');
  eq(t[0], 'ticker,name,category,expense_ratio_pct,net_assets_usd,holdings'); eq(t[1], 'AAA,"Alpha, Inc",\'=cmd,0.09,1500000000,500'); eq(t[2], 'BBB,Beta,,,,'); eq(t.length, 3);
});
T('Fund Browser shows a CSV button above the list (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ as_of: '2026-12-01', total: 2, funds: [{ ticker: 'AAA', name: 'Alpha', net_assets: 2e9 }, { ticker: 'BBB', name: 'Beta', net_assets: 1e9 }] }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const b = await until(() => d2.getElementById('fbCsv')); eq(d2.getElementById('fbOut').firstElementChild, b); ok(/CSV/.test(b.textContent));
  } finally { f.remove(); }
});
T('Fund Browser CSV follows the search filter', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2); let blob = null;
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 2, funds: [{ ticker: 'AAA', name: 'Alpha' }, { ticker: 'BBB', name: 'Beta' }] }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.getElementById('fbCsv')); d2.getElementById('fbSearch').value = 'bbb'; d2.getElementById('fbSearch').dispatchEvent(new w2.Event('input'));
    const orig = w2.URL.createObjectURL; w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; };
    w2.HTMLAnchorElement.prototype.click = function () {};
    d2.getElementById('fbCsv').click(); const txt = await blob.text(); eq(txt.split('\n').length, 2); ok(/^BBB,/.test(txt.split('\n')[1]));
    w2.URL.createObjectURL = orig;
  } finally { f.remove(); }
});

// ---- exp 23: biggest daily moves ----
T('extremeDays: sorts worst and best with the benchmark move the same day', (w, d, E) => {
  const f = [100, 110, 99, 104, 52, 60].map((c, i) => ({ d: 'd' + i, c })), b = [10, 10.5, 10, 10, 9, 9.9].map((c, i) => ({ d: 'd' + i, c }));
  const X = E.extremeDays(f, b, 2);
  eq(X.worst[0].d, 'd4'); near(X.worst[0].ret, -0.5, 1e-12); near(X.worst[0].bench, -0.1, 1e-12); eq(X.worst[1].d, 'd2');
  eq(X.best[0].d, 'd5'); near(X.best[0].ret, 60 / 52 - 1, 1e-12); eq(X.best[1].d, 'd1');
});
T('extremeDays: works without a benchmark and with one row', (w, d, E) => {
  const X = E.extremeDays([{ d: 'a', c: 1 }, { d: 'b', c: 2 }], null); eq(X.best[0].bench, null); eq(E.extremeDays([{ d: 'a', c: 1 }], null).worst.length, 0);
});
T('Volatility tab lists the 10 worst and 10 best days', async (w, d) => {
  const c = await until(() => d.getElementById('volExtremes')); const tb = c.querySelectorAll('tbody'); eq(tb.length, 2); eq(tb[0].children.length, 10); eq(tb[1].children.length, 10);
  ok(/-\d/.test(tb[0].children[0].children[1].textContent), 'worst day negative');
});

// ---- exp 24: lighter chart tooltips on long price files ----
function tipsOf(html, doc) { const box = doc.createElement('div'); box.innerHTML = html; return JSON.parse(box.querySelector('svg').getAttribute('data-charttip')); }
T('volChart: 5,000 sessions keep 1,200 evenly spaced tips incl. first and last', (w, d, E) => {
  const n = 5000, labels = Array.from({ length: n }, (_, i) => 'L' + i), vals = labels.map((_, i) => i);
  const t = tipsOf(E.volChart([{ name: 'S', vals, color: '#000' }], labels), d);
  eq(t.length, 1200); ok(t[0].startsWith('L0\n'), t[0]); ok(t[1199].startsWith('L4999\n')); ok(t[600].startsWith('L' + Math.round(600 * 4999 / 1199) + '\n'), 'middle sample');
});
T('volChart: short series keep one tip per point with the right value', (w, d, E) => {
  const t = tipsOf(E.volChart([{ name: 'S', vals: [1, 2, 3], color: '#000' }], ['a', 'b', 'c'], { fmt: v => 'v' + v }), d);
  eq(t.length, 3); eq(t[2], 'c\nS  v3');
});
T('hovering the right edge of a long chart shows its last date', async (w, d) => {
  const svg = await until(() => d.querySelector('#volGrowth svg')); const r = svg.getBoundingClientRect(), labels = JSON.parse(svg.getAttribute('data-charttip'));
  svg.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: Math.ceil(r.right), clientY: r.top + 5 }));
  const tip = d.getElementById('tiptool'); ok(tip && tip.textContent === labels[labels.length - 1], 'tip ' + (tip && tip.textContent.slice(0, 20)));
});

// ---- exp 25: documentation ----
T("What's new describes the Dec 5 features", (w, d) => {
  const e = d.getElementById('new-dec5'); ok(e, 'entry'); const txt = e.parentElement.textContent;
  ['Drawdown', 'Portfolio mix', 'Print', 'data check', 'compounding gap', 'trailing returns'].forEach(k => ok(txt.includes(k), k));
});
T('RUNBOOK documents the feature tests', async () => {
  const t = await (await fetch('../RUNBOOK.md')).text(); ok(/tests\/run\.html/.test(t), 'run.html'); ok(/SCORE/.test(t), 'score line'); ok(/autoresearch/.test(t), 'results log');
});

// ---- exp 26: thinner long lines, extremes kept ----
T('thinIdx: short series keep every finite point', (w, d, E) => {
  eq(E.thinIdx([1, null, 3, NaN, 5]).join(), '0,2,4');
});
T('thinIdx: 6,000 points drop to at most 2,400 and keep the global min and max', (w, d, E) => {
  const v = Array.from({ length: 6000 }, (_, i) => Math.sin(i / 50) + (i === 4321 ? 9 : 0) - (i === 123 ? 9 : 0));
  const k = E.thinIdx(v); ok(k.length <= 2400 && k.length > 600, 'size ' + k.length); ok(k.includes(4321) && k.includes(123), 'spikes kept');
  ok(k.includes(0) && k.includes(5999), 'ends kept'); ok(k.every((x, i) => !i || x > k[i - 1]), 'sorted, unique');
});
T('a long Volatility chart draws far fewer points but the same range', (w, d, E) => {
  const labels = Array.from({ length: 6000 }, (_, i) => 'L' + i), vals = labels.map((_, i) => i % 97);
  const box = d.createElement('div'); box.innerHTML = E.volChart([{ name: 'S', vals, color: '#000' }], labels);
  const pts = box.querySelector('polyline').getAttribute('points').split(' '); ok(pts.length <= 2400, 'points ' + pts.length);
  ok(/0 to 96/.test(box.textContent), 'legend range from all values');
});

// ---- exp 27: log scale for Growth of 10,000 when values span > 10x ----
T('demo (JPM vs SPY) growth chart stays linear', async (w, d) => {
  const c = await until(() => d.getElementById('volGrowth')); ok(!/Log scale/.test(c.textContent));
});
T('SOXX vs SOXL growth chart switches to log scale; tooltips still show money', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=SOXX&volBench=SOXL'; document.body.appendChild(f);
  try {
    const c = await until(() => f.contentDocument && f.contentDocument.getElementById('volGrowth'), 30000); ok(/Log scale/.test(c.textContent), 'note');
    const svg = c.querySelector('svg'); ok(/log scale/.test(svg.getAttribute('aria-label')));
    const tips = JSON.parse(svg.getAttribute('data-charttip')); ok(/SOXX {2}10,000/.test(tips[0]), tips[0]);
    ok(/\d{3},\d{3}/.test(c.querySelector('.overlap-big').textContent), 'tile shows real value');
  } finally { f.remove(); }
});

// ---- exp 28: Copy link ----
T('shareLink: open tab plus its current inputs', (w, d, E) => {
  ok(!d.getElementById('tab-vol').hidden, 'vol open'); const u = new URL(E.shareLink());
  ok(/^#tab-vol\?/.test(u.hash), u.hash); const q = new URLSearchParams(u.hash.split('?')[1]);
  eq(q.get('volFund'), d.getElementById('volFund').value.trim()); eq(q.get('volWindow'), d.getElementById('volWindow').value);
});
T('Copy link writes the link to the clipboard and confirms', async (w, d, E) => {
  let got = null; const nav = w.navigator, desc = Object.getOwnPropertyDescriptor(nav, 'clipboard');
  Object.defineProperty(nav, 'clipboard', { configurable: true, value: { writeText: async t => { got = t; } } });
  try { d.getElementById('linkBtn').click(); await until(() => got); eq(got, E.shareLink()); await until(() => /Copied/.test(d.getElementById('linkBtn').textContent)); }
  finally { if (desc) Object.defineProperty(nav, 'clipboard', desc); else delete nav.clipboard; }
});
T('Copy link falls back to a prompt when the clipboard is refused', async (w, d, E) => {
  let shown = null; const nav = w.navigator, desc = Object.getOwnPropertyDescriptor(nav, 'clipboard'), op = w.prompt;
  Object.defineProperty(nav, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } }); w.prompt = (m, v) => { shown = v; };
  try { d.getElementById('linkBtn').click(); await until(() => shown); eq(shown, E.shareLink()); }
  finally { w.prompt = op; if (desc) Object.defineProperty(nav, 'clipboard', desc); else delete nav.clipboard; }
});

// ---- exp 29: effective number of holdings (Overlap) ----
T('effectiveN: equal weights give the count; concentration lowers it', (w, d, E) => {
  near(E.effectiveN(new Map([['A', { w: 25 }], ['B', { w: 25 }], ['C', { w: 25 }], ['D', { w: 25 }]])), 4, 1e-12);
  near(E.effectiveN(new Map([['A', { w: 50 }], ['B', { w: 50 }], ['C', { w: 0 }]])), 2, 1e-12);
  near(E.effectiveN(new Map([['A', 90], ['B', 10]])), 1 / (0.81 + 0.01), 1e-12); eq(E.effectiveN(new Map()), 0);
});
T('Overlap cards show the effective number of holdings (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    await until(() => d2.querySelectorAll('#ovOut .effN').length === 2, 20000);
    eq([...d2.querySelectorAll('#ovOut .effN')].map(e => e.textContent).join(), '4,2');
  } finally { f.remove(); }
});

// ---- exp 30: look-through of a two-fund mix (Overlap) ----
T('blendHoldings: 50/50 of two funds, each rescaled to 100%', (w, d, E) => {
  const L = E.blendHoldings(new Map([['X', { w: 30 }], ['Y', { w: 20 }]]), new Map([['X', { w: 50 }], ['Z', { w: 50 }]]), 0.5);
  eq(L.map(x => x.t).join(), 'X,Z,Y'); near(L[0].w, 0.5 * 60 + 0.5 * 50, 1e-9); near(L[1].w, 25, 1e-9); near(L[2].w, 20, 1e-9);
  near(L.reduce((q, x) => q + x.w, 0), 100, 1e-9);
});
T('blendHoldings: 100% in A is just A', (w, d, E) => {
  const L = E.blendHoldings(new Map([['X', 1], ['Y', 3]]), new Map([['Z', 1]]), 1); eq(L.map(x => x.t).join(), 'Y,X'); near(L[0].w, 75, 1e-9);
});
T('Overlap look-through slider updates the mix (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const sl = await until(() => d2.getElementById('ovBlendW'), 20000); eq(d2.querySelectorAll('#ovBlendOut tbody tr').length, 5);
    sl.value = '100'; sl.dispatchEvent(new f.contentWindow.Event('input'));
    eq(d2.getElementById('ovBlendLbl').textContent, '100%'); eq(d2.querySelector('#ovBlendOut .blendN').textContent, '4'); eq(d2.querySelectorAll('#ovBlendOut tbody tr').length, 4);
  } finally { f.remove(); }
});

// ---- exp 31: all estimators side by side ----
T('estimatorTable: six volatility estimators, latest equals computeVol for Raw', (w, d, E) => {
  const S = E.volState, R = E.estimatorTable({ rows: S.fund.rows, est: {} }, 30, 252, false);
  eq(R.length, 6); ok(R.every(r => r.last > 0), 'all positive');
  const raw = E.computeVol(S.fund.rows, 'Raw', 30).filter(v => v != null); near(R.find(r => r.k === 'Raw').last, raw[raw.length - 1], 1e-12);
});
T('estimatorTable: a close-only file lists only close-based estimators', (w, d, E) => {
  const S = E.volState, rows = S.fund.rows.map(r => ({ d: r.d, o: r.c, h: r.c, l: r.c, c: r.c }));
  const R = E.estimatorTable({ rows, est: {} }, 30, 252, true); eq(R.map(r => r.k).join(), 'HodgesTompkins,Raw');
});
T('Volatility tab shows the estimator table with the chosen one in bold', async (w, d) => {
  const c = await until(() => d.getElementById('volEstTable')); eq(c.querySelectorAll('tbody tr').length, 6); ok(/shown above/.test(c.textContent));
});

// ---- exp 32: EWMA volatility ----
T('ewmaVol: constant +-1% log returns converge to 1% daily', (w, d, E) => {
  let c = 100; const rows = [{ d: 'd000', c }]; for (let i = 1; i < 300; i++) { c *= Math.exp(i % 2 ? 0.01 : -0.01); rows.push({ d: 'd' + String(i).padStart(3, '0'), c }); }
  const R = E.ewmaVol(rows, 0.94, 252, 20); near(R.next, 0.01 * Math.sqrt(252), 1e-9); eq(R.vals[20], null); ok(R.vals[21] > 0);
});
T('ewmaVol: one step of the recursion by hand', (w, d, E) => {
  const c = [100, 101, 100, 102]; const rows = c.map((x, i) => ({ d: 'd' + i, c: x })), r = c.map((x, i) => i ? Math.log(x / c[i - 1]) : 0);
  const R = E.ewmaVol(rows, 0.9, 1, 2); const v0 = (r[1] ** 2 + r[2] ** 2) / 2; near(R.vals[3], Math.sqrt(v0), 1e-12); near(R.next, Math.sqrt(0.9 * v0 + 0.1 * r[3] ** 2), 1e-12);
  eq(E.ewmaVol(rows.slice(0, 2), 0.94, 252, 20).next, null);
});
T('Volatility tab shows the EWMA card with a next-session estimate', async (w, d) => {
  const c = await until(() => d.getElementById('volEwma')); ok(/\d+\.\d%/.test(c.querySelector('.overlap-big').textContent)); ok(c.querySelector('svg'));
});

// ---- exp 33: fat tails ----
T('tailStats: symmetric series has zero skew; one crash makes skew negative and adds a 3-s.d. day', (w, d, E) => {
  const mk = rets => { let c = 100; const rows = [{ d: 'd000', c }]; rets.forEach((x, i) => { c *= 1 + x; rows.push({ d: 'd' + String(i + 1).padStart(3, '0'), c }); }); return rows; };
  const sym = Array.from({ length: 100 }, (_, i) => (i % 2 ? 0.01 : -0.01)); const A = E.tailStats(mk(sym)); near(A.skew, 0, 1e-9); eq(A.b3, 0);
  const B = E.tailStats(mk(sym.concat([-0.2]))); ok(B.skew < -3, 'skew ' + B.skew); eq(B.b3, 1); ok(B.exKurt > 10, 'fat tail'); near(B.b3normal, 101 * 0.0026998, 1e-12);
});
T('tailStats: needs 30 returns', (w, d, E) => { eq(E.tailStats([{ d: 'a', c: 1 }, { d: 'b', c: 2 }]), null); });
T('Volatility tab shows the daily-return distribution with tail counts', async (w, d) => {
  const c = await until(() => d.getElementById('volTails')); ok(c.querySelector('svg')); eq(c.querySelectorAll('tbody tr').length, 4); ok(/Excess kurtosis/.test(c.textContent));
});

// ---- exp 34: fold cards by their title ----
T('clicking a card title folds and unfolds it', async (w, d) => {
  const c = await until(() => d.getElementById('volRisk')), h = c.querySelector('header > h2'), key = 'etfdash-folded', saved = w.localStorage.getItem(key);
  try {
    h.click(); ok(c.classList.contains('folded')); eq(w.getComputedStyle(c.querySelector('.body')).display, 'none'); eq(h.getAttribute('aria-expanded'), 'false');
    h.click(); ok(!c.classList.contains('folded')); ok(w.getComputedStyle(c.querySelector('.body')).display !== 'none');
  } finally { if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});
T('card titles are keyboard-focusable and Enter folds', async (w, d) => {
  const c = await until(() => d.getElementById('volDD')), h = c.querySelector('header > h2'), key = 'etfdash-folded', saved = w.localStorage.getItem(key);
  try { eq(h.tabIndex, 0); h.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); ok(c.classList.contains('folded')); h.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); ok(!c.classList.contains('folded')); }
  finally { if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});
T('a folded card stays folded after the tab re-renders', async (w, d) => {
  const key = 'etfdash-folded', saved = w.localStorage.getItem(key);
  try {
    d.querySelector('#volYears > header > h2').click(); const el = d.getElementById('volWindow'), old = el.value; el.value = String(+old + 1); el.dispatchEvent(new w.Event('change'));
    await until(() => d.getElementById('volYears') && d.getElementById('volYears').classList.contains('folded')); el.value = old; el.dispatchEvent(new w.Event('change'));
    await until(() => d.getElementById('volYears')); d.querySelector('#volYears > header > h2').click(); ok(!d.getElementById('volYears').classList.contains('folded'));
  } finally { if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});

// ---- exp 35: stable ids for Volatility cards (folds survive a fund change) ----
T('Volatility cards built by the card helper get stable ids without ticker or estimator names', async (w, d) => {
  await until(() => d.getElementById('vol-volatility-cones')); ok(d.getElementById('vol-monthly-returns'), 'monthly');
  ok(d.getElementById('vol-over-time'), 'estimator chart id drops the estimator name');
  const ids = [...d.querySelectorAll('#volOut .card')].map(c => c.id); eq(new Set(ids).size, ids.length, 'ids unique'); ok(ids.every(Boolean), 'every card has an id');
});
T('benchmark card id does not contain either ticker', async (w, d, E) => {
  const S = E.volState, c = [...d.querySelectorAll('#volOut .card')].find(x => /^vol-vs/.test(x.id)); ok(c, 'vs card');
  ok(!c.id.includes(S.fund.ticker.toLowerCase()) && !c.id.includes(S.bench.ticker.toLowerCase()), c.id);
});

// ---- exp 36: keyboard help ----
T('? opens the keyboard help, Esc closes it', (w, d) => {
  d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: '?', bubbles: true })); const h = d.getElementById('kbdHelp'); ok(h && !h.hidden, 'open');
  ok(/1 – 7/.test(h.textContent) && /fold/.test(h.textContent)); d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ok(h.hidden, 'closed');
});
T('? typed in a text box does not open the help', (w, d) => {
  const el = d.getElementById('volFund'); el.dispatchEvent(new w.KeyboardEvent('keydown', { key: '?', bubbles: true })); const h = d.getElementById('kbdHelp'); ok(!h || h.hidden);
});
T('toggleHelp returns the new state and the help is a labelled dialog', (w, d, E) => {
  eq(E.toggleHelp(true), true); const h = d.getElementById('kbdHelp'); eq(h.getAttribute('role'), 'dialog'); eq(E.toggleHelp(), false); ok(h.hidden);
});

// ---- exp 37: rolling Sharpe ----
T('rollingSharpe: running sums match returnStats on each window', (w, d, E) => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ d: 'd' + String(i).padStart(2, '0'), c: 100 + 8 * Math.sin(i / 3) + i / 2 }));
  const R = E.rollingSharpe(rows, 20, 252); eq(R.vals[19], null);
  [20, 35, 59].forEach(i => near(R.vals[i], E.returnStats(rows.slice(i - 20, i + 1), 252).sharpe, 1e-9));
});
T('rollingSharpe: flat prices give null, not Infinity', (w, d, E) => {
  const R = E.rollingSharpe(Array.from({ length: 30 }, (_, i) => ({ d: 'd' + i, c: 5 })), 10); ok(R.vals.every(v => v === null));
});
T('rolling-return card also draws the rolling Sharpe', async (w, d) => {
  const c = await until(() => d.getElementById('volRollSharpe')); ok(c.querySelector('svg')); ok(/Sharpe/.test(c.textContent));
});

// ---- exp 38: group similar funds in the correlation matrix ----
T('corrOrder: two blocks come out contiguous', (w, d, E) => {
  // funds 0,2 are one family, 1,3 another
  const C = [[1, 0.1, 0.9, 0.2], [0.1, 1, 0.15, 0.95], [0.9, 0.15, 1, 0.1], [0.2, 0.95, 0.1, 1]];
  const o = E.corrOrder(C), pos = i => o.indexOf(i); eq(o.length, 4); eq(Math.abs(pos(0) - pos(2)), 1); eq(Math.abs(pos(1) - pos(3)), 1);
});
T('corrOrder: keeps order for two funds and handles NaN', (w, d, E) => {
  eq(E.corrOrder([[1, 0.5], [0.5, 1]]).join(), '0,1'); eq(E.corrOrder([[1, NaN, 0.2], [NaN, 1, 0.3], [0.2, 0.3, 1]]).length, 3);
});
T('Group similar funds reorders the matrix (stubbed data)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const a = weekly(1, 0.02), b = weekly(2, 0.03), noise = weekly(5, 0.002);
    stubBatch(f.contentWindow, { AAA: { weekly: a, weeks_end: '2026-11-27' }, BBB: { weekly: b, weeks_end: '2026-11-27' }, CCC: { weekly: a.map((x, i) => x + noise[i]), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    const cb = await until(() => d2.getElementById('corrGroup')); cb.checked = true; cb.dispatchEvent(new f.contentWindow.Event('change'));
    await until(() => d2.getElementById('corrGroup') && d2.getElementById('corrGroup').checked);
    const order = [...d2.querySelectorAll('#corrOut table')[0].querySelectorAll('tbody th')].map(th => th.textContent).join();
    ok(order.indexOf('AAA') >= 0 && Math.abs(order.split(',').indexOf('AAA') - order.split(',').indexOf('CCC')) === 1, order);
  } finally { f.remove(); }
});

// ---- exp 39: every control has an accessible name ----
T('every input, select and button on the page has an accessible name', (w, d) => {
  const bad = [...d.querySelectorAll('input:not([type=hidden]), select, textarea, button')].filter(e => {
    if (e.tagName === 'BUTTON') return !e.textContent.trim() && !e.getAttribute('aria-label');
    return !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.id && d.querySelector('label[for="' + e.id + '"]')) || e.closest('label'));
  }).map(e => e.tagName + '#' + e.id);
  eq(bad.join(), '');
});
T('Pre-list dropdowns are linked to their labels', (w, d) => {
  ['preset-flow', 'preset-secs', 'preset-corr', 'preset-chg'].forEach(id => ok(d.querySelector('label[for="' + id + '"]'), id));
});

// ---- exp 40: monthly excess return heatmap ----
T('monthlyExcess: fund minus benchmark on shared months', (w, d, E) => {
  const f = [['2026-01-30', 100], ['2026-02-27', 110], ['2026-03-31', 99]].map(([dd, c]) => ({ d: dd, c })), b = [['2026-01-30', 50], ['2026-02-27', 52], ['2026-03-31', 52]].map(([dd, c]) => ({ d: dd, c }));
  const X = E.monthlyExcess(f, b); near(X.get('2026-02').r, 0.1 - 0.04, 1e-12); near(X.get('2026-03').r, -0.1, 1e-12);
});
T('monthlyExcess: months only one file covers are left out', (w, d, E) => {
  const X = E.monthlyExcess([{ d: '2026-01-30', c: 1 }, { d: '2026-02-27', c: 2 }], [{ d: '2026-02-27', c: 3 }, { d: '2026-03-31', c: 4 }]); ok(!X.has('2026-03') && !X.has('2026-01') || X.size <= 1);
});
T('Volatility tab shows the excess heatmap for the demo benchmark', async (w, d) => {
  const c = await until(() => d.getElementById('vol-monthly-excess-return')); ok(c.querySelector('.heat')); ok(/minus SPY/.test(c.textContent));
});

// ---- exp 41: Calmar and Ulcer index ----
T('drawdownRatios: Calmar and Ulcer by hand', (w, d, E) => {
  const rows = [['2025-01-01', 100], ['2025-07-02', 80], ['2026-01-01', 120]].map(([dd, c]) => ({ d: dd, c }));
  const X = E.drawdownRatios(rows), cagr = Math.pow(1.2, 365.25 / 365) - 1;
  near(X.calmar, cagr / 0.2, 1e-9); near(X.ulcer, Math.sqrt(0.04 / 3), 1e-12);
});
T('drawdownRatios: no drawdown gives null Calmar and zero Ulcer', (w, d, E) => {
  const X = E.drawdownRatios([{ d: '2026-01-01', c: 1 }, { d: '2026-01-02', c: 2 }, { d: '2026-01-05', c: 3 }]); eq(X.calmar, null); eq(X.ulcer, 0);
});
T('Drawdown card shows Calmar and Ulcer tiles', async (w, d) => {
  const c = await until(() => d.getElementById('volCalmar')); ok(/^-?\d+\.\d\d$/.test(c.textContent), c.textContent); ok(/Ulcer index/.test(d.getElementById('volDD').textContent));
});

// ---- exp 42: risk CSV carries the newer figures ----
T('riskCsv includes Calmar, Ulcer, EWMA, tails and trailing returns', (w, d, E) => {
  const t = E.riskCsv(E.volState); ['calmar', 'ulcer_index', 'ewma_vol_next', 'skew_daily', 'excess_kurtosis_daily', 'days_beyond_3sd', 'trailing_YTD', 'trailing_1Y'].forEach(k => ok(t.includes(',' + k + ','), k));
});
T('riskCsv EWMA value matches ewmaVol', (w, d, E) => {
  const S = E.volState, line = E.riskCsv(S).split('\n').find(l => l.includes(',ewma_vol_next,')); near(+line.split(',')[2], E.ewmaVol(S.fund.rows, 0.94, S.tp).next, 1e-6);
});

// ---- exp 43: how unusual is the latest 5-close flow (Flows tab) ----
T('flowZ: z-score and percentile of the last 5-close sum', (w, d, E) => {
  const s = Array.from({ length: 40 }, (_, i) => ({ f: i < 35 ? (i % 2 ? 1 : -1) : 10 }));
  const Z = E.flowZ(s, 5); eq(Z.last, 50); ok(Z.z > 5, 'very unusual ' + Z.z); eq(Z.pct, 1); eq(Z.n, 35);
});
T('flowZ: too little history gives null; nulls are skipped', (w, d, E) => {
  eq(E.flowZ([{ f: 1 }, { f: 2 }], 5), null); ok(E.flowZ(Array.from({ length: 60 }, (_, i) => ({ f: i % 3 ? i : null })), 5), "39 finite values are enough");
});
T('Flows card shows the unusual-flow figure (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10));
    const ser = days.map((dd, i) => [dd, i < 55 ? (i % 2 ? 1e6 : -1e6) : 2e7]);
    w2.fetch = async (url, o) => /etf-flows\/series\.json/.test(String(url)) ? new Response(JSON.stringify({ columns: ['close', 'flow_usd'], series: { ZZZ: ser } }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'ZZZ'; d2.getElementById('flowRun').click();
    const z = await until(() => d2.querySelector('#flowOut .flowZ'), 20000); ok(/\+\d+\.\d s\.d\./.test(z.textContent), z.textContent);
  } finally { f.remove(); }
});

// ---- exp 44: reopen the last-used tab ----
T('opening the page without a link reopens the last-used tab', async (w, d) => {
  const key = 'etfdash-last-tab', saved = w.localStorage.getItem(key);
  const f = document.createElement('iframe'); w.localStorage.setItem(key, 'corr'); f.src = '../index.html'; document.body.appendChild(f);
  try { await until(() => f.contentWindow.ETF && f.contentDocument.getElementById('tab-corr') && !f.contentDocument.getElementById('tab-corr').hidden); ok(f.contentDocument.getElementById('tab-flows').hidden); }
  finally { f.remove(); if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});
T('a link wins over the remembered tab, and a bad stored value is ignored', async (w, d) => {
  const key = 'etfdash-last-tab', saved = w.localStorage.getItem(key);
  const f = document.createElement('iframe'); w.localStorage.setItem(key, 'corr'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF && !f.contentDocument.getElementById('tab-funds').hidden); ok(f.contentDocument.getElementById('tab-corr').hidden);
    w.localStorage.setItem(key, '"><img'); const g = document.createElement('iframe'); g.src = '../index.html'; document.body.appendChild(g);
    await until(() => g.contentWindow.ETF); ok(!g.contentDocument.getElementById('tab-flows').hidden, 'default tab'); g.remove();
  } finally { f.remove(); if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});
T('clicking a tab remembers it', (w, d) => {
  const key = 'etfdash-last-tab', saved = w.localStorage.getItem(key);
  try { d.querySelector('.tab[data-tab="vol"]').click(); eq(w.localStorage.getItem(key), 'vol'); } finally { if (saved == null) w.localStorage.removeItem(key); else w.localStorage.setItem(key, saved); }
});

// ---- exp 45: Fund Browser category filter ----
T('Fund Browser category filter lists categories with counts and filters rows + CSV', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    const funds = [{ ticker: 'AAA', name: 'A', category: 'Equity' }, { ticker: 'BBB', name: 'B', category: 'Bond' }, { ticker: 'CCC', name: 'C', category: 'Equity' }, { ticker: 'DDD', name: 'D' }];
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 4, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.getElementById('fbCsv')); const sel = d2.getElementById('fbCat');
    eq([...sel.options].map(o => o.textContent).join('|'), 'All categories|Equity (2)|Bond (1)|Uncategorised (1)');
    sel.value = 'Equity'; sel.dispatchEvent(new w2.Event('change'));
    await until(() => /2 of 4 funds/.test(d2.getElementById('fbOut').textContent)); eq(d2.getElementById('fbCat').value, 'Equity', 'choice kept after re-render');
  } finally { f.remove(); }
});
T('the category box has a label', (w, d) => { ok(d.querySelector('label[for="fbCat"]')); });

// ---- exp 46: benchmark line in the drawdown chart ----
T('Drawdown chart overlays the benchmark and states its max drawdown', async (w, d) => {
  const c = await until(() => d.getElementById('volDD')); eq(c.querySelectorAll('svg polyline').length, 2); ok(/SPY max drawdown over the shared dates: -\d/.test(d.getElementById('volDDBench').textContent));
});
T('drawdown benchmark figure matches drawdownSeries on shared dates', (w, d, E) => {
  const S = E.volState, fd = new Set(S.fund.rows.filter(r => r.c > 0).map(r => r.d)), sh = S.bench.rows.filter(r => r.c > 0 && fd.has(r.d));
  const want = (E.drawdownSeries(sh).maxDD * 100).toFixed(1) + '%'; ok(d.getElementById('volDDBench').textContent.includes(want), want);
});

// ---- exp 47: download the look-through mix ----
T('Overlap look-through mix downloads as CSV with every name (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const btn = await until(() => d2.getElementById('ovBlendCsv'), 20000); let blob = null, name = '';
    w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; }; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    btn.click(); const lines = (await blob.text()).split('\n');
    eq(lines[0], 'ticker,weight_pct_in_mix,share_AAA,share_BBB'); eq(lines.length, 6); ok(/^X1,37\.5000,/.test(lines[1]), lines[1]); eq(name, 'mix_AAA_50_BBB_50.csv');
  } finally { f.remove(); }
});

// ---- exp 48: portfolio mix CSV ----
T('Correlation portfolio mix downloads as CSV (stubbed data)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const btn = await until(() => d2.getElementById('corrMixCsv')); let blob = null, name = '';
    w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; }; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    btn.click(); const lines = (await blob.text()).split('\n');
    eq(lines.length, 4); ok(lines[0].startsWith('ticker,volatility,equal_weight')); ok(/^AAA,0\.\d+,0\.500000,/.test(lines[1]), lines[1]); ok(lines[3].startsWith('PORTFOLIO,')); eq(name, 'portfolio_mix_AAA_BBB.csv');
  } finally { f.remove(); }
});

// ---- exp 49: active sector bets (Sectors) ----
T('sectorTilts: over/underweights and sector active share', (w, d, E) => {
  const X = E.sectorTilts({ list: [{ w: 60, s: 'Tech' }, { w: 40, s: 'Energy' }] }, { list: [{ w: 30, s: 'Tech' }, { w: 30, s: 'Health' }, { w: 40, s: 'Energy' }] });
  eq(X.over.map(x => x.s).join(), 'Tech'); near(X.over[0].d, 30, 1e-9); eq(X.under.map(x => x.s).join(), 'Health'); near(X.under[0].d, -30, 1e-9); near(X.activeShare, 30, 1e-9);
});
T('sectorTilts: identical funds have zero active share', (w, d, E) => {
  const L = { list: [{ w: 1, s: 'A' }, { w: 3, s: 'B' }] }; const X = E.sectorTilts(L, L); near(X.activeShare, 0, 1e-12); eq(X.over.length + X.under.length, 0);
});
T('Sectors tab shows the active sector bets card (stubbed holdings and sectors)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), sec = { X1: 'Tech', X2: 'Tech', X3: 'Energy', X5: 'Health' };
    const funds = { AAA: { holdings: [['X1', 40], ['X2', 30], ['X3', 30]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } };
    w2.fetch = async (url, o) => { const u = String(url), m = u.match(/\/sec\/([a-z0-9.\-]+)\.json/);
      if (/\/batch\?funds=/.test(u)) return new Response(JSON.stringify({ funds }), { status: 200 });
      if (m) return sec[m[1].toUpperCase()] ? new Response(JSON.stringify({ sector: sec[m[1].toUpperCase()] }), { status: 200 }) : new Response('{}', { status: 404 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const c = await until(() => d2.getElementById('secTilts'), 20000); ok(/sector active share 50\.0%/.test(c.textContent), c.querySelector('.meta').textContent);
    ok(/Energy/.test(c.textContent) && /Health/.test(c.textContent));
  } finally { f.remove(); }
});

// ---- exp 50: data check for the benchmark file too ----
T('the benchmark file gets its own data-check line', async (w, d, E) => {
  const p = await until(() => d.getElementById('volQCB')); ok(p.textContent.includes('Data check for ' + E.volState.bench.ticker)); eq(d.querySelectorAll('#volQC').length, 1);
});
T('without a benchmark there is no second data-check line', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=SPY&volBench='; document.body.appendChild(f);
  try { await until(() => f.contentWindow.ETF && f.contentWindow.ETF.volState.fund && f.contentWindow.ETF.volState.fund.ticker === 'SPY' && f.contentDocument.getElementById('volQC'), 30000); ok(!f.contentDocument.getElementById('volQCB')); }
  finally { f.remove(); }
});

// ---- exp 51: explanations on the Return & risk figures ----
T('every Return & risk figure explains itself on hover', async (w, d) => {
  const c = await until(() => d.getElementById('volRisk')); const tiles = [...c.querySelectorAll('.overlap-big')].map(b => b.parentElement);
  eq(tiles.length, 9); tiles.forEach(t => ok(t.title.length > 10, 'title for ' + t.textContent.trim().slice(-20)));
  ok(/downside/.test(tiles.find(t => /Sortino/.test(t.textContent)).title));
});

// ---- dec6 exp 52: estimated yearly turnover (Holdings Change) ----
function stubHist(win, hist) {
  const real = win.fetch.bind(win);
  win.fetch = async (url, opt) => { const u = String(url), m = u.match(/\/api\/v1\/history\/([a-z0-9.\-]+)\.json/);
    if (m && hist[m[1].toUpperCase()]) return new Response(JSON.stringify(hist[m[1].toUpperCase()]), { status: 200 });
    return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, opt); };
}
const HIST_AAA = { file_dates: ['2026-01-01', '2026-01-31', '2026-03-02'], changes: [
  { previous: '2026-01-01', date: '2026-01-31', entered: [['N1', 1]], exited: [['O1', 1]], moved: [['K1', 10, 11]], names_turnover_pp: 2, weights_moved_pp: 1.5, traded_pp: 5 },
  { previous: '2026-01-31', date: '2026-03-02', entered: [], exited: [], moved: [['K1', 11, 9]], names_turnover_pp: 0, weights_moved_pp: 2, traded_pp: 5 }] };
T('turnoverRate: 10 pp traded over 60 days is about 61% a year; restated and blank steps ignored', (w, d, E) => {
  const s = HIST_AAA.changes.concat([{ previous: '2026-03-02', date: '2026-03-03', restated: true, traded_pp: 50 }, { previous: '2026-03-02', date: '2026-03-04', traded_pp: null }]);
  const T = E.turnoverRate(s); eq(T.steps, 2); eq(T.days, 60); near(T.traded, 10, 1e-12); near(T.yearly, 10 * 365 / 60, 1e-9);
});
T('turnoverRate: under 20 days or no traded figures gives null', (w, d, E) => {
  eq(E.turnoverRate([{ previous: '2026-01-01', date: '2026-01-10', traded_pp: 3 }]), null);
  eq(E.turnoverRate([{ previous: '2026-01-01', date: '2026-03-01', weights_moved_pp: 3 }]), null);
});
T('Holdings Change card shows the yearly turnover line (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const p = await until(() => d2.querySelector('#chgCard_AAA .chgTurn'), 20000); ok(/Estimated yearly turnover: 61%/.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 53: cumulative flow as % of assets, several funds (Flows) ----
T('cumFlowPct: running sum of % of assets; null and not-published days add nothing', (w, d, E) => {
  eq(E.cumFlowPct([{ p: 0.5 }, { p: null }, { p: -0.2 }, { p: 9, miss: true }, { p: 1 }]).map(v => +v.toFixed(10)).join(), '0.5,0.5,0.3,0.3,1.3');
});
function flowFetch(w2, series) {
  const real = w2.fetch.bind(w2);
  w2.fetch = async (url, o) => /etf-flows\/series\.json/.test(String(url)) ? new Response(JSON.stringify({ columns: ['close', 'flow_usd', 'growth_pct', 'flow_pct_of_assets'], series }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
}
T('Flows: two funds get the cumulative % of assets card, ranked by their total', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]), BBB: days.map(dd => [dd, 5e8, 0, -0.05]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, BBB'; d2.getElementById('flowPeriod').value = '20'; d2.getElementById('flowRun').click();
    const c = await until(() => d2.getElementById('flowCmp'), 20000);
    eq(c.querySelectorAll('polyline.flowCmpLine').length, 2); ok(/AAA \+2\.00%.*BBB -1\.00%/.test(c.textContent), c.textContent.slice(0, 200));
  } finally { f.remove(); }
});
T('Flows: a single fund gets no comparison card', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    await until(() => d2.querySelector('#flowOut .card'), 20000); ok(!d2.getElementById('flowCmp'));
  } finally { f.remove(); }
});

// ---- dec6 exp 54: Fund Browser summary line ----
const FB3 = [{ ticker: 'AAA', name: 'Alpha', net_assets: 3e9, expense_ratio: 0.1 }, { ticker: 'BBB', name: 'Beta', net_assets: 1e9, expense_ratio: 0.5 }, { ticker: 'CCC', name: 'Gamma', expense_ratio: 0.2 }];
T('fundsSummary: asset-weighted cost, median cost, total assets', (w, d, E) => {
  const S = E.fundsSummary(FB3); eq(S.n, 3); eq(S.aum, 4e9); near(S.wER, 0.2, 1e-12); near(S.medER, 0.2, 1e-12);
  near(E.fundsSummary(FB3.slice(0, 2)).medER, 0.3, 1e-12);
});
T('fundsSummary: no costs or assets gives nulls, not NaN', (w, d, E) => {
  const S = E.fundsSummary([{ ticker: 'X' }, { ticker: 'Y', expense_ratio: '' }]); eq(S.wER, null); eq(S.medER, null); eq(S.aum, 0);
});
T('Fund Browser summary follows the search filter (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds: FB3 }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const p = await until(() => d2.querySelector('#fbOut .fbSum')); ok(/3 funds · assets \$4\.0B · asset-weighted cost 0\.20% · median cost 0\.20%/.test(p.textContent), p.textContent);
    const s = d2.getElementById('fbSearch'); s.value = 'beta'; s.dispatchEvent(new w2.Event('input'));
    await until(() => /Listed: 1 fund ·/.test(d2.querySelector('#fbOut .fbSum').textContent)); ok(/median cost 0\.50%/.test(d2.querySelector('#fbOut .fbSum').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 55: cost of the difference (active expense ratio, Overlap) ----
T('activeFee: 0.50% vs 0.03% with 40% active share is about 1.21% on the active part', (w, d, E) => {
  near(E.activeFee(0.5, 0.03, 40), (0.5 - 0.03 * 0.6) / 0.4, 1e-12); near(E.activeFee(0.2, 0.2, 30), 0.2, 1e-12);
});
T('activeFee: missing fee or zero active share gives null', (w, d, E) => {
  eq(E.activeFee(null, 0.1, 50), null); eq(E.activeFee(0.5, '', 50), null); eq(E.activeFee(0.5, 0.1, 0), null);
});
T('Overlap shows the cost of the difference for the dearer fund (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]], expense_ratio: 0.1 }, BBB: { holdings: [['X1', 50], ['X5', 50]], expense_ratio: 0.5 } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const p = await until(() => d2.querySelector('#ovOut .ovFee'), 20000);
    ok(/BBB charges 0\.50% vs 0\.10%, but only 75% of it differs from AAA, so that part costs about 0\.63% a year/.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 56: correlation in down weeks (Correlation) ----
T('stressCorr: funds that fall together but rise apart show 1.00 in down weeks', (w, d, E) => {
  const a = [], b = [];
  for (let k = 0; k < 40; k++) { if (k % 2 === 0) { const v = -0.01 * (1 + k % 3); a.push(v); b.push(v); } else if (k % 4 === 1) { a.push(0.03); b.push(0.01); } else { a.push(0.01); b.push(0.03); } }
  const S = E.stressCorr([a, b]); eq(S.nDown, 20); eq(S.n, 40); near(S.down, 1, 1e-9); ok(S.all < 0.9, 'all weeks ' + S.all);
});
T('stressCorr: one fund, or fewer than 10 down weeks, gives null', (w, d, E) => {
  eq(E.stressCorr([weekly(1, 0.02, 60)]), null);
  eq(E.stressCorr([Array.from({ length: 30 }, (_, k) => k < 5 ? -0.01 * (k + 1) : 0.01 * (k % 3 + 1)), Array.from({ length: 30 }, (_, k) => k < 5 ? -0.02 : 0.02 * (k % 2 + 1))]), null);
});
T('Correlation tab shows the down-week correlation tile (stubbed data)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const t = await until(() => d2.querySelector('#corrOut .corrStress')); ok(/Avg correlation in down weeks[\s\S]*all weeks -?\d\.\d\d · \d+ down weeks/.test(t.textContent), t.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 57: estimator switches reuse the file-only cards (speed) ----
T('switching the estimator reuses the return/drawdown cards and keeps them identical', async (w, d, E) => {
  await until(() => d.getElementById('volRisk')); const sel = d.getElementById('volEstimator'), before = d.getElementById('volRisk').outerHTML, h0 = E.volMemoHits();
  const prev = sel.value; sel.value = prev === 'Parkinson' ? 'GarmanKlass' : 'Parkinson'; sel.dispatchEvent(new w.Event('change'));
  await until(() => E.volMemoHits() > h0); eq(d.getElementById('volRisk').outerHTML, before);
  sel.value = prev; sel.dispatchEvent(new w.Event('change'));
});
T('loading another fund rebuilds the cached cards', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=SPY&volBench='; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF && f.contentWindow.ETF.volState.fund && f.contentWindow.ETF.volState.fund.ticker === 'SPY' && f.contentDocument.getElementById('volRisk'), 30000);
    ok(/SPY/.test(f.contentDocument.getElementById('volRisk').textContent)); ok(!f.contentDocument.getElementById('volQCB'));
  } finally { f.remove(); }
});
T('rollQuantiles gives exactly the per-quantile rollApply results (gaps included)', (w, d, E) => {
  const s = weekly(3, 0.2, 300).map((x, i) => i % 97 === 50 ? null : Math.abs(x)), qs = [0.25, 0.5, 0.75], R = E.rollQuantiles(s, 30, qs);
  qs.forEach((q, j) => { const A = E.rollApply(s, 30, a => E.vQuantile(a, q)); eq(R[j].length, A.length); A.forEach((v, i) => { if (v == null) eq(R[j][i], null); else near(R[j][i], v, 1e-15); }); });
});
T('cones for a newly chosen estimator fill in after the page is drawn', async (w, d) => {
  await until(() => d.getElementById('volRisk')); const sel = d.getElementById('volEstimator'), prev = sel.value;
  sel.value = 'RogersSatchell'; sel.dispatchEvent(new w.Event('change'));
  const n = d.getElementById('volWindows').value.split(/[\s,;]+/).filter(Boolean).length;
  await until(() => d.querySelectorAll('#volConeBody tbody tr').length === n); ok(/Rogers-Satchell/.test(d.getElementById('volEstTable').querySelector('tr[style]').textContent));
  sel.value = prev; sel.dispatchEvent(new w.Event('change'));
});

// ---- dec6 exp 58: cheapest fund in the same category (Fund Browser) ----
const FBC = [{ ticker: 'BIG', category: 'Large Blend', expense_ratio: 0.09, net_assets: 5e9 }, { ticker: 'DEAR', category: 'Large Blend', expense_ratio: 0.2, net_assets: 1e9 },
  { ticker: 'TIE', category: 'Large Blend', expense_ratio: 0.09, net_assets: 1e8 }, { ticker: 'BOND', category: 'Bonds', expense_ratio: 0.5 }, { ticker: 'NOCAT', expense_ratio: 0.9 }];
T('cheaperAlt: points dearer funds to the cheapest in their category, ties to the larger fund', (w, d, E) => {
  const A = E.cheaperAlt(FBC); eq(A.get('DEAR').t, 'BIG'); near(A.get('DEAR').er, 0.09, 1e-12);
  ok(!A.has('BIG') && !A.has('TIE'), 'already the cheapest (tie)'); ok(!A.has('BOND') && !A.has('NOCAT'), 'alone or uncategorised');
});
T('Fund Browser shows the cheaper alternative under the cost (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut .fbSum')); const alts = [...d2.querySelectorAll('#fbOut .fbAlt')];
    eq(alts.length, 1); eq(alts[0].textContent, '↓ BIG 0.09%'); ok(/DEAR/.test(alts[0].closest('tr').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 59: weekly returns download (Correlation) ----
T('corrReturnsCsv: one row per week ending, blank where a fund has no return', (w, d, E) => {
  const c = E.corrReturnsCsv(['A', 'B'], { A: [0.01, NaN, 0.02], B: [0.03, -0.01, 0] }, '2026-11-27').split('\n');
  eq(c.join('|'), 'week_ending,A,B|2026-11-13,0.010000,0.030000|2026-11-20,,-0.010000|2026-11-27,0.020000,0.000000');
});
T('Correlation weekly-returns CSV has a row per week in the window (stubbed data)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const btn = await until(() => d2.getElementById('corrRetCsv')); let blob = null, name = '';
    w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; }; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    btn.click(); const lines = (await blob.text()).split('\n');
    eq(lines.length, 157); eq(lines[0], 'week_ending,AAA,BBB'); ok(lines[156].startsWith('2026-11-27,'), lines[156]); eq(name, 'weekly_returns_AAA_BBB_156w.csv');
  } finally { f.remove(); }
});

// ---- dec6 exp 60: effective number of sectors (Sectors head-to-head) ----
T('sectorBreadth: two equal sectors give 2, one sector gives 1, unclassified ignored', (w, d, E) => {
  near(E.sectorBreadth({ list: [{ w: 30, s: 'A' }, { w: 20, s: 'B' }, { w: 10, s: 'B' }, { w: 50, s: '' }] }), 2, 1e-12);
  near(E.sectorBreadth({ list: [{ w: 5, s: 'A' }, { w: 7, s: 'A' }] }), 1, 1e-12); eq(E.sectorBreadth({ list: [] }), 0);
});
T('Sectors head-to-head lists effective holdings and sectors (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), sec = { X1: 'Tech', X2: 'Tech', X3: 'Energy', X5: 'Health' };
    const funds = { AAA: { holdings: [['X1', 40], ['X2', 30], ['X3', 30]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } };
    w2.fetch = async (url, o) => { const u = String(url), m = u.match(/\/sec\/([a-z0-9.\-]+)\.json/);
      if (/\/batch\?funds=/.test(u)) return new Response(JSON.stringify({ funds }), { status: 200 });
      if (m) return sec[m[1].toUpperCase()] ? new Response(JSON.stringify({ sector: sec[m[1].toUpperCase()] }), { status: 200 }) : new Response('{}', { status: 404 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => d2.getElementById('secTilts'), 20000);
    const row = l => [...d2.querySelectorAll('#secOut tr')].find(r => r.cells[0] && r.cells[0].textContent === l);
    eq([...row('Effective number of sectors').cells].slice(1).map(c => c.textContent).join(), (1 / (0.7 ** 2 + 0.3 ** 2)).toFixed(1) + ',2.0');
    eq([...row('Behaves like (equal-weight names)').cells].slice(1).map(c => c.textContent).join(), '3,2');
  } finally { f.remove(); }
});

// ---- dec6 exp 61: correlation cell opens the pair on Overlap ----
T('clicking a Correlation pair runs 1-vs-1 Overlap for those two funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27', holdings: [['X1', 50], ['X2', 50]] }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27', holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const cells = await until(() => d2.querySelectorAll('#corrOut td.corrPair').length && d2.querySelectorAll('#corrOut td.corrPair'));
    eq(cells.length, 2); const c = [...cells].find(x => x.dataset.a === 'BBB'); c.click();
    await until(() => d2.querySelectorAll('#ovOut .effN').length === 2, 20000);
    eq(d2.getElementById('ovA').value + '/' + d2.getElementById('ovB').value, 'BBB/AAA'); ok(!d2.getElementById('tab-overlap').hidden, 'Overlap tab shown');
  } finally { f.remove(); }
});
T('Correlation pair cells are keyboard-reachable; the diagonal is not a link', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' }, CCC: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelector('#corrOut td.corrPair')); const tb = d2.querySelectorAll('#corrOut table')[0];
    eq(tb.querySelectorAll('td.corrPair[tabindex="0"]').length, 6); eq(tb.querySelectorAll('tbody tr')[0].cells[1].classList.contains('corrPair'), false);
  } finally { f.remove(); }
});

// ---- dec6 exp 62: turnover per archived step (Holdings Change) ----
T('stepBars: traded per step when available, gap for a restated step, tallest bar named', (w, d, E) => {
  const s = [{ previous: 'a', date: 'b', traded_pp: 1, weights_moved_pp: 9 }, { previous: 'b', date: 'c', restated: true, traded_pp: 50 }, { previous: 'c', date: 'd', traded_pp: 4 }];
  const B = E.stepBars(s); eq(B.traded, true); eq(B.max, 4); eq((B.html.match(/class="stepBar"/g) || []).length, 2); ok(/tallest 4\.00 pp/.test(B.html));
});
T('stepBars: falls back to weights moved; fewer than two bars gives null', (w, d, E) => {
  const B = E.stepBars([{ weights_moved_pp: 2 }, { weights_moved_pp: 3 }]); eq(B.traded, false); ok(/Weights moved per archived step/.test(B.html));
  eq(E.stepBars([{ traded_pp: 1 }]), null);
});
T('Holdings Change card shows the per-step chart (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const c = await until(() => d2.querySelector('#chgCard_AAA .stepChart'), 20000); eq(c.querySelectorAll('rect.stepBar').length, 2); ok(/Actually traded/.test(c.textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 63: do flows follow performance? (Flows) ----
function chaseSeries(n, sign) {
  const m = Array.from({ length: n }, (_, i) => Math.sin(i * 1.3) + 0.3 * Math.cos(i * 0.7)), s = [];
  for (let i = 0; i < n; i++) { const p = i < 5 ? 0 : sign * 0.1 * m.slice(i - 5, i).reduce((q, x) => q + x, 0); s.push({ p, g: m[i] + p }); }
  return s;
}
T('flowChase: flows that follow the prior 5-close move give +1, opposite gives -1', (w, d, E) => {
  const A = E.flowChase(chaseSeries(40, 1)); near(A.r, 1, 1e-9); eq(A.n, 35); eq(A.label, 'buys after gains');
  eq(E.flowChase(chaseSeries(40, -1)).label, 'buys the dips');
});
T('flowChase: too few closes, or no asset growth, gives null', (w, d, E) => {
  eq(E.flowChase(chaseSeries(20, 1)), null); eq(E.flowChase(chaseSeries(40, 1).map(x => ({ p: x.p, g: null }))), null);
});
T('Flows card shows the flows-vs-prior-move figure (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const s = chaseSeries(40, 1), days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2027, 10, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map((dd, i) => [dd, s[i].p * 1e7, s[i].g, s[i].p]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const t = await until(() => d2.querySelector('#flowOut .flowChase'), 20000); ok(/\+1\.00 · buys after gains/.test(t.textContent), t.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 64: find a holding (Overlap) ----
T('lookupHolding: exact ticker first, prefix matches otherwise, empty when absent', (w, d, E) => {
  const A = new Map([['NVDA', { w: 7 }], ['BRK.B', { w: 2 }]]), B = new Map([['NVDA', { w: 5 }], ['MSFT', { w: 6 }]]);
  eq(JSON.stringify(E.lookupHolding(A, B, 'nvda')), '[{"t":"NVDA","a":7,"b":5}]'); eq(JSON.stringify(E.lookupHolding(A, B, 'BRK')), '[{"t":"BRK.B","a":2,"b":0}]');
  eq(E.lookupHolding(A, B, 'ZZZ').length, 0); eq(E.lookupHolding(A, B, ' ').length, 0);
});
T('Overlap find box answers with both weights and the overlap (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const inp = await until(() => d2.getElementById('ovFind'), 20000), o = d2.getElementById('ovFindOut');
    inp.value = 'x1'; inp.dispatchEvent(new w2.Event('input')); eq(o.textContent, 'X1: AAA 25.00% · BBB 50.00% · overlap 25.00%');
    inp.value = 'X5'; inp.dispatchEvent(new w2.Event('input')); eq(o.textContent, 'X5: AAA — · BBB 50.00% · only in BBB');
    inp.value = 'Q'; inp.dispatchEvent(new w2.Event('input')); eq(o.textContent, 'Q is in neither fund.');
  } finally { f.remove(); }
});

// ---- dec6 exp 65: holdings overlap matrix (Correlation) ----
T('overlapMatrix: Σ min of shared weights, symmetric, null without holdings', (w, d, E) => {
  const A = new Map([['X1', { w: 25 }], ['X2', { w: 75 }]]), B = new Map([['X1', { w: 50 }], ['X5', { w: 50 }]]), M = E.overlapMatrix([A, B, null]);
  eq(M[0][1], 25); eq(M[1][0], 25); eq(M[0][0], 100); eq(M[0][2], null); eq(M[2][2], null);
});
T('Correlation tab shows the holdings overlap next to the return matrix (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27', holdings: [['X1', 25], ['X2', 75]] }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27', holdings: [['X1', 50], ['X5', 50]] }, CCC: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    const c = await until(() => d2.getElementById('corrHold')), r = c.querySelectorAll('tbody tr');
    eq([...r[0].cells].map(x => x.textContent).join(), 'AAA,self,25%,—'); eq([...r[2].cells].map(x => x.textContent).join(), 'CCC,—,—,—');
  } finally { f.remove(); }
});

// ---- dec6 exp 66: flow calendar (Flows) ----
T('flowCalendar: a week later is the next column on the same row; weekends and missing days left out', (w, d, E) => {
  const ds = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2027, 11, 6 + i)).toISOString().slice(0, 10));
  const s = ds.map((dd, i) => ({ d: dd, f: i === 3 ? -5 : i })).concat([{ d: '2027-12-27', f: 1, miss: true }]), K = E.flowCalendar(s);
  const wd = dd => new Date(dd + 'T00:00:00Z').getUTCDay(); eq(K.cells.length, ds.filter(dd => wd(dd) >= 1 && wd(dd) <= 5).length);
  const a = K.cells.find(c => c.d === ds[0]), b = K.cells.find(c => c.d === ds[7]); eq(b.col - a.col, 1); eq(a.row, b.row); eq(K.max, 20);
});
T('flowCalendar: fewer than 10 closes gives null', (w, d, E) => { eq(E.flowCalendar([{ d: '2027-12-06', f: 1 }]), null); });
T('Flows card draws the calendar with one square per weekday close (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2027, 11, 6 + i)).toISOString().slice(0, 10)).filter(dd => { const k = new Date(dd + 'T00:00:00Z').getUTCDay(); return k >= 1 && k <= 5; });
    flowFetch(f.contentWindow, { AAA: days.map((dd, i) => [dd, (i % 3 - 1) * 1e6, 0, 0.01]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const c = await until(() => d2.querySelector('#flowOut .flowCal'), 20000); eq(c.querySelectorAll('rect.calDay').length, days.length);
  } finally { f.remove(); }
});

// ---- dec6 exp 67: trace one holding across archived steps (Holdings Change) ----
T('holdingTrail: entries, exits and moves of one holding, oldest first; restated steps skipped', (w, d, E) => {
  const s = HIST_AAA.changes.concat([{ previous: '2026-03-02', date: '2026-03-03', restated: true, moved: [['K1', 9, 1]] }]);
  eq(E.holdingTrail(s, 'k1').map(x => x.d + ':' + x.c + ':' + x.b + '>' + x.a).join(' '), '2026-01-31:moved:10>11 2026-03-02:moved:11>9');
  eq(E.holdingTrail(s, 'O1')[0].c, 'exited'); eq(E.holdingTrail(s, 'ZZ').length, 0);
});
T('Holdings Change trace box lists the holding per fund (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const inp = await until(() => d2.getElementById('chgFind'), 20000); inp.value = 'k1'; inp.dispatchEvent(new w2.Event('input'));
    const c = d2.getElementById('chgTrail'); eq(c.querySelectorAll('tbody tr').length, 2); ok(/10\.00%/.test(c.textContent) && /9\.00%/.test(c.textContent), c.textContent);
    inp.value = 'QQ'; inp.dispatchEvent(new w2.Event('input')); ok(/AAA: no recorded change for QQ/.test(d2.getElementById('chgTrail').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 68: biggest differences (Overlap) ----
T('activeDiffs: ranks |wA - wB| incl. one-fund names; active share and share explained', (w, d, E) => {
  const A = new Map([['X1', { w: 25 }], ['X2', { w: 25 }], ['X3', { w: 25 }], ['X4', { w: 25 }]]), B = new Map([['X1', { w: 50 }], ['X5', { w: 50 }]]);
  const D = E.activeDiffs(A, B, 2); eq(D.top.map(x => x.t + ':' + x.d).join(), 'X5:-50,X1:-25'); eq(D.activeShare, 75); near(D.explained, 0.5, 1e-12);
  eq(E.activeDiffs(A, A).top.length, 0);
});
T('Overlap shows the Biggest differences card (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const c = await until(() => d2.getElementById('ovDiff'), 20000); eq(c.querySelectorAll('tbody tr').length, 5);
    ok(/explain 100% of the 75\.0% active share/.test(c.querySelector('.meta').textContent)); eq(c.querySelector('tbody tr').cells[0].textContent, 'X5');
  } finally { f.remove(); }
});

// ---- dec6 exp 69: Fund Browser links keep search and category ----
T('Copy link for Fund Browser carries the search text and category', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click(); await until(() => d2.querySelector('#fbOut .fbSum'));
    const c = d2.getElementById('fbCat'); c.value = 'Large Blend'; c.dispatchEvent(new w2.Event('change')); d2.getElementById('fbSearch').value = 'b';
    d2.querySelector('.tab[data-tab="funds"]').click(); const q = new URLSearchParams(w2.ETF.shareLink().split('?')[1]); eq(q.get('fbIssuer') + '|' + q.get('fbSearch') + '|' + q.get('fbCat'), 'TestIssuer|b|Large Blend');
  } finally { f.remove(); }
});
T('a linked category is applied once the funds load (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbCat').dataset.want = 'Bonds'; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const p = await until(() => d2.querySelector('#fbOut .fbSum')); eq(d2.getElementById('fbCat').value, 'Bonds'); ok(/Listed: 1 fund ·/.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 70: cost vs size scatter (Fund Browser) ----
T('fundsScatter: funds with assets and cost only; dearer sits higher, larger sits further right', (w, d, E) => {
  const S = E.fundsScatter(FBC), p = t => S.points.find(x => x.t === t); eq(S.points.length, 3);
  ok(p('DEAR').cy < p('BIG').cy, 'dearer is higher'); ok(p('BIG').cx > p('DEAR').cx && p('DEAR').cx > p('TIE').cx, 'ordered by size'); eq(E.fundsScatter(FBC.slice(0, 2)), null);
});
T('Fund Browser draws the scatter and drops it when the filter leaves fewer than 3 funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const c = await until(() => d2.getElementById('fbScatter')); eq(c.querySelectorAll('circle.fbDot').length, 3);
    const s = d2.getElementById('fbSearch'); s.value = 'BIG'; s.dispatchEvent(new w2.Event('input')); ok(!d2.getElementById('fbScatter'));
  } finally { f.remove(); }
});

// ---- dec6 exp 71: fund size from aum_b when net_assets is missing (found in the live check) ----
T('fundAssets: net_assets first, else aum_b in billions, else null', (w, d, E) => {
  eq(E.fundAssets({ net_assets: 2e9, aum_b: 5 }), 2e9); eq(E.fundAssets({ net_assets: null, aum_b: 853.4 }), 853.4e9); eq(E.fundAssets({ net_assets: null }), null); eq(E.fundAssets({ aum_b: 0 }), null);
});
T('Fund Browser shows and sorts iShares-style funds that only have aum_b (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const funds = [{ ticker: 'SMALL', category: 'Large Blend', expense_ratio: 0.2, aum_b: 1.2, net_assets: null }, { ticker: 'IVV', category: 'Large Blend', expense_ratio: 0.03, aum_b: 853.4, net_assets: null }, { ticker: 'MID', category: 'Large Blend', expense_ratio: 0.1, aum_b: 40, net_assets: null }];
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'iShares'; d2.getElementById('fbSort').value = 'aum'; d2.getElementById('fbRun').click();
    const p = await until(() => d2.querySelector('#fbOut .fbSum')); const first = d2.querySelector('#fbOut tbody tr');
    eq(first.cells[0].textContent, 'IVV'); ok(/\$853\.4B/.test(first.textContent), first.textContent); ok(/assets \$894\.6B/.test(p.textContent), p.textContent);
    eq(d2.querySelectorAll('#fbScatter circle.fbDot').length, 3);
  } finally { f.remove(); }
});

// ---- dec6 exp 72: cheaper-alternative hint only for a saving of 0.05 pt or more ----
T('cheaperAlt: a 0.02 pt saving is not hinted, 0.05 pt is; minGap can be set', (w, d, E) => {
  const L = [{ ticker: 'IVV', category: 'LB', expense_ratio: 0.03 }, { ticker: 'NEAR', category: 'LB', expense_ratio: 0.05 }, { ticker: 'EDGE', category: 'LB', expense_ratio: 0.08 }];
  const A = E.cheaperAlt(L); ok(!A.has('NEAR'), 'tiny saving'); eq(A.get('EDGE').t, 'IVV'); ok(E.cheaperAlt(L, 0.01).has('NEAR'), 'custom gap');
});

// ---- dec6 exp 73: steps without the figure leave a gap, not a zero bar (found live) ----
T('stepBars: a step with traded_pp null is a gap, so bars match the steps that have the figure', (w, d, E) => {
  const s = [{ previous: '2026-01-01', date: '2026-01-20', traded_pp: 1 }, { previous: '2026-01-20', date: '2026-02-10', traded_pp: null, weights_moved_pp: 3 }, { previous: '2026-02-10', date: '2026-03-01', traded_pp: 2 }, { previous: '2026-03-01', date: '2026-03-02' }];
  const B = E.stepBars(s); eq((B.html.match(/class="stepBar"/g) || []).length, 2); eq(E.turnoverRate(s).steps, 2);
});

// ---- dec6 exp 74: say what the effective-sectors figure covers (found live: SPY read 3.8 from its top 60) ----
T('Sectors head-to-head notes how many holdings the sector figure covers (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), sec = { X1: 'Tech', X2: 'Tech', X3: 'Energy' };
    const funds = { AAA: { holdings: [['X1', 40], ['X2', 30], ['X3', 30]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } };
    w2.fetch = async (url, o) => { const u = String(url), m = u.match(/\/sec\/([a-z0-9.\-]+)\.json/);
      if (/\/batch\?funds=/.test(u)) return new Response(JSON.stringify({ funds }), { status: 200 });
      if (m) return sec[m[1].toUpperCase()] ? new Response(JSON.stringify({ sector: sec[m[1].toUpperCase()] }), { status: 200 }) : new Response('{}', { status: 404 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const p = await until(() => d2.querySelector('#secOut .secBreadthNote'), 20000); ok(/3 names, 100% of AAA; 2 names, 100% of BBB/.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 75: trillions in the Fund Browser ----
T('fbMoney: $M, $B and $T', (w, d, E) => {
  eq(E.fbMoney(4.5e8), '$450M'); eq(E.fbMoney(853.4e9), '$853.4B'); eq(E.fbMoney(1242.4e9), '$1.24T'); eq(E.fbMoney(null), '—');
});

// ---- dec6 exp 76: Overlap -> Sector Weights for the same pair ----
T('Overlap "Compare their sectors" opens Sector Weights for the same two funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const b = await until(() => d2.getElementById('ovToSec'), 20000); b.click();
    await until(() => d2.querySelector('#secOut .secBreadthNote'), 20000);
    eq(d2.getElementById('secA').value + '/' + d2.getElementById('secB').value, 'AAA/BBB'); ok(!d2.getElementById('tab-sectors').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 77: Sector Weights -> Overlap for the same pair ----
T('Sector Weights "Compare their holdings" runs Overlap for the same two funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const b = await until(() => d2.getElementById('secToOv'), 20000); b.click();
    await until(() => d2.getElementById('ovDiff'), 20000); eq(d2.getElementById('ovA').value + '/' + d2.getElementById('ovB').value, 'AAA/BBB'); ok(!d2.getElementById('tab-overlap').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 78: sort the Fund Browser by number of holdings ----
T('Fund Browser sorts by most and fewest holdings, funds without a count last (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const funds = [{ ticker: 'MID', positions: 100 }, { ticker: 'NONE' }, { ticker: 'WIDE', positions: 3000 }, { ticker: 'TIGHT', positions: 25 }];
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 4, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument, sel = d2.getElementById('fbSort'), order = () => [...d2.querySelectorAll('#fbOut tbody tr')].map(r => r.cells[0].textContent).join();
    sel.value = 'pos'; d2.getElementById('fbIssuer').value = 'X'; d2.getElementById('fbRun').click(); await until(() => d2.querySelector('#fbOut .fbSum'));
    eq(order(), 'WIDE,MID,TIGHT,NONE'); sel.value = 'posAsc'; sel.dispatchEvent(new w2.Event('change')); eq(order(), 'TIGHT,MID,WIDE,NONE');
  } finally { f.remove(); }
});

// ---- dec6 exp 79: download a holding's trace (Holdings Change) ----
T('Holdings Change trace downloads as CSV, one row per recorded change (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const inp = await until(() => d2.getElementById('chgFind'), 20000); inp.value = 'K1'; inp.dispatchEvent(new w2.Event('input'));
    let blob = null, name = ''; w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; }; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    d2.getElementById('chgTrailCsv').click(); const lines = (await blob.text()).split('\n');
    eq(lines.join('|'), 'etf,holding,from,to,change,before,after|AAA,K1,2026-01-01,2026-01-31,moved,10,11|AAA,K1,2026-01-31,2026-03-02,moved,11,9'); eq(name, 'trace_K1.csv');
  } finally { f.remove(); }
});

// ---- dec6 exp 80: alike in returns, different in holdings (Correlation) ----
T('alikeButDifferent: picks the largest correlation minus overlap; nothing when no gap above 0.2', (w, d, E) => {
  const C = [[1, 0.9, 0.5], [0.9, 1, 0.8], [0.5, 0.8, 1]], M = [[100, 80, 0], [80, 100, 10], [0, 10, 100]];
  const X = E.alikeButDifferent(['A', 'B', 'C'], C, M); eq(X.a + X.b, 'BC'); near(X.gap, 0.7, 1e-12);
  eq(E.alikeButDifferent(['A', 'B'], [[1, 0.5], [0.5, 1]], [[100, 40], [40, 100]]), null);
});

// ---- dec6 exp 81: holdings overlap matrix as CSV (Correlation) ----
T('Correlation holdings overlap downloads as CSV, blanks on the diagonal and for funds without holdings (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27', holdings: [['X1', 25], ['X2', 75]] }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27', holdings: [['X1', 50], ['X5', 50]] }, CCC: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    const btn = await until(() => d2.getElementById('corrHoldCsv')); let blob = null, name = '';
    w2.URL.createObjectURL = b => { blob = b; return 'about:blank'; }; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    btn.click(); eq((await blob.text()).split('\n').join('|'), ',AAA,BBB,CCC|AAA,,25.00,|BBB,25.00,,|CCC,,,'); eq(name, 'holdings_overlap_AAA_BBB_CCC.csv');
  } finally { f.remove(); }
});

// ---- dec6 exp 82: click a holding to trace it (Holdings Change) ----
T('clicking a holding in the change tables fills the trace for it (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const el = await until(() => [...d2.querySelectorAll('#chgCard_AAA .chgH')].find(x => x.dataset.h === 'K1'), 20000); el.click();
    eq(d2.getElementById('chgFind').value, 'K1'); eq(d2.querySelectorAll('#chgTrail tbody tr').length, 2);
  } finally { f.remove(); }
});

// ---- dec6 exp 83: click a name in Biggest differences (Overlap) ----
T('clicking a name in Biggest differences shows it in the Find box (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const el = await until(() => d2.querySelector('#ovDiff .ovH'), 20000); el.click();
    eq(d2.getElementById('ovFind').value, 'X5'); eq(d2.getElementById('ovFindOut').textContent, 'X5: AAA — · BBB 50.00% · only in BBB');
  } finally { f.remove(); }
});

// ---- dec6 exp 84: net flow by month (Flows) ----
T('flowMonths: sums each month, counts inflow closes; missing and unmeasured closes add nothing', (w, d, E) => {
  const M = E.flowMonths([{ d: '2027-12-30', f: 5 }, { d: '2027-12-31', f: -2 }, { d: '2028-01-03', f: null }, { d: '2028-01-04', f: 4, miss: true }, { d: '2028-01-05', f: -7 }]);
  eq(M.map(x => x.m + ':' + x.f + ':' + x.in + '/' + x.n).join(' '), '2027-12:3:1/2 2028-01:-7:0/2');
});
T('flowMonths: empty input gives an empty list', (w, d, E) => { eq(E.flowMonths([]).length, 0); });
T('Flows card lists net flow by month, naming the best and worst (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2027, 11, 6 + i)).toISOString().slice(0, 10)).filter(dd => { const k = new Date(dd + 'T00:00:00Z').getUTCDay(); return k >= 1 && k <= 5; });
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, dd < '2028-01-01' ? 1e6 : -2e6, 0, 0.01]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const c = await until(() => d2.querySelector('#flowOut .flowMonths'), 20000);
    eq(c.querySelectorAll('tr.flowMon').length, 2); ok(/best 2027-12, worst 2028-01/.test(c.textContent), c.textContent.slice(0, 80));
  } finally { f.remove(); }
});

// ---- dec6 exp 85: by-category table (Fund Browser) ----
T('fundsByCategory: count, assets, median cost and cheapest per category; largest first', (w, d, E) => {
  const B = E.fundsByCategory(FBC), lb = B[0];
  eq(lb.c, 'Large Blend'); eq(lb.n, 3); eq(lb.aum, 5e9 + 1e9 + 1e8); near(lb.medER, 0.09, 1e-12); eq(lb.low.t, 'BIG');
  eq(B.map(o => o.c).join('|'), 'Large Blend|Bonds|Uncategorised');
});
T('fundsByCategory: a category with no cost figures has null median and no cheapest', (w, d, E) => {
  const B = E.fundsByCategory([{ ticker: 'X', category: 'C' }]); eq(B[0].medER, null); eq(B[0].low, null); eq(B[0].aum, 0);
});
T('Fund Browser lists categories; clicking one filters the list to it (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const c = await until(() => d2.getElementById('fbCats')); eq(c.querySelectorAll('.fbCatPick').length, 3);
    [...c.querySelectorAll('.fbCatPick')].find(el => el.dataset.c === 'Bonds').click();
    eq(d2.getElementById('fbCat').value, 'Bonds'); ok(!d2.getElementById('fbCats'), 'table hidden once a category is chosen'); ok(/1 of 5 funds/.test(d2.getElementById('fbOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 86: holdings changed most often (Holdings Change) ----
T('mostChanged: K1 moved in both steps, net 10 -> 9; one-off names and restated steps left out', (w, d, E) => {
  const s = HIST_AAA.changes.concat([{ previous: '2026-03-02', date: '2026-03-03', restated: true, moved: [['N1', 1, 2], ['K1', 9, 50]] }]);
  const M = E.mostChanged(s); eq(M.length, 1); eq(M[0].h, 'K1'); eq(M[0].n, 2); near(M[0].net, -1, 1e-12);
});
T('mostChanged: an entry then an exit counts twice with net zero; empty steps give []', (w, d, E) => {
  const M = E.mostChanged([{ entered: [['Z', 2]] }, { exited: [['Z', 3]] }]); eq(M[0].n, 2); near(M[0].net, 0, 1e-12); eq(E.mostChanged([]).length, 0);
});
T('Holdings Change card names the most-changed holding; clicking it traces it (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const p = await until(() => d2.querySelector('#chgCard_AAA .chgMost'), 20000); ok(/K1 \(2 steps, net -1\.00 pts\)/.test(p.textContent), p.textContent);
    p.querySelector('.chgH').click(); eq(d2.getElementById('chgFind').value, 'K1');
  } finally { f.remove(); }
});

// ---- dec6 exp 87: Flows button in Fund Browser rows ----
T('Fund Browser Flows button puts the fund first in Flows, opens the tab and shows its card (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    const ser = days.map((dd, i) => [dd, 1e6 * (i % 2 ? 1 : -1), 0, 0.01]); flowFetch(w2, { DEAR: ser, BIG: ser });
    const real = w2.fetch.bind(w2); w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'BIG, DEAR'; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const b = await until(() => d2.querySelector('.fbBtn[data-act="f"][data-t="DEAR"]')); b.click();
    eq(d2.getElementById('flowTickers').value, 'DEAR, BIG'); eq(d2.querySelector('.tab.active').dataset.tab, 'flows');
    const h = await until(() => [...d2.querySelectorAll('#flowOut .card h2')].find(x => x.textContent === 'DEAR'), 20000); ok(h);
  } finally { f.remove(); }
});

// ---- dec6 exp 88: archived steps as CSV (Holdings Change) ----
T('stepsCsv: one row per step with counts and turnover figures; restated flagged, blanks stay blank', (w, d, E) => {
  const L = E.stepsCsv(HIST_AAA.changes.concat([{ previous: '2026-03-02', date: '2026-03-03', restated: true, traded_pp: null }])).split('\n');
  eq(L.length, 4); eq(L[0], 'previous,date,entered,exited,moved,names_turnover_pp,weights_moved_pp,traded_pp,restated');
  eq(L[1], '2026-01-01,2026-01-31,1,1,1,2,1.5,5,'); eq(L[3], '2026-03-02,2026-03-03,0,0,0,,,,yes');
});
T('Holdings Change card offers the archived steps CSV and it downloads the rows (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const b = await until(() => d2.querySelector('#chgCard_AAA .chgStepsCsv'), 20000);
    let blob = null, name = ''; const oc = w2.URL.createObjectURL; w2.URL.createObjectURL = x => { blob = x; return 'blob:x'; };
    const ck = w2.HTMLAnchorElement.prototype.click; w2.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    try { b.click(); } finally { w2.URL.createObjectURL = oc; w2.HTMLAnchorElement.prototype.click = ck; }
    eq(name, 'archived_steps_AAA.csv'); eq((await blob.text()).split('\n').length, 3);
  } finally { f.remove(); }
});

// ---- dec6 exp 89: scatter dot finds its row (Fund Browser) ----
T('Fund Browser: clicking a cost-vs-size dot highlights that fund\'s row (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const dot = await until(() => d2.querySelector('#fbScatter circle.fbDot[data-t="DEAR"]'));
    dot.dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
    const hit = d2.querySelectorAll('#fbOut tr.fbHit'); eq(hit.length, 1); eq(hit[0].dataset.fbt, 'DEAR');
    d2.querySelector('#fbScatter circle.fbDot[data-t="BIG"]').dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
    eq([...d2.querySelectorAll('#fbOut tr.fbHit')].map(r => r.dataset.fbt).join(), 'BIG');
  } finally { f.remove(); }
});

// ---- dec6 exp 90: how lumpy flows are (Flows) ----
T('flowLumpy: top 5 of |flow| over gross; zeros, missing and blank days left out', (w, d, E) => {
  const s = [10, -10, 5, 5, -5, 5, 0, null].map((f, i) => ({ d: 'x' + i, f })).concat([{ d: 'm', f: 99, miss: true }]);
  const L = E.flowLumpy(s); eq(L.n, 6); near(L.share, 35 / 40, 1e-12);
});
T('flowLumpy: 5 or fewer flow days gives null', (w, d, E) => { eq(E.flowLumpy([1, 2, 3, 4, 5].map(f => ({ f }))), null); });
T('Flows card shows the biggest-days share tile (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map((dd, i) => [dd, 1e6, 0, 0.01]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const t = await until(() => d2.querySelector('#flowOut .flowLumpy'), 20000); ok(/share of gross flow/.test(t.textContent) && /\d+%/.test(t.textContent), t.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 91: Copy table (all tabs) ----
T('tableTsv: header then rows, tab-separated; line breaks and runs of spaces in cells squeezed', (w, d, E) => {
  const t = d.createElement('table'); t.innerHTML = '<thead><tr><th>Ticker</th><th>Cost</th></tr></thead><tbody><tr><td>AAA</td><td>0.10%</td></tr><tr><td>B\n  B</td><td>\t1</td></tr></tbody>';
  eq(E.tableTsv(t), 'Ticker\tCost\nAAA\t0.10%\nB B\t1');
});
T('Copy table buttons appear above card tables with 3+ rows and copy their text (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const cats = await until(() => d2.getElementById('fbCats')), b = await until(() => cats.querySelector('button.tblCopy'));
    let got = null; Object.defineProperty(w2.navigator, 'clipboard', { configurable: true, value: { writeText: async x => { got = x; } } });
    b.click(); await until(() => got != null);
    eq(got.split('\n')[0], 'Category\tFunds\tAssets\tMedian cost\tCheapest'); eq(got.split('\n').length, 4);
  } finally { f.remove(); }
});

// ---- dec6 exp 92: pair tiles pick the rolling-correlation pair (Correlation) ----
T('Clicking a most-diversifying / most-similar tile shows that pair in the rolling chart (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' }, CCC: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, CCC'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelectorAll('#corrOut .corrPairPick').length === 2, 20000);
    const tile = [...d2.querySelectorAll('#corrOut .corrPairPick')].find(el => el.dataset.a + el.dataset.b !== 'AAABBB'); ok(tile, 'a tile with another pair');
    const a = tile.dataset.a, b = tile.dataset.b; tile.click();
    eq(d2.getElementById('corrPa').value + '/' + d2.getElementById('corrPb').value, a + '/' + b);
  } finally { f.remove(); }
});

// ---- dec6 exp 93: Overlap -> Correlation for the same pair ----
T('Overlap "Compare their returns" opens Correlation for the same two funds and runs it (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 75]], weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { holdings: [['X1', 50], ['X5', 50]], weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const b = await until(() => d2.getElementById('ovToCorr'), 20000); b.click();
    await until(() => d2.querySelector('#corrOut .corrPairPick'), 20000);
    eq(d2.getElementById('corrTickers').value, 'AAA, BBB'); ok(!d2.getElementById('tab-corr').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 94: partial months marked (Flows) ----
T('flowMonths: first and last months marked partial when the file starts late or ends early; full middle month not', (w, d, E) => {
  const M = E.flowMonths([{ d: '2027-11-15', f: 9 }, { d: '2027-12-01', f: 1 }, { d: '2027-12-31', f: 1 }, { d: '2028-01-03', f: -1 }, { d: '2028-01-31', f: -1 }]);
  eq(M.map(x => x.m + (x.partial ? '*' : '')).join(' '), '2027-11* 2027-12 2028-01');
});
T('Flows month table has a header, marks partial months and names best/worst among full months (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 10, 20 + i)).toISOString().slice(0, 10)).filter(dd => { const k = new Date(dd + 'T00:00:00Z').getUTCDay(); return k >= 1 && k <= 5; });
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, dd < '2027-12-01' ? 9e6 : dd < '2028-01-01' ? 1e6 : -1e6, 0, 0.01]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const c = await until(() => d2.querySelector('#flowOut .flowMonths'), 20000);
    eq(c.querySelectorAll('thead th').length, 4); eq((c.textContent.match(/\(partial\)/g) || []).length, 2);
    ok(/best 2027-12, worst 2027-12 \(full months only\)/.test(c.textContent), c.textContent.slice(0, 90));
  } finally { f.remove(); }
});

// ---- dec6 exp 95: first 10 listed funds into Correlation (Fund Browser) ----
T('Fund Browser "Correlate the first N listed" follows the filter and sort, then opens Correlation (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { BIG: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, DEAR: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' }, TIE: { weekly: weekly(3, 0.03), weeks_end: '2026-11-27' } });
    const real = w2.fetch.bind(w2); w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.getElementById('fbToCorr')); const cat = d2.getElementById('fbCat'); cat.value = 'Large Blend'; cat.dispatchEvent(new w2.Event('change'));
    const b = await until(() => /first 3 listed/.test((d2.getElementById('fbToCorr') || {}).textContent || '') && d2.getElementById('fbToCorr')); b.click();
    eq(d2.getElementById('corrTickers').value, 'BIG, DEAR, TIE'); ok(!d2.getElementById('tab-corr').hidden);
    await until(() => d2.querySelector('#corrOut .corrPairPick'), 20000);
  } finally { f.remove(); }
});

// ---- dec6 exp 96: beta vs the first fund (Correlation) ----
T('betaTo: twice the market moves gives 2, itself gives 1; gaps skipped', (w, d, E) => {
  const m = [0.01, -0.02, 0.03, 0.005, -0.01, 0.02, -0.015, 0.01, 0.002, NaN];
  near(E.betaTo(m.map(x => 2 * x + 0.001), m), 2, 1e-9); near(E.betaTo(m, m), 1, 1e-12);
});
T('betaTo: fewer than 8 shared weeks or a flat benchmark gives null', (w, d, E) => {
  eq(E.betaTo([1, 2, 3], [1, 2, 3]), null); eq(E.betaTo([1, 2, 3, 4, 5, 6, 7, 8], [1, 1, 1, 1, 1, 1, 1, 1]), null);
});
T('Correlation Return & risk table has a beta column; the first fund reads 1.00 (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const h = await until(() => d2.querySelector('#corrOut th.corrBetaH'), 20000); eq(h.textContent, 'Beta vs AAA');
    const c = d2.querySelectorAll('#corrOut td.corrBeta'); eq(c.length, 2); eq(c[0].textContent, '1.00'); ok(/^-?\d+\.\d\d$/.test(c[1].textContent), c[1].textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 97: Sector Weights -> Correlation for the same pair ----
T('Sector Weights "Compare their returns" runs Correlation for the same two funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 75]], weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { holdings: [['X1', 50], ['X5', 50]], weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const b = await until(() => d2.getElementById('secToCorr'), 20000); b.click();
    await until(() => d2.querySelector('#corrOut td.corrBeta'), 20000); eq(d2.getElementById('corrTickers').value, 'AAA, BBB'); ok(!d2.getElementById('tab-corr').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 98: up / down capture vs the first fund (Correlation) ----
T('captureVs: double the benchmark is 200% / 200%; only the gains is 100% / 0%', (w, d, E) => {
  const m = [0.01, -0.02, 0.03, -0.01, 0.02, -0.03, 0.01, -0.01, 0];
  const A = E.captureVs(m.map(x => 2 * x), m); near(A.up, 2, 1e-12); near(A.down, 2, 1e-12); eq(A.nUp + A.nDown, 8);
  const B = E.captureVs(m.map(x => Math.max(x, 0)), m); near(B.up, 1, 1e-12); near(B.down, 0, 1e-12);
});
T('captureVs: fewer than 4 up or 4 down weeks gives null', (w, d, E) => { eq(E.captureVs([1, 2, 3, 4, 5], [1, 1, 1, 1, -1]), null); });
T('Correlation table shows up/down capture; the first fund reads 100% / 100% (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelector('#corrOut th.corrCapH'), 20000);
    const c = d2.querySelectorAll('#corrOut td.corrCap'); eq(c.length, 2); eq(c[0].textContent, '100% / 100%'); ok(/^-?\d+% \/ -?\d+%$/.test(c[1].textContent), c[1].textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 99: Flows card -> Holdings Change for that fund ----
T('Flows card "Holdings changes" opens Holdings Change for that fund (stubbed series and history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    stubHist(w2, { AAA: HIST_AAA }); const histF = w2.fetch; flowFetch(w2, { AAA: days.map(dd => [dd, 1e6, 0, 0.01]) }); const flowF = w2.fetch;
    // the two stubs each 404 the other's tickerinside URLs, so route by path
    w2.fetch = (url, o) => (/\/api\/v1\/history\//.test(String(url)) ? histF : flowF)(url, o);
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const b = await until(() => d2.querySelector('#flowOut .flowToChg[data-t="AAA"]'), 20000); b.click();
    await until(() => d2.querySelector('#chgCard_AAA .stepChart'), 20000); eq(d2.getElementById('chgTickers').value, 'AAA'); ok(!d2.getElementById('tab-change').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 100: Holdings Change card -> Flows for that fund ----
T('Holdings Change card "Flows" opens Fund Flows for that fund (stubbed history and series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    stubHist(w2, { AAA: HIST_AAA }); const histF = w2.fetch; flowFetch(w2, { AAA: days.map(dd => [dd, 1e6, 0, 0.01]) }); const flowF = w2.fetch;
    w2.fetch = (url, o) => (/\/api\/v1\/history\//.test(String(url)) ? histF : flowF)(url, o);
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const b = await until(() => d2.querySelector('#chgCard_AAA .chgToFlow'), 20000); b.click();
    await until(() => [...d2.querySelectorAll('#flowOut .card h2')].some(h => h.textContent === 'AAA'), 20000);
    eq(d2.getElementById('flowTickers').value, 'AAA'); eq(d2.querySelector('.tab.active').dataset.tab, 'flows');
  } finally { f.remove(); }
});

// ---- dec6 exp 101: tracking error vs the first fund (Correlation) ----
T('trackingError: a constant gap is 0; alternating ±1% gaps over 8 weeks is about 7.7% a year', (w, d, E) => {
  const m = [0.01, -0.02, 0.03, 0.005, -0.01, 0.02, -0.015, 0.01];
  near(E.trackingError(m.map(x => x + 0.002), m), 0, 1e-12);
  near(E.trackingError(m.map((x, i) => x + (i % 2 ? 0.01 : -0.01)), m), Math.sqrt(8 * 1e-4 / 7 * 52), 1e-12);
});
T('trackingError: fewer than 8 shared weeks gives null', (w, d, E) => { eq(E.trackingError([1, 2, 3, NaN, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8]), null); });
T('Correlation table shows tracking error vs the first fund, blank for the first fund itself (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const h = await until(() => d2.querySelector('#corrOut th.corrTeH'), 20000); eq(h.textContent, 'Tracking error vs AAA');
    const c = d2.querySelectorAll('#corrOut td.corrTe'); eq(c[0].textContent, '—'); ok(/^\d+\.\d+%$/.test(c[1].textContent), c[1].textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 103: choose the benchmark for beta / capture / tracking error (Correlation) ----
T('Correlation benchmark picker: choosing BBB re-measures against it (BBB beta 1.00, its tracking error blank) (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const s = await until(() => d2.getElementById('corrBm'), 20000); eq(s.value, 'AAA');
    s.value = 'BBB'; s.dispatchEvent(new w2.Event('change'));
    eq(d2.querySelector('#corrOut th.corrBetaH').textContent, 'Beta vs BBB'); eq(d2.getElementById('corrBm').value, 'BBB');
    const b = d2.querySelectorAll('#corrOut td.corrBeta'), te = d2.querySelectorAll('#corrOut td.corrTe'); eq(b[1].textContent, '1.00'); eq(te[1].textContent, '—'); ok(te[0].textContent !== '—');
  } finally { f.remove(); }
});

// ---- dec6 exp 104: max cost filter (Fund Browser) ----
T('Fund Browser "Max cost %" keeps funds at or under it, hides ones without a cost, and clears back to all (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 6, funds: FBC.concat([{ ticker: 'NOCOST', category: 'Bonds' }]) }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    const m = d2.getElementById('fbMaxEr'), shown = () => [...d2.querySelectorAll('#fbOut tr[data-fbt]')].map(r => r.dataset.fbt).sort().join(' ');
    m.value = '0.2'; m.dispatchEvent(new w2.Event('input')); eq(shown(), 'BIG DEAR TIE'); ok(/3 of 6 funds/.test(d2.getElementById('fbOut').textContent));
    m.value = ''; m.dispatchEvent(new w2.Event('input')); eq(shown().split(' ').length, 6);
  } finally { f.remove(); }
});

// ---- dec6 exp 105: yearly alpha vs the benchmark (Correlation) ----
T('alphaVs: 2 × the benchmark plus 0.1% a week is +5.2% a year; itself is 0', (w, d, E) => {
  const m = [0.01, -0.02, 0.03, 0.005, -0.01, 0.02, -0.015, 0.01, 0.002];
  near(E.alphaVs(m.map(x => 2 * x + 0.001), m), 0.052, 1e-12); near(E.alphaVs(m, m), 0, 1e-12); eq(E.alphaVs([1, 2], [1, 2]), null);
});
T('Correlation table shows alpha per year; the benchmark itself reads +0.0% (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelector('#corrOut th.corrAlphaH'), 20000);
    const c = d2.querySelectorAll('#corrOut td.corrAlpha'); eq(c[0].textContent, '+0.0%'); ok(/^[+-]\d+\.\d%$/.test(c[1].textContent), c[1].textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 106: a link pasted into an open page applies (hash change) ----
T('parseLink: tab and decoded inputs; a bare tab name; nothing', (w, d, E) => {
  const L = E.parseLink('#tab-corr?corrTickers=SPY%2C+QQQ&x=1'); eq(L.tab, 'corr'); eq(L.q.corrTickers, 'SPY, QQQ'); eq(L.q.x, '1');
  eq(E.parseLink('#vol').tab, 'vol'); eq(E.parseLink('').tab, '');
});
T('Changing only the #hash to a Sector Weights link opens the tab, fills both boxes and runs it (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 75]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; f.contentWindow.location.hash = '#tab-sectors?secA=AAA&secB=BBB';
    await until(() => d2.querySelector('#secOut .secBreadthNote'), 20000);
    eq(d2.getElementById('secA').value + '/' + d2.getElementById('secB').value, 'AAA/BBB'); ok(!d2.getElementById('tab-sectors').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 107: "/" jumps to the open tab's first box; help lists it ----
T('Pressing / outside a box focuses the open tab\'s first input; the ? help lists / and clickable names', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.body.focus();
    d2.body.dispatchEvent(new w2.KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })); eq(d2.activeElement && d2.activeElement.id, 'ovA');
    d2.body.dispatchEvent(new w2.KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }));
    const h = d2.getElementById('kbdHelp'); ok(h && !h.hidden); ok(/first box of the open tab/.test(h.textContent) && /dotted-underlined name/.test(h.textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 108: the chosen benchmark survives a shared link (Correlation) ----
T('Correlation benchmark goes into the link and a link with it reopens measured against that fund (stubbed)', async () => {
  const data = { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } };
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubBatch(f.contentWindow, data);
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const s = await until(() => d2.getElementById('corrBm'), 20000); s.value = 'BBB'; s.dispatchEvent(new w2.Event('change'));
    ok(/corrBmWant=BBB/.test(w2.location.hash), w2.location.hash);
    const h = w2.location.hash; w2.location.hash = '#tab-overlap'; await until(() => !d2.getElementById('tab-overlap').hidden, 5000);
    d2.getElementById('corrBmWant').value = ''; d2.getElementById('corrOut').innerHTML = ''; w2.location.hash = h;
    await until(() => d2.querySelector('#corrOut th.corrBetaH'), 20000); eq(d2.querySelector('#corrOut th.corrBetaH').textContent, 'Beta vs BBB');
  } finally { f.remove(); }
});

// ---- dec6 exp 109: hide leveraged / inverse funds (Fund Browser) ----
T('Fund Browser "Hide leveraged / inverse" drops 3x, UltraPro and Bear funds and brings them back when cleared (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const funds = FBC.concat([{ ticker: 'LEV3', name: 'Direxion Daily Semiconductor Bull 3X Shares', expense_ratio: 0.9 }, { ticker: 'UPQ', name: 'ProShares UltraPro QQQ', expense_ratio: 0.95 }, { ticker: 'BEAR1', name: 'Some Bear 1X Fund' }, { ticker: 'PLAIN', name: 'Plain Growth ETF' }]);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: funds.length, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    const cb = d2.getElementById('fbNoLev'), shown = () => [...d2.querySelectorAll('#fbOut tr[data-fbt]')].map(r => r.dataset.fbt);
    cb.checked = true; cb.dispatchEvent(new w2.Event('change')); eq(shown().length, 6); ok(!shown().some(t => /LEV3|UPQ|BEAR1/.test(t)) && shown().includes('PLAIN'));
    cb.checked = false; cb.dispatchEvent(new w2.Event('change')); eq(shown().length, 9);
  } finally { f.remove(); }
});

// ---- dec6 exp 110: minimum size filter (Fund Browser) ----
T('Fund Browser "Min size $M" keeps funds with at least that much (net_assets or aum_b), hides unknown sizes (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const funds = FBC.concat([{ ticker: 'ISH', aum_b: 2.5, expense_ratio: 0.03 }]);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: funds.length, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    const m = d2.getElementById('fbMinAum'), shown = () => [...d2.querySelectorAll('#fbOut tr[data-fbt]')].map(r => r.dataset.fbt).sort().join(' ');
    m.value = '1000'; m.dispatchEvent(new w2.Event('input')); eq(shown(), 'BIG DEAR ISH');
    m.value = ''; m.dispatchEvent(new w2.Event('input')); eq(shown().split(' ').length, 6);
  } finally { f.remove(); }
});

// ---- dec6 exp 111: clear all Fund Browser filters ----
T('Fund Browser "Clear filters" empties search, category, cost, size and leveraged filters and lists every fund again (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    d2.getElementById('fbSearch').value = 'B'; d2.getElementById('fbMaxEr').value = '0.1'; d2.getElementById('fbMinAum').value = '50'; d2.getElementById('fbNoLev').checked = true;
    d2.getElementById('fbSearch').dispatchEvent(new w2.Event('input')); ok(d2.querySelectorAll('#fbOut tr[data-fbt]').length < 5);
    d2.getElementById('fbClear').click();
    eq(d2.querySelectorAll('#fbOut tr[data-fbt]').length, 5); eq(['fbSearch', 'fbMaxEr', 'fbMinAum', 'fbCat'].map(id => d2.getElementById(id).value).join(''), ''); ok(!d2.getElementById('fbNoLev').checked);
  } finally { f.remove(); }
});

// ---- dec6 exp 112: ProShares "Short" inverse funds count as inverse; short-term bond funds do not ----
T('Hide leveraged / inverse also drops ProShares Short and Short VIX funds but keeps short-term and short-treasury bond funds (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const funds = [{ ticker: 'SH', name: 'ProShares Short S&P500' }, { ticker: 'SVXY', name: 'ProShares Short VIX Short-Term Futures ETF' }, { ticker: 'VIXY', name: 'ProShares VIX Short-Term Futures ETF' }, { ticker: 'SHV', name: 'iShares Short Treasury Bond ETF' }, { ticker: 'VCSH', name: 'Vanguard Short-Term Corporate Bond ETF' }];
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: funds.length, funds }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    const cb = d2.getElementById('fbNoLev'); cb.checked = true; cb.dispatchEvent(new w2.Event('change'));
    eq([...d2.querySelectorAll('#fbOut tr[data-fbt]')].map(r => r.dataset.fbt).sort().join(' '), 'SHV VCSH VIXY');
  } finally { f.remove(); }
});

// ---- dec6 exp 113: the leveraged / inverse checkbox goes into shared links ----
T('Fund Browser link carries fbNoLev=1 when ticked and a link with it ticks the box again (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument, cb = d2.getElementById('fbNoLev'); d2.getElementById('fbIssuer').value = 'TestIssuer'; cb.checked = true; d2.getElementById('fbRun').click();
    ok(/fbNoLev=1/.test(w2.location.hash), w2.location.hash); const h = w2.location.hash;
    await until(() => d2.querySelector('#fbOut tr[data-fbt]') && !d2.getElementById('fbRun').disabled);
    cb.checked = false; d2.getElementById('fbRun').click(); ok(!/fbNoLev/.test(w2.location.hash), 'unticked stays out of the link');
    w2.location.hash = h; await until(() => cb.checked, 5000); ok(cb.checked);
  } finally { f.remove(); }
});

// ---- dec6 exp 114: when the worst drawdown bottomed and whether it recovered (Correlation) ----
T('ddEpisode: peak week 1, low week 3 (-28%), back above the peak in week 6', (w, d, E) => {
  const D = E.ddEpisode([0.1, 0.1, -0.2, -0.1, 0.2, 0.1, 0.1]);
  eq(D.peak, 1); eq(D.trough, 3); near(D.dd, 0.8 * 0.9 - 1, 1e-12); eq(D.rec, 6);
});
T('ddEpisode: still under water gives rec null; only gains gives no episode', (w, d, E) => {
  eq(E.ddEpisode([-0.1, 0.05]).rec, null); eq(E.ddEpisode([-0.1, 0.05]).peak, -1); eq(E.ddEpisode([0.01, 0.02]).trough, -1);
});
T('Correlation max drawdown cell names the low week and recovery (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const c = await until(() => d2.querySelector('#corrOut .ddWhen'), 20000); ok(/^low \d{4}-\d{2}-\d{2} · (not recovered|back in \d+w)$/.test(c.textContent), c.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 115: a fund's ten largest holdings inline (Fund Browser) ----
T('Fund Browser "Top 10" shows the largest holdings under the row with their total, and toggles closed (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, BIG = { holdings: Array.from({ length: 12 }, (_, i) => ['H' + i, 12 - i]) }; stubBatch(w2, { BIG });
    // one fund loads from the per-fund file (/api/v1/fund/big.json), not the batch endpoint
    const real = w2.fetch.bind(w2); w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /\/fund\/big\.json/.test(String(url)) ? new Response(JSON.stringify(BIG), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const b = await until(() => d2.querySelector('.fbBtn[data-act="h"][data-t="BIG"]')); b.click();
    const r = await until(() => { const x = d2.querySelector('#fbOut tr.fbTop'); return x && /top 10 of 12/.test(x.textContent) && x; }, 20000);
    ok(/= 75\.0% of the fund: H0 12\.0% · H1 11\.0%/.test(r.textContent), r.textContent.slice(0, 120)); ok(!/H10 /.test(r.textContent));
    b.click(); eq(d2.querySelectorAll('#fbOut tr.fbTop').length, 0);
  } finally { f.remove(); }
});

// ---- dec6 exp 116: issuer aliases ("SPDR" is filed as "State Street SPDR") ----
T('issuerAliases: SPDR / State Street / SSGA also try "State Street SPDR"; BlackRock tries iShares; others only themselves', (w, d, E) => {
  eq(E.issuerAliases('SPDR').join('|'), 'SPDR|State Street SPDR'); eq(E.issuerAliases(' ssga ').join('|'), 'ssga|State Street SPDR');
  eq(E.issuerAliases('BlackRock').join('|'), 'BlackRock|iShares'); eq(E.issuerAliases('State Street SPDR').join('|'), 'State Street SPDR'); eq(E.issuerAliases('Vanguard').join('|'), 'Vanguard');
});
T('Fund Browser: typing SPDR finds the funds filed under "State Street SPDR" (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), asked = [];
    w2.fetch = async (url, o) => { const m = String(url).match(/\/screen\?issuer=([^&]+)/); if (m) { const q = decodeURIComponent(m[1]); asked.push(q); return new Response(JSON.stringify(q === 'State Street SPDR' ? { total: 5, funds: FBC } : { total: 0, funds: [] }), { status: 200 }); } return /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'SPDR'; d2.getElementById('fbRun').click();
    await until(() => d2.querySelector('#fbOut tr[data-fbt]'));
    eq(asked.join('|'), 'SPDR|State Street SPDR'); ok(/State Street SPDR · 5 of 5 funds/.test(d2.getElementById('fbOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 117: more issuer aliases found by probing the live screen ----
T('issuerAliases: J.P. Morgan, Charles Schwab and ARK Invest also try the names the data uses', (w, d, E) => {
  eq(E.issuerAliases('J.P. Morgan')[1], 'JPMorgan'); eq(E.issuerAliases('JP Morgan')[1], 'JPMorgan'); eq(E.issuerAliases('Charles Schwab')[1], 'Schwab'); eq(E.issuerAliases('ARK Invest')[1], 'ARK');
  eq(E.issuerAliases('iShares by BlackRock')[1], 'iShares'); eq(E.issuerAliases('JPMorgan').length, 1);
});

// ---- dec6 exp 118: same fund in both Overlap boxes ----
T('Overlap with the same fund in A and B says so; two different funds show no such note (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, AAA = { holdings: [['X1', 60], ['X2', 39]] }; stubBatch(w2, { AAA, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const real = w2.fetch.bind(w2); w2.fetch = async (url, o) => /\/fund\/aaa\.json/.test(String(url)) ? new Response(JSON.stringify(AAA), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'aaa'; d2.getElementById('ovB').value = 'AAA '; d2.getElementById('ovRun').click();
    const n = await until(() => d2.querySelector('#ovOut .ovSame'), 20000); ok(/same fund \(AAA\)/.test(n.textContent));
    d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click(); await until(() => d2.getElementById('ovDiff'), 20000); ok(!d2.querySelector('#ovOut .ovSame'));
  } finally { f.remove(); }
});

// ---- dec6 exp 119: bond funds in Sector Weights (found live: TLT's Treasuries were called stocks) ----
T('isBondName: coupon-and-maturity names and agency pools are bonds; stock tickers are not', (w, d, E) => {
  ok(E.isBondName('US TREASURY 4.75% 2055-05-15')); ok(E.isBondName('UMBS 30YR TBA')); ok(E.isBondName('United States Treasury Bill'));
  ok(!E.isBondName('AAPL')); ok(!E.isBondName('BRK.B')); ok(!E.isBondName('TREASURE GLOBAL'));
});
T('Sector Weights flags a mostly-bond fund and no longer counts its bonds as stocks (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { BND1: { holdings: [['US TREASURY 4.75% 2055-05-15', 60], ['US TREASURY 4% 2030-01-31', 39]] }, AAA: { holdings: [['X1', 50], ['X2', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'BND1'; d2.getElementById('secB').value = 'AAA'; d2.getElementById('secRun').click();
    const n = await until(() => d2.querySelector('#secOut .secBondNote'), 20000); ok(/BND1 is mostly bonds \(100% of its listed holdings, e\.g\. US TREASURY 4\.75% 2055-05-15\)/.test(n.textContent), n.textContent.slice(0, 120));
    eq(d2.querySelectorAll('#secOut .secBondNote').length, 1); ok(/Stocks make up only 0% of BND1 and 100% of AAA/.test(d2.getElementById('secOut').textContent));
  } finally { f.remove(); }
});
T('isBondName: agency mortgage pools named with coupon and year only (as in AGG) are bonds', (w, d, E) => {
  ok(E.isBondName('fannie mae 2% 2051')); ok(E.isBondName('ginnie mae 5.5% 2053')); ok(E.isBondName('freddie mac 6% 2055')); ok(!E.isBondName('blackrock cash funds'));
});

// ---- dec6 exp 120: share of up weeks (Correlation) ----
T('upShare: 3 gains of 5 weeks with data is 60%; flat weeks are not gains; no data is null', (w, d, E) => {
  near(E.upShare([0.01, -0.02, 0.03, 0, 0.005, NaN]), 0.6, 1e-12); eq(E.upShare([NaN]), null);
});
T('Correlation Return & risk shows Up weeks as a percent per fund (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelector('#corrOut th.corrUpH'), 20000);
    const c = d2.querySelectorAll('#corrOut td.corrUp'); eq(c.length, 2); ok([...c].every(x => /^\d+%$/.test(x.textContent)), [...c].map(x => x.textContent).join());
  } finally { f.remove(); }
});

// ---- dec6 exp 121: an uncovered fund in Holdings Change points to Overlap ----
T('Holdings Change "not covered" card offers Compare its holdings, which puts the fund in Overlap A (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, {});
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'ZZQ'; d2.getElementById('chgRun').click();
    const b = await until(() => d2.querySelector('#chgOut .chgToOv[data-t="ZZQ"]'), 20000); b.click();
    eq(d2.getElementById('ovA').value, 'ZZQ'); ok(!d2.getElementById('tab-overlap').hidden); eq(d2.activeElement && d2.activeElement.id, 'ovB');
  } finally { f.remove(); }
});

// ---- dec6 exp 122: copy the listed tickers (Fund Browser) ----
T('Fund Browser "Copy N tickers" copies the listed tickers in table order, after the filter (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => d2.getElementById('fbCopyT')); const cat = d2.getElementById('fbCat'); cat.value = 'Large Blend'; cat.dispatchEvent(new w2.Event('change'));
    let got = null; Object.defineProperty(w2.navigator, 'clipboard', { configurable: true, value: { writeText: async x => { got = x; } } });
    const b = d2.getElementById('fbCopyT'); eq(b.textContent, 'Copy 3 tickers'); b.click(); await until(() => got != null); eq(got, 'BIG, DEAR, TIE');
  } finally { f.remove(); }
});

// ---- dec6 exp 123: Correlation -> Fund Flows for the same funds ----
T('Correlation "Flows for these" puts the funds in Fund Flows and runs it (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } }); const batchF = w2.fetch;
    flowFetch(w2, { AAA: days.map(dd => [dd, 1e6, 0, 0.01]), BBB: days.map(dd => [dd, -1e6, 0, -0.01]) }); const flowF = w2.fetch;
    w2.fetch = (url, o) => (/\/batch\?funds=/.test(String(url)) ? batchF : flowF)(url, o);
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const b = await until(() => d2.getElementById('corrToFlow'), 20000); b.click();
    await until(() => [...d2.querySelectorAll('#flowOut .card h2')].some(h => h.textContent === 'BBB'), 20000);
    eq(d2.getElementById('flowTickers').value, 'AAA, BBB'); eq(d2.querySelector('.tab.active').dataset.tab, 'flows');
  } finally { f.remove(); }
});

// ---- dec6 exp 124: Fund Flows -> Correlation for the same funds ----
T('Fund Flows with two funds offers "Correlation for these", which runs Correlation for them (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } }); const batchF = w2.fetch;
    flowFetch(w2, { AAA: days.map(dd => [dd, 1e6, 0, 0.01]), BBB: days.map(dd => [dd, -1e6, 0, -0.01]) }); const flowF = w2.fetch;
    w2.fetch = (url, o) => (/\/batch\?funds=/.test(String(url)) ? batchF : flowF)(url, o);
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, BBB'; d2.getElementById('flowRun').click();
    const b = await until(() => d2.getElementById('flowToCorr'), 20000); b.click();
    await until(() => d2.querySelector('#corrOut td.corrBeta'), 20000); eq(d2.getElementById('corrTickers').value, 'AAA, BBB');
  } finally { f.remove(); }
});

// ---- dec6 exp 125: click a calendar day to read its date and flow ----
T('Flow calendar: clicking a day shows its date and flow below and outlines it (stubbed series)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2027, 11, 6 + i)).toISOString().slice(0, 10)).filter(dd => { const k = new Date(dd + 'T00:00:00Z').getUTCDay(); return k >= 1 && k <= 5; });
    flowFetch(f.contentWindow, { AAA: days.map((dd, i) => [dd, (i + 1) * 1e6, 0, 0.01]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const c = await until(() => d2.querySelector('#flowOut .flowCal'), 20000), r = c.querySelectorAll('rect.calDay')[2];
    r.dispatchEvent(new f.contentWindow.MouseEvent('click', { bubbles: true }));
    ok(c.querySelector('.calRead').textContent.startsWith(days[2] + ' · +$3'), c.querySelector('.calRead').textContent);
    eq(c.querySelectorAll('rect.calDay[stroke]').length, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 126: cheapest fund in a category opens in Overlap ----
T('Fund Browser by category: clicking the cheapest fund puts it in Overlap A (stubbed screen)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 5, funds: FBC }), { status: 200 }) : /tickerinside\.com/.test(String(url)) ? new Response('{}', { status: 404 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const c = await until(() => d2.getElementById('fbCats')), cheap = c.querySelectorAll('.fbCatCheap');
    eq(cheap.length, 3, 'one per category with a cost figure'); eq(cheap[0].dataset.t, 'BIG'); cheap[0].click();
    eq(d2.getElementById('ovA').value, 'BIG'); eq(d2.activeElement && d2.activeElement.id, 'ovB');
  } finally { f.remove(); }
});

// ---- dec6 exp 127: names in "Moving in several ETFs" trace the holding ----
T('Holdings Change: clicking a name in "Moving in several ETFs" fills the trace for it (stubbed history)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA, BBB: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA, BBB'; d2.getElementById('chgRun').click();
    const el = await until(() => d2.querySelector('#chgSummary .chgH'), 20000), h = el.dataset.h; ok(h, 'a shared mover is listed');
    el.click(); eq(d2.getElementById('chgFind').value, h);
    d2.getElementById('chgFind').value = ''; el.dispatchEvent(new f.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); eq(d2.getElementById('chgFind').value, h);
  } finally { f.remove(); }
});

// ---- dec6 exp 128: two funds give one "Pair correlation" tile, not two identical ones ----
T('Correlation with two funds shows one "Pair correlation" tile (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => d2.querySelector('#corrOut .corrPairPick'), 20000); const P = d2.querySelectorAll('#corrOut .corrPairPick');
    eq(P.length, 1); ok(/Pair correlation/.test(P[0].textContent), P[0].textContent); ok(!/Most similar pair/.test(d2.getElementById('corrOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 129: Sectors says when A and B are the same fund ----
T('Sectors with the same fund in A and B says so; different funds do not (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), sec = { X1: 'Tech', X2: 'Tech', X3: 'Energy', X5: 'Health' };
    const funds = { AAA: { holdings: [['X1', 40], ['X2', 30], ['X3', 30]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } };
    w2.fetch = async (url, o) => { const u = String(url), m = u.match(/\/sec\/([a-z0-9.\-]+)\.json/), one = u.match(/\/fund\/([A-Za-z0-9.\-]+)\.json/);
      if (/\/batch\?funds=/.test(u)) return new Response(JSON.stringify({ funds }), { status: 200 });
      if (one && funds[one[1].toUpperCase()]) return new Response(JSON.stringify(funds[one[1].toUpperCase()]), { status: 200 });
      if (m) return sec[m[1].toUpperCase()] ? new Response(JSON.stringify({ sector: sec[m[1].toUpperCase()] }), { status: 200 }) : new Response('{}', { status: 404 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'aaa'; d2.getElementById('secB').value = 'AAA '; d2.getElementById('secRun').click();
    const n = await until(() => d2.querySelector('#secOut .secSame'), 20000); ok(/same fund \(AAA\)/.test(n.textContent), n.textContent);
    d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => d2.getElementById('secTilts'), 20000); ok(!d2.querySelector('#secOut .secSame'), 'no note for different funds');
  } finally { f.remove(); }
});

// ---- dec6 exp 130: Compute volatility with only a ticker typed loads the published prices ----
T('Volatility: pressing Compute with a ticker and no file fetches that ticker\'s prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, seen = [], real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => { seen.push(String(url)); return /-ohlc\.csv|tickerinside\.com/.test(String(url)) ? new Response('x', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'xlk'; d2.getElementById('volBench').value = ''; d2.getElementById('volRun').click();
    await until(() => seen.some(u => /XLK-ohlc\.csv/.test(u)), 10000); ok(seen.some(u => /XLK-ohlc\.csv/.test(u)), seen.join(','));
    await until(() => /No daily prices|Cannot read/.test(d2.getElementById('volOut').textContent), 10000);
    d2.getElementById('volFund').value = ''; d2.getElementById('volRun').click();
    ok(/Pick a fund OHLC CSV/.test((await until(() => /Pick a fund/.test(d2.getElementById('volOut').textContent) && d2.getElementById('volOut'), 5000)).textContent), 'no ticker keeps the hint');
  } finally { f.remove(); }
});

// ---- dec6 exp 131: Volatility works for any ETF with weekly returns (no daily file needed) ----
T('weeklyAsRows: weekly returns become a close-only series ending on the latest week; short or broken input gives null', (w, d, E) => {
  const r = Array.from({ length: 60 }, (_, i) => (i % 2 ? -0.01 : 0.01)), R = E.weeklyAsRows(r, '2027-12-03');
  eq(R.length, 61); eq(R[60].d, '2027-12-03'); eq(R[0].d, '2026-10-09'); eq(R[0].c, 100); near(R[1].c, 101, 1e-9); near(R[2].c, 101 * 0.99, 1e-9);
  ok(R.every(x => x.o === x.c && x.h === x.c && x.l === x.c), 'open = high = low = close'); eq(R.weekly, true); eq(R.partial, true);
  eq(E.weeklyAsRows(r.slice(0, 59), '2027-12-03'), null); eq(E.weeklyAsRows(r, 'soon'), null); eq(E.weeklyAsRows(r.map((x, i) => i === 3 ? -1 : x), '2027-12-03'), null);
});
T('weeklyAsRows: a gap in the middle keeps only the unbroken run that ends on the latest week', (w, d, E) => {
  const r = Array.from({ length: 100 }, () => 0.01); r[20] = NaN; const R = E.weeklyAsRows(r, '2027-12-03');
  eq(R.length, 80); eq(E.weeklyAsRows(r.map((x, i) => i === 99 ? NaN : x), '2027-12-03'), null);
});
T('Volatility: a ticker with no daily file falls back to weekly returns, close-based estimators only (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => { const u = String(url);
      if (/-ohlc\.csv/.test(u)) return new Response('<!DOCTYPE html>', { status: 404 });
      if (/\/fund\/AAA\.json/i.test(u)) return new Response(JSON.stringify({ weekly: weekly(1, 0.02), weeks_end: '2027-11-26' }), { status: 200 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'aaa'; d2.getElementById('volBench').value = ''; d2.getElementById('volRun').click();
    const n = await until(() => d2.querySelector('#volOut .weeklyNote'), 20000); ok(/Weekly data/.test(n.textContent) && /AAA/.test(n.textContent), n.textContent);
    eq([...d2.getElementById('volEstimator').options].map(o => o.value).join(','), 'HodgesTompkins,Raw,Skew,Kurtosis');
    ok(d2.querySelectorAll('#volOut svg').length > 3, 'charts drawn');
    d2.getElementById('volFund').value = 'ZZZ'; d2.getElementById('volRun').click();
    const e = await until(() => d2.querySelector('#volOut .err'), 20000); ok(/No daily prices for ZZZ/.test(e.textContent), e.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 132: the window box says "weeks" in weekly mode and "sessions" otherwise ----
T('Volatility: the window label reads "Window (weeks)" for a weekly fallback (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => { const u = String(url);
      if (/-ohlc\.csv/.test(u)) return new Response('<!DOCTYPE html>', { status: 404 });
      if (/\/fund\/AAA\.json/i.test(u)) return new Response(JSON.stringify({ weekly: weekly(1, 0.02), weeks_end: '2027-11-26' }), { status: 200 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument, lab = d2.querySelector('label[for="volWindow"]'); eq(lab.textContent, 'Window (sessions)');
    d2.getElementById('volFund').value = 'AAA'; d2.getElementById('volBench').value = ''; d2.getElementById('volRun').click();
    await until(() => d2.querySelector('#volOut .weeklyNote'), 20000); eq(lab.textContent, 'Window (weeks)');
  } finally { f.remove(); }
});

// ---- dec6 exp 133: weekly mode says "weekly" in the moves and normal-curve cards ----
T('Volatility weekly fallback: cards say "Biggest weekly moves" and "Weekly returns vs a normal curve" (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => { const u = String(url);
      if (/-ohlc\.csv/.test(u)) return new Response('<!DOCTYPE html>', { status: 404 });
      if (/\/fund\/AAA\.json/i.test(u)) return new Response(JSON.stringify({ weekly: weekly(1, 0.02), weeks_end: '2027-11-26' }), { status: 200 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'AAA'; d2.getElementById('volBench').value = ''; d2.getElementById('volRun').click();
    const c = await until(() => d2.getElementById('volExtremes'), 20000); eq(c.querySelector('h2').textContent, 'Biggest weekly moves');
    const t = d2.getElementById('volTails'); eq(t.querySelector('h2').textContent, 'Weekly returns vs a normal curve'); ok(/weekly returns/.test(t.querySelector('.meta').textContent), t.querySelector('.meta').textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 134: a window longer than the weekly history says so in weeks ----
T('Volatility weekly fallback: a window longer than the history says how many weeks there are (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => { const u = String(url);
      if (/-ohlc\.csv/.test(u)) return new Response('<!DOCTYPE html>', { status: 404 });
      if (/\/fund\/AAA\.json/i.test(u)) return new Response(JSON.stringify({ weekly: weekly(1, 0.02), weeks_end: '2027-11-26' }), { status: 200 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'AAA'; d2.getElementById('volBench').value = ''; d2.getElementById('volWindow').value = '200'; d2.getElementById('volRun').click();
    const m = await until(() => d2.querySelector('#volOut .weeklyShort'), 20000); ok(/AAA has only 156 weeks/.test(m.textContent) && /200-week window/.test(m.textContent), m.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 135: the weekly note names the ticker that has no daily file ----
T('Volatility weekly fallback: when only the benchmark lacks a daily file, the note names the benchmark (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), row = '2027-11-01,10,11,9,10,10,100\n', csv = 'Date,Open,High,Low,Close,Adj Close,Volume\n' + Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10) + ',10,11,9,10,10,100').join('\n');
    w2.fetch = async (url, o) => { const u = String(url);
      if (/AAA-ohlc\.csv/.test(u)) return new Response(csv, { status: 200 });
      if (/-ohlc\.csv/.test(u)) return new Response('<!DOCTYPE html>', { status: 404 });
      if (/\/fund\/(AAA|BBB)\.json/i.test(u)) return new Response(JSON.stringify({ weekly: weekly(u.includes('BBB') ? 2 : 1, 0.02), weeks_end: '2027-11-26' }), { status: 200 });
      return /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('volFund').value = 'AAA'; d2.getElementById('volBench').value = 'BBB'; d2.getElementById('volRun').click();
    const n = await until(() => d2.querySelector('#volOut .weeklyNote'), 20000); ok(/published for BBB,/.test(n.textContent) && !/published for AAA/.test(n.textContent), n.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 136: Fund Browser heading shows the issuer name properly capitalised ----
T('issuerLabel capitalises a lower-case typed name, keeps mixed case, prefers the file spelling', (w, d, E) => {
  const L = E.issuerLabel;
  eq(L([{ ticker: 'A' }], 'vanguard'), 'Vanguard');
  eq(L([{ ticker: 'A' }], 'global x'), 'Global X');
  eq(L([{ ticker: 'A' }], 'iShares'), 'iShares');
  eq(L([{ ticker: 'A', issuer: 'State Street SPDR' }], 'spdr'), 'State Street SPDR');
});
T('Fund Browser heading for a lower-case issuer is capitalised', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ as_of: '2026-12-01', total: 1, funds: [{ ticker: 'AAA', name: 'Alpha', net_assets: 2e9 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'testissuer'; d2.getElementById('fbRun').click();
    const h = await until(() => d2.querySelector('#fbOut h2'));
    ok(/^Testissuer · 1 of 1 funds/.test(h.textContent), h.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 137: a slow automatic Fund Browser load no longer overwrites a newer search ----
T('Fund Browser: the slower automatic first load does not overwrite the search the user ran after it', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), d2 = f.contentDocument;
    w2.fetch = async (url, o) => {
      const m = /\/screen\?issuer=([^&]*)/.exec(String(url)); if (!m) return real(url, o);
      const name = decodeURIComponent(m[1]); if (/^fast/i.test(name) === false) await new Promise(r => setTimeout(r, 900));
      return new Response(JSON.stringify({ as_of: '2026-12-01', total: 1, funds: [{ ticker: /^fast/i.test(name) ? 'FFF' : 'SSS', name: name }] }), { status: 200 });
    };
    d2.querySelector('[data-tab=funds]').click(); // starts the automatic load with the default issuer (slow in this stub)
    d2.getElementById('fbIssuer').value = 'fastco'; d2.getElementById('fbRun').click();
    await until(() => /Fastco/.test((d2.querySelector('#fbOut h2') || {}).textContent || ''), 5000);
    await new Promise(r => setTimeout(r, 1500)); // the slow load has finished by now
    ok(/Fastco/.test(d2.querySelector('#fbOut h2').textContent), d2.querySelector('#fbOut h2').textContent);
    ok(!/SSS/.test(d2.getElementById('fbOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 138: Overlap notes a fund whose listed holdings cover only part of it (found live: AGG vs SPY read 75% active share, nothing shared) ----
T('listedCoverageNote: under 90% of the fund listed gives a note with the share; 90%+ or no weights gives none', (w, d, E) => {
  ok(/AGG<\/b>'s 200 listed holdings add up to only 50\.4% of the fund/.test(E.listedCoverageNote('AGG', 200, 50.4)));
  eq(E.listedCoverageNote('SPY', 503, 99.8), null); eq(E.listedCoverageNote('X', 10, 90), null); eq(E.listedCoverageNote('X', 0, 0), null);
});
T('Overlap shows the partial-listing note for a half-listed fund only (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { HALF: { holdings: [['X1', 30], ['X2', 20]] }, FULL: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'HALF'; d2.getElementById('ovB').value = 'FULL'; d2.getElementById('ovRun').click();
    await until(() => d2.getElementById('ovDiff'), 20000);
    const t = d2.getElementById('ovOut').textContent;
    ok(/HALF's 2 listed holdings add up to only 50\.0% of the fund/.test(t)); ok(!/FULL's 2 listed holdings/.test(t));
  } finally { f.remove(); }
});

// ---- dec6 exp 139: Correlation says how many tickers were typed when there are too many ----
T('Correlation with 11 tickers says 11 were entered and which to drop; duplicates are not counted', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'a b c d e f g h i j k a'; d2.getElementById('corrRun').click();
    const n = await until(() => d2.querySelector('#corrOut .corrCount'), 5000);
    eq(n.textContent, '11'); ok(/remove 1 \(for example K\)/.test(d2.getElementById('corrOut').textContent));
    d2.getElementById('corrTickers').value = 'spy'; d2.getElementById('corrRun').click();
    await until(() => !d2.querySelector('#corrOut .corrCount'), 5000); ok(/^Enter 2–10 tickers\.$/.test(d2.getElementById('corrOut').textContent.trim()));
  } finally { f.remove(); }
});

// ---- dec6 exp 140: Flows names the tickers past 12 instead of dropping them silently ----
T('Flows with 13 tickers says which one was left out; 12 or fewer shows no such note', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10)), ser = {};
    'ABCDEFGHIJKLM'.split('').forEach((c, i) => { ser['T' + c] = days.map(dd => [dd, 1e6 * (i + 1), 0, 0.1]); });
    flowFetch(f.contentWindow, ser);
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = Object.keys(ser).join(', '); d2.getElementById('flowRun').click();
    const n = await until(() => d2.querySelector('#flowOut .flowCut'), 20000);
    ok(/up to 12 funds: left out TM\./.test(n.textContent), n.textContent);
    d2.getElementById('flowTickers').value = 'TA, TB'; d2.getElementById('flowRun').click();
    await until(() => !d2.querySelector('#flowOut .flowCut') && d2.querySelector('#flowOut .card'), 20000); ok(true);
  } finally { f.remove(); }
});

// ---- dec6 exp 141: Holdings Change names the tickers past 10 instead of dropping them silently ----
T('Holdings Change with 11 tickers says which one was left out; one ticker shows no such note', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA, B1, B2, B3, B4, B5, B6, B7, B8, B9, ZLAST'; d2.getElementById('chgRun').click();
    const n = await until(() => d2.querySelector('#chgOut .chgCut'), 20000); ok(/up to 10 funds: left out ZLAST\./.test(n.textContent), n.textContent);
    await until(() => d2.querySelector('#chgCard_AAA .chgTurn'), 20000);
    d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    await until(() => !d2.querySelector('#chgOut .chgCut') && d2.querySelector('#chgCard_AAA .chgTurn'), 20000); ok(true);
  } finally { f.remove(); }
});

// ---- dec6 exp 142: Overlap explains why the cost of the difference is above the dearer fund's own fee ----
T('Overlap cost of the difference explains a figure above the fund fee (stubbed holdings)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]], expense_ratio: 0.1 }, BBB: { holdings: [['X1', 50], ['X5', 50]], expense_ratio: 0.5 } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const w = await until(() => d2.querySelector('#ovOut .ovFee .aerWhy'), 20000);
    ok(/more than BBB's own 0\.50% because the shared 25% is already available for 0\.10% in AAA/.test(w.textContent), w.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 143: ⇄ Swap A and B on Overlap and Sectors ----
T('Overlap Swap exchanges A and B and reruns, so the first fund card is now B (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    await until(() => d2.querySelector('#ovOut .grid2 .card h2'), 20000); eq(d2.querySelector('#ovOut .grid2 .card h2').textContent, 'AAA');
    d2.getElementById('ovSwap').click(); eq(d2.getElementById('ovA').value, 'BBB'); eq(d2.getElementById('ovB').value, 'AAA');
    await until(() => (d2.querySelector('#ovOut .grid2 .card h2') || {}).textContent === 'BBB', 20000); ok(true);
  } finally { f.remove(); }
});
T('Sectors Swap with no result on screen only exchanges the boxes', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const d2 = f.contentDocument; d2.getElementById('secOut').innerHTML = ''; d2.getElementById('secA').value = 'QQQ'; d2.getElementById('secB').value = 'SPY';
    d2.getElementById('secSwap').click(); eq(d2.getElementById('secA').value, 'SPY'); eq(d2.getElementById('secB').value, 'QQQ'); eq(d2.getElementById('secOut').textContent, '');
  } finally { f.remove(); }
});

// ---- dec6 exp 144: Enter in an input box runs the tab ----
T('Enter in Overlap ETF B and in the Correlation box runs the tab; other keys do not', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, d2 = f.contentDocument, hits = [];
    ['ovRun', 'corrRun'].forEach(id => { d2.getElementById(id).onclick = () => hits.push(id); });
    const key = (id, k) => d2.getElementById(id).dispatchEvent(new w2.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    key('ovB', 'a'); eq(hits.length, 0);
    key('ovB', 'Enter'); key('corrTickers', 'Enter'); eq(hits.join(','), 'ovRun,corrRun');
  } finally { f.remove(); }
});

// ---- dec6 exp 145: Flows puts a missing fund's message first and no longer blames QQQ for every fund ----
T('Flows: a fund with no series is reported above the cards, without the QQQ example', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, VVV'; d2.getElementById('flowRun').click();
    await until(() => d2.querySelector('#flowOut .card'), 20000);
    const err = [...d2.querySelectorAll('#flowOut p.err')].find(p => /VVV/.test(p.textContent));
    ok(err && /no flow series for VVV/.test(err.textContent) && !/QQQ/.test(err.textContent), err && err.textContent);
    ok(err.compareDocumentPosition(d2.querySelector('#flowOut .card')) & 4, 'message comes before the first card');
  } finally { f.remove(); }
});

// ---- dec6 exp 146: Overlap opens Volatility with A as the fund and B as the benchmark ----
T('Overlap "Volatility, A vs B" fills the Volatility boxes, opens the tab and loads prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const b = await until(() => d2.getElementById('ovToVol'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    b.click(); eq(d2.getElementById('volFund').value, 'AAA'); eq(d2.getElementById('volBench').value, 'BBB'); eq(ran, 1);
    ok(!d2.getElementById('tab-vol').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 147: Sectors opens Volatility with A as the fund and B as the benchmark ----
T('Sectors "Volatility, A vs B" fills the Volatility boxes, opens the tab and loads prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const b = await until(() => d2.getElementById('secToVol'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    b.click(); eq(d2.getElementById('volFund').value, 'AAA'); eq(d2.getElementById('volBench').value, 'BBB'); eq(ran, 1);
    ok(!d2.getElementById('tab-vol').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 148: "move alike" needs a correlation of at least 0.5 (found live: SPY/GLD at 0.23) ----
T('alikeButDifferent: a weak correlation with no shared holdings is not called alike; 0.5 or more still is', (w, d, E) => {
  eq(E.alikeButDifferent(['SPY', 'GLD'], [[1, 0.23], [0.23, 1]], [[100, 0], [0, 100]]), null);
  const X = E.alikeButDifferent(['SPY', 'QQQ'], [[1, 0.5], [0.5, 1]], [[100, 0], [0, 100]]); eq(X.a + X.b, 'SPYQQQ');
});

// ---- dec6 exp 149: Correlation builds weekly returns from a daily price file when TickerInside has too few (SOXL) ----
T('weeklyFromDaily: last close per week end, hand-checked; a week with no session is NaN; bad end gives null', (w, d, E) => {
  const r = E.weeklyFromDaily([{ d: '2027-01-01', c: 100 }, { d: '2027-01-08', c: 110 }, { d: '2027-01-14', c: 121 }], '2027-01-15', 2);
  near(r[0], 0.1, 1e-12); near(r[1], 0.1, 1e-12);
  const g = E.weeklyFromDaily([{ d: '2027-01-01', c: 100 }, { d: '2027-01-14', c: 121 }], '2027-01-15', 2); ok(Number.isNaN(g[0])); near(g[1], 0.21, 1e-12);
  eq(E.weeklyFromDaily([{ d: '2027-01-01', c: 100 }], 'soon', 2), null);
});
T('Correlation includes a fund with few weekly returns via its daily price file and says so (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' }, LEV: { weekly: weekly(3, 0.03, 5), weeks_end: '2026-11-27' } });
    const rows = ['Date,Open,High,Low,Close']; let c = 100;
    for (let t = Date.parse('2023-10-02'); t <= Date.parse('2026-11-27'); t += 864e5) { const dd = new Date(t), wd = dd.getUTCDay(); if (wd === 0 || wd === 6) continue; c *= 1 + 0.01 * Math.sin(t / 864e5); rows.push(`${dd.toISOString().slice(0, 10)},${c},${c},${c},${c}`); }
    const inner = w2.fetch; w2.fetch = async (url, o) => /LEV-ohlc\.csv/.test(String(url)) ? new Response(rows.join('\n'), { status: 200 }) : /-ohlc\.csv/.test(String(url)) ? new Response('', { status: 404 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, LEV, BBB'; d2.getElementById('corrRun').click();
    await until(() => /built from the daily price file/.test(d2.getElementById('corrOut').textContent), 20000);
    ok(/weekly returns of LEV are built from the daily price file \(weekly closes to 2026-11-27\)/.test(d2.getElementById('corrOut').textContent));
    ok(!/LEV left out/.test(d2.getElementById('corrOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 150: Overlap Returns & risk uses a daily price file for a fund with too few weekly returns ----
T('Overlap compares returns for a fund with no weekly returns via its daily price file and says so (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { holdings: [['X1', 50], ['X2', 50]], weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, LEV: { holdings: [['X1', 50], ['X5', 50]] } });
    const rows = ['Date,Open,High,Low,Close']; let c = 100;
    for (let t = Date.parse('2023-10-02'); t <= Date.parse('2026-11-27'); t += 864e5) { const dd = new Date(t), wd = dd.getUTCDay(); if (wd === 0 || wd === 6) continue; c *= 1 + 0.01 * Math.sin(t / 864e5); rows.push(`${dd.toISOString().slice(0, 10)},${c},${c},${c},${c}`); }
    const inner = w2.fetch; w2.fetch = async (url, o) => /LEV-ohlc\.csv/.test(String(url)) ? new Response(rows.join('\n'), { status: 200 }) : /-ohlc\.csv/.test(String(url)) ? new Response('', { status: 404 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'LEV'; d2.getElementById('ovRun').click();
    const n = await until(() => d2.querySelector('#ovOut .ovBuilt'), 20000);
    ok(/Weekly returns of LEV are built from its daily price file/.test(n.textContent)); ok(!/Return comparison unavailable/.test(d2.getElementById('ovOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 151: Volatility links to Overlap and Correlation for the fund and its benchmark ----
T('Volatility "Compare holdings" and "Correlation" open those tabs with the fund and benchmark; no benchmark, no links', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-vol?volFund=JPM&volBench=SPY&volWindow=20'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF && f.contentWindow.ETF.volState.bench && f.contentDocument.querySelector('#volOut .volToOv'), 30000);
    const d2 = f.contentDocument; const hits = []; d2.getElementById('ovRun').onclick = () => hits.push('ov'); d2.getElementById('corrRun').onclick = () => hits.push('corr');
    d2.querySelector('#volOut .volToOv').click(); eq(d2.getElementById('ovA').value + '/' + d2.getElementById('ovB').value, 'JPM/SPY'); ok(!d2.getElementById('tab-overlap').hidden);
    d2.querySelector('#volOut .volToCorr').click(); eq(d2.getElementById('corrTickers').value, 'JPM, SPY'); eq(hits.join(','), 'ov,corr');
    d2.getElementById('volBench').value = ''; d2.getElementById('volRepo').click();
    await until(() => !f.contentWindow.ETF.volState.bench && d2.querySelector('#volOut .card'), 30000); ok(!d2.querySelector('#volOut .volToOv'));
  } finally { f.remove(); }
});

// ---- dec6 exp 152: Overlap explains a fund-facts column of dashes ----
T('Overlap notes when one fund has no fund facts at all, and only for that fund (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]], expense_ratio: 0.1 }, NOF: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'NOF'; d2.getElementById('ovRun').click();
    const n = await until(() => d2.querySelector('#ovOut .ovNoFacts'), 20000);
    ok(/no fund facts \(cost, assets, returns\) for NOF/.test(n.textContent)); eq(d2.querySelectorAll('#ovOut .ovNoFacts').length, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 153: Fund Browser greys out Flows for SEC-filed funds (found live: every Direxion fund offered Flows, none has any) ----
T('Fund Browser disables Flows for a fund whose holdings come from SEC filings, keeps it for others (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 2, funds: [{ ticker: 'LEV', name: 'Lev 3X', layer: 'sec_nport_derivatives', net_assets: 2e9 }, { ticker: 'DAY', name: 'Daily', layer: 'issuer', net_assets: 1e9 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const lev = await until(() => d2.querySelector('.fbBtn[data-act="f"][data-t="LEV"]'), 20000);
    ok(lev.disabled); ok(/SEC filings/.test(lev.title)); ok(!d2.querySelector('.fbBtn[data-act="f"][data-t="DAY"]').disabled);
  } finally { f.remove(); }
});

// ---- dec6 exp 154: Correlation also takes a ticker TickerInside does not cover (a stock) when a daily price file exists ----
T('Correlation includes an uncovered ticker through its daily price file; an uncovered one without a file is still left out (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const rows = ['Date,Open,High,Low,Close']; let c = 50;
    for (let t = Date.parse('2023-10-02'); t <= Date.parse('2026-11-27'); t += 864e5) { const dd = new Date(t), wd = dd.getUTCDay(); if (wd === 0 || wd === 6) continue; c *= 1 + 0.012 * Math.cos(t / 864e5); rows.push(`${dd.toISOString().slice(0, 10)},${c},${c},${c},${c}`); }
    const inner = w2.fetch; w2.fetch = async (url, o) => /STK-ohlc\.csv/.test(String(url)) ? new Response(rows.join('\n'), { status: 200 }) : /-ohlc\.csv/.test(String(url)) ? new Response('', { status: 404 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, STK, BBB, NOPE'; d2.getElementById('corrRun').click();
    await until(() => /built from the daily price file/.test(d2.getElementById('corrOut').textContent), 20000);
    const t = d2.getElementById('corrOut').textContent;
    ok(/weekly returns of STK are built from the daily price file/.test(t)); ok(/NOPE left out: No data/.test(t)); ok(!/STK left out/.test(t));
  } finally { f.remove(); }
});

// ---- dec6 exp 155: Correlation says how to get a missing ticker in (start.bat) ----
T('Correlation names tickers with no daily file either and points to start.bat; none missing, no such note (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const inner = w2.fetch; w2.fetch = async (url, o) => /-ohlc\.csv/.test(String(url)) ? new Response('', { status: 404 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB, NOPE'; d2.getElementById('corrRun').click();
    await until(() => /start\.bat/.test(d2.getElementById('corrOut').textContent), 20000);
    ok(/no daily price file for NOPE either: a plain web host has only SOXL, SOXX, JPM, SPY; start the dashboard with start\.bat/.test(d2.getElementById('corrOut').textContent));
    d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    await until(() => !/NOPE/.test(d2.getElementById('corrOut').textContent) && d2.querySelector('#corrOut .card'), 20000); ok(!/start\.bat/.test(d2.getElementById('corrOut').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 156: the keyboard help lists Enter-to-run ----
T('Keyboard help lists "Enter in a ticker box — run the tab"', (w, d, E) => {
  E.toggleHelp(true); const h = d.getElementById('kbdHelp');
  ok(/Enter in a ticker box\s*run the tab/.test(h.textContent), h.textContent.slice(0, 200)); E.toggleHelp(false);
});

// ---- dec6 exp 157: Correlation says up front that leveraged funds and stocks can be filled in from daily prices ----
T('Correlation tab explains the daily-price fill-in before any run', (w, d) => {
  const p = d.querySelector('#tab-corr .corrHelp'); ok(p);
  ok(/filled in from its daily price file/.test(p.textContent) && /SOXL, SOXX, JPM and SPY on the web page/.test(p.textContent) && /start\.bat/.test(p.textContent));
});

// ---- dec6 exp 158: Fund Browser shows the holdings date of funds whose holdings are over a month old ----
T('staleHoldings: days behind the list date when over 31, else 0; bad dates give 0', (w, d, E) => {
  eq(E.staleHoldings('2026-07-31', '2026-12-04'), 126); eq(E.staleHoldings('2026-11-20', '2026-12-04'), 0); eq(E.staleHoldings('', '2026-12-04'), 0);
});
T('Fund Browser marks a fund with months-old holdings and leaves a fresh one alone (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ as_of: '2026-12-04', total: 2, funds: [{ ticker: 'OLD', name: 'Old', positions: 30, report_date: '2026-07-31', net_assets: 2e9 }, { ticker: 'NEW', name: 'New', positions: 50, report_date: '2026-12-03', net_assets: 1e9 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const s = await until(() => d2.querySelector('#fbOut .fbStale'), 20000);
    eq(s.textContent, 'as of 2026-07-31'); ok(/126 days before/.test(s.title)); eq(d2.querySelectorAll('#fbOut .fbStale').length, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 159: Holdings Change hides "Flows →" for quarterly SEC-filed funds (found live: VOO offered Flows, has none) ----
T('Holdings Change shows Flows for a daily-file fund and hides it for a quarterly SEC one (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA, QQ: { ...HIST_AAA, quarterly: true } });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA, QQ'; d2.getElementById('chgRun').click();
    await until(() => d2.querySelector('#chgCard_QQ .chgTurn, #chgCard_QQ .card'), 20000); await until(() => d2.querySelector('#chgCard_AAA .chgToFlow'), 20000);
    ok(!d2.querySelector('#chgCard_QQ .chgToFlow')); ok(/quarterly SEC reports/.test(d2.getElementById('chgCard_QQ').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 160: Overlap by sector lists the catch-all "smaller shared holdings" row last (found live: SPY vs VOO put it on top) ----
T('Overlap by sector puts "Smaller shared holdings (not classified)" last even when it is the largest (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const H = [...Array.from({ length: 40 }, (_, i) => ['B' + i, 1]), ...Array.from({ length: 60 }, (_, i) => ['S' + i, 0.99])];
    stubBatch(f.contentWindow, { AAA: { holdings: H }, BBB: { holdings: H } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    await until(() => d2.querySelectorAll('#ovOut .sector-row .sector-name').length >= 2, 30000);
    const names = [...d2.querySelectorAll('#ovOut .sector-row .sector-name')].map(e => e.textContent);
    eq(names[names.length - 1], 'Smaller shared holdings (not classified)'); ok(names.length >= 2 && names[0] !== names[names.length - 1]);
  } finally { f.remove(); }
});

// ---- dec6 exp 161: Sectors "Largest group" names a real sector, not a catch-all (found live: AGG showed "Smaller holdings (not classified)") ----
T('Sectors Largest group skips Unclassified when a real sector exists (stubbed sector lookup)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { holdings: [['X1', 30], ['X2', 40], ['X3', 30]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const inner = w2.fetch; w2.fetch = async (url, o) => /\/sec\/x1\.json/.test(String(url)) ? new Response(JSON.stringify({ sector: 'Information Technology' }), { status: 200 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /Largest group, AAA/.test(d2.getElementById('secOut').textContent), 30000);
    const t = d2.getElementById('secOut').textContent; ok(/30\.0%Largest group, AAAInformation Technology/.test(t), t.slice(0, 400));
  } finally { f.remove(); }
});

// ---- dec6 exp 162: Sectors table lists real groups before catch-alls (Unclassified, not classified, not stocks) ----
T('Sectors table puts Unclassified after a smaller real sector (stubbed sector lookup)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { holdings: [['X1', 30], ['X2', 40], ['X3', 30]] }, BBB: { holdings: [['X1', 20], ['X5', 80]] } });
    const inner = w2.fetch; w2.fetch = async (url, o) => /\/sec\/x1\.json/.test(String(url)) ? new Response(JSON.stringify({ sector: 'Information Technology' }), { status: 200 }) : inner(url, o);
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /Largest group, AAA/.test(d2.getElementById('secOut').textContent), 30000);
    const names = [...d2.querySelectorAll('#secOut .sector-name')].map(e => e.textContent.trim());
    ok(names.indexOf('Information Technology') >= 0 && names.indexOf('Information Technology') < names.indexOf('Unclassified'), names.join(' | '));
  } finally { f.remove(); }
});

// ---- dec6 exp 163: the no-flows message covers trusts of iShares/SPDR too (found live: GLD and IAU) ----
T('Flows no-series message names trusts and SEC-only funds whoever issues them (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, GLDX'; d2.getElementById('flowRun').click();
    const p = await until(() => [...d2.querySelectorAll('#flowOut p.err')].find(x => /GLDX/.test(x.textContent)), 20000);
    ok(/trusts \(gold, bitcoin: GLD, IAU\) have none, whoever issues them/.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 164: the Flows tab's upfront note covers trusts and SEC-only funds of any issuer ----
T('Flows upfront note names SEC-filed funds and trusts (GLD, IAU) and points to Holdings Change', (w, d) => {
  const p = d.querySelector('#tab-flows .flowUpfront').closest('p'); ok(p);
  ok(/trusts \(gold such as GLD and IAU, bitcoin\) have none, whoever issues them/.test(p.textContent) && /Holdings Change tab/.test(p.textContent));
});

// ---- dec6 exp 165: Overlap and Sectors explain "No data" for a stock or uncovered ticker ----
T('Overlap with an uncovered ticker explains that TickerInside covers ETFs only; Sectors says the same (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'STK'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    await until(() => /No data for STK/.test(d2.getElementById('ovOut').textContent), 20000);
    ok(/No data for STK — TickerInside covers ETFs only/.test(d2.getElementById('ovOut').textContent));
    d2.getElementById('secA').value = 'STK'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /No data for STK — TickerInside covers ETFs only/.test(d2.getElementById('secOut').textContent), 20000); ok(true);
  } finally { f.remove(); }
});

// ---- dec6 exp 166: Fund Browser "Fresh holdings only" filter ----
T('Fund Browser Fresh holdings only hides months-old filings and Clear brings them back (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ as_of: '2026-12-04', total: 2, funds: [{ ticker: 'OLD', name: 'Old', report_date: '2026-07-31', net_assets: 2e9 }, { ticker: 'NEW', name: 'New', report_date: '2026-12-03', net_assets: 1e9 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    await until(() => /2 of 2 funds/.test((d2.querySelector('#fbOut h2') || {}).textContent || ''), 20000);
    const box = d2.getElementById('fbFresh'); box.checked = true; box.onchange();
    ok(/1 of 2 funds/.test(d2.querySelector('#fbOut h2').textContent)); ok(!d2.querySelector('.fbBtn[data-t="OLD"]'));
    d2.getElementById('fbClear').click(); ok(!box.checked); ok(/2 of 2 funds/.test(d2.querySelector('#fbOut h2').textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 167: Fund Browser summary counts funds with old holdings ----
T('Fund Browser summary says how many listed funds have holdings over a month old (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ as_of: '2026-12-04', total: 3, funds: [{ ticker: 'OLD', report_date: '2026-07-31' }, { ticker: 'OLD2', report_date: '2026-09-30' }, { ticker: 'NEW', report_date: '2026-12-03' }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const n = await until(() => d2.querySelector('#fbOut .fbStaleN'), 20000); eq(n.textContent, '2 with holdings over a month old');
  } finally { f.remove(); }
});

// ---- dec6 exp 168: "Moving in several ETFs" says when no fund actually traded (moves are price drift) ----
T('chgAllDrift: every shown step traded under 0.05 pp is drift; one real trade or a missing figure is not', (w, d, E) => {
  const S = tp => ({ sel: null, period: 'latest', steps: [{ traded_pp: 5 }, { traded_pp: tp }] });
  eq(E.chgAllDrift([S(0), S(0.01)]), true); eq(E.chgAllDrift([S(0), S(0.3)]), false); eq(E.chgAllDrift([S(0), S(null)]), false); eq(E.chgAllDrift([]), false);
  eq(E.chgAllDrift([{ sel: 0, steps: [{ traded_pp: 0 }, { traded_pp: 9 }] }]), true); eq(E.chgAllDrift([{ sel: null, period: '3m', steps: [{ traded_pp: 0 }] }]), false);
});

// ---- dec6 exp 169: Fund Browser "Vol" opens the fund in Volatility ----
T('Fund Browser Vol button puts the fund in Volatility, opens the tab and loads prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 1, funds: [{ ticker: 'AAA', name: 'Alpha' }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const b = await until(() => d2.querySelector('.fbBtn[data-act="v"][data-t="AAA"]'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    d2.getElementById('volBench').value = 'SPY'; b.click();
    eq(d2.getElementById('volFund').value, 'AAA'); eq(d2.getElementById('volBench').value, 'SPY'); eq(ran, 1); ok(!d2.getElementById('tab-vol').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 170: the different-dates warning says how many days apart the holdings files are ----
T('Overlap different-dates warning gives the gap in days (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]], holdings_as_of: '2026-09-30' }, BBB: { holdings: [['X1', 50], ['X5', 50]], holdings_as_of: '2026-12-03' } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const g = await until(() => d2.querySelector('#ovOut .dateGap'), 20000); eq(g.textContent, '64 days apart');
  } finally { f.remove(); }
});

// ---- dec6 exp 171: Holdings Change cards link to Volatility ----
T('Holdings Change "Volatility" puts the fund in Volatility and loads prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const b = await until(() => d2.querySelector('#chgCard_AAA .chgToVol'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    b.click(); eq(d2.getElementById('volFund').value, 'AAA'); eq(ran, 1); ok(!d2.getElementById('tab-vol').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 172: Flows cards link to Volatility ----
T('Flows card "Volatility" puts the fund in Volatility and loads prices (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    const b = await until(() => d2.querySelector('#flowOut .flowToVol[data-t="AAA"]'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    b.click(); eq(d2.getElementById('volFund').value, 'AAA'); eq(ran, 1); ok(!d2.getElementById('tab-vol').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 173: Fund Browser summary says how many funds the cost figures cover ----
T('Fund Browser summary notes cost coverage when some funds have no cost (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds: [{ ticker: 'A1', expense_ratio: 0.5 }, { ticker: 'A2', expense_ratio: null }, { ticker: 'A3' }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const n = await until(() => d2.querySelector('#fbOut .fbCostN'), 20000); eq(n.textContent, '(cost known for 1 of 3)');
  } finally { f.remove(); }
});

// ---- dec6 exp 175: Correlation Return & risk names open the fund in Volatility ----
T('Correlation Return & risk: clicking a fund name (or Enter on it) opens it in Volatility (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow; stubBatch(w2, { AAA: { weekly: weekly(1, 0.02), weeks_end: '2026-11-27' }, BBB: { weekly: weekly(2, 0.04), weeks_end: '2026-11-27' } });
    const d2 = f.contentDocument; d2.getElementById('corrTickers').value = 'AAA, BBB'; d2.getElementById('corrRun').click();
    const n = await until(() => d2.querySelector('#corrOut .corrToVol[data-t="BBB"]'), 20000); let ran = 0; d2.getElementById('volRepo').onclick = () => { ran++; };
    n.click(); eq(d2.getElementById('volFund').value, 'BBB'); eq(ran, 1); ok(!d2.getElementById('tab-vol').hidden);
    d2.querySelector('#corrOut .corrToVol[data-t="AAA"]').dispatchEvent(new w2.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); eq(d2.getElementById('volFund').value, 'AAA'); eq(ran, 2);
  } finally { f.remove(); }
});

// ---- dec6 exp 176: Sectors looks up holdings past the top 60 until 95% of the weight is covered (cap 150) ----
T('Sectors classifies 95 of 100 equal holdings (was 60) and caps a 300-holding fund at 150 (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: Array.from({ length: 100 }, (_, i) => ['H' + i, 1]) }, BBB: { holdings: Array.from({ length: 300 }, (_, i) => ['K' + i, 1 / 3]) } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /holdings classified/.test(d2.getElementById('secOut').textContent), 30000);
    ok(/AAA: 95 of 100 holdings classified \(95% of assets\) · BBB: 150 of 300 \(50%\)/.test(d2.getElementById('secOut').textContent), d2.getElementById('secOut').textContent.match(/AAA: [^·]*·[^)]*\)/));
  } finally { f.remove(); }
});

// ---- dec6 exp 177: Sector similarity is measured against the listed total, so the same mix reads 100% (SPY vs SPY read 99.8%) ----
T('Sector similarity: same 90%-listed mix reads 100.0% with the raw figure shown; 90% vs 100% listed stays 90.0% (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const h = (n, w) => Array.from({ length: n }, (_, i) => ['H' + i, w]);
    stubBatch(f.contentWindow, { AAA: { holdings: h(10, 9) }, BBB: { holdings: h(10, 9) }, CCC: { holdings: h(10, 10) } });
    const d2 = f.contentDocument, o = d2.getElementById('secOut'), sim = () => o.querySelector('.overlap-big').textContent;
    d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /holdings classified/.test(o.textContent), 30000);
    eq(sim(), '100.0%');
    ok(/90\.0% of the 90\.0% listed/.test(o.querySelector('.secScaled').textContent), o.querySelector('.secScaled').textContent);
    d2.getElementById('secB').value = 'CCC'; d2.getElementById('secRun').click();
    await until(() => /CCC: /.test(o.textContent) && /classified/.test(o.textContent), 30000);
    eq(sim(), '90.0%'); ok(!o.querySelector('.secScaled'), 'no scaled note when one fund lists 100%');
  } finally { f.remove(); }
});

// ---- dec6 exp 178: Holdings Change says when the latest archived step is over a month old (QQQ ends 2026-06-30) ----
T('Holdings Change flags a latest step over a month old with its age in days; a step ending today is not flagged (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    const today = new Date().toISOString().slice(0, 10), y = new Date(Date.parse(today) - 20 * 864e5).toISOString().slice(0, 10);
    await until(() => f.contentWindow.ETF);
    stubHist(f.contentWindow, { AAA: HIST_AAA, BBB: { file_dates: [y, today], changes: [{ previous: y, date: today, entered: [], exited: [], moved: [['K1', 10, 11]], names_turnover_pp: 0, weights_moved_pp: 1, traded_pp: 1 }] } });
    const d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA, BBB'; d2.getElementById('chgRun').click();
    const b = await until(() => d2.querySelector('#chgCard_AAA .chgOld'), 20000); await until(() => d2.querySelector('#chgCard_BBB header'), 20000);
    eq(b.textContent, 'latest file is ' + Math.round((Date.parse(today) - Date.parse('2026-03-02')) / 864e5) + ' days old');
    ok(!d2.querySelector('#chgCard_BBB .chgOld'), 'a step ending today is not flagged');
  } finally { f.remove(); }
});

// ---- dec6 exp 179: Overlap by sector says when no shared holding has a stock sector (found live: AGG vs BND, all "Unclassified") ----
T('Overlap by sector notes that nothing is classified for unknown names, and not when one shared name has a sector (stubbed)', async () => {
  for (const known of [false, true]) {
    const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
    try {
      await until(() => f.contentWindow.ETF); const w2 = f.contentWindow;
      stubBatch(w2, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, BBB: { holdings: [['X1', 40], ['X2', 60]] } });
      if (known) { const inner = w2.fetch; w2.fetch = async (url, o) => /\/sec\/x1\.json/.test(String(url)) ? new Response(JSON.stringify({ sector: 'Financials' }), { status: 200 }) : inner(url, o); }
      const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
      await until(() => d2.querySelectorAll('#ovOut .sector-row').length >= 1, 30000);
      eq(!!d2.querySelector('#ovOut .ovNoSec'), !known);
    } finally { f.remove(); }
  }
});

// ---- dec6 exp 180: equal fees read "both charge X%" instead of "charges 0.03% vs 0.03%, but only…" (found live: AGG vs BND) ----
T('Overlap cost of the difference with equal fees says both charge the same (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 25], ['X2', 25], ['X3', 25], ['X4', 25]], expense_ratio: 0.03 }, BBB: { holdings: [['X1', 50], ['X5', 50]], expense_ratio: 0.03 } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const p = await until(() => d2.querySelector('#ovOut .ovFee'), 20000);
    ok(p.classList.contains('ovFeeSame') && /both charge 0\.03% a year, so the 75% of holdings that differs/.test(p.textContent) && !/ vs /.test(p.textContent), p.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 181: Flows gives funds with the same problem one message (found live: AGG, BND repeated the same paragraph) ----
T('Flows: two funds without a series share one message naming both; a single missing fund keeps its own (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, VVV, WWW'; d2.getElementById('flowRun').click();
    await until(() => d2.querySelector('#flowOut .card'), 20000);
    const errs = [...d2.querySelectorAll('#flowOut p.err')];
    eq(errs.length, 1); ok(errs[0].classList.contains('flowErrMany') && /^VVV, WWW: no flow series for VVV, WWW — /.test(errs[0].textContent), errs[0].textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 182: the Sectors "stocks make up only X%" warning switches to % of stock holdings in one click (SOXL 69% stocks) ----
T('Sectors low-stock warning button switches the basis to % of stock holdings and the warning goes (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 30], ['X2', 30]] }, BBB: { holdings: [['X1', 50], ['X2', 50]] } });
    const d2 = f.contentDocument, o = d2.getElementById('secOut'); d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const b = await until(() => o.querySelector('.secToNorm'), 30000); eq(d2.getElementById('secBasis').value, 'nav');
    b.click();
    await until(() => d2.getElementById('secBasis') && d2.getElementById('secBasis').value === 'norm', 5000);
    ok(!o.querySelector('.secToNorm'), 'warning gone'); eq(o.querySelector('.overlap-big').textContent, '100.0%');
  } finally { f.remove(); }
});

// ---- dec6 exp 183: Correlation explains a repeated ticker ("spy, SPY" just said "Enter 2–10 tickers.") ----
T('Correlation with one ticker typed twice says it counts once; a lone ticker gets no duplicate note', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const d2 = f.contentDocument, o = d2.getElementById('corrOut');
    d2.getElementById('corrTickers').value = 'spy, SPY'; d2.getElementById('corrRun').click();
    const n = await until(() => o.querySelector('.corrDup'), 5000); ok(/^SPY was entered 2 times \(case does not matter\)/.test(n.textContent), n.textContent);
    d2.getElementById('corrTickers').value = 'SPY'; d2.getElementById('corrRun').click();
    await until(() => /Enter 2–10 tickers/.test(o.textContent) && !o.querySelector('.corrDup'), 5000);
  } finally { f.remove(); }
});

// ---- dec6 exp 184: Fund Browser disables Top 10 for a fund listing 0 holdings (found live: SOXS said only "No holdings found") ----
T('Fund Browser Top 10 is disabled with a reason for a 0-holding fund, enabled for others and when the count is unknown (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?issuer=/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds: [{ ticker: 'INV', name: 'Bear 3X', positions: 0 }, { ticker: 'AAA', name: 'Alpha', positions: 40 }, { ticker: 'UNK', name: 'Unknown' }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument; d2.getElementById('fbIssuer').value = 'TestIssuer'; d2.getElementById('fbRun').click();
    const b = await until(() => d2.querySelector('.fbBtn[data-act="h"][data-t="INV"]'), 20000);
    ok(b.disabled && b.classList.contains('fbNoTop') && /lists no holdings/.test(b.title), b.outerHTML);
    ok(!d2.querySelector('.fbBtn[data-act="h"][data-t="AAA"]').disabled && !d2.querySelector('.fbBtn[data-act="h"][data-t="UNK"]').disabled);
  } finally { f.remove(); }
});

// ---- dec6 exp 185: Correlation's daily-file fallback also works when every fund is short (found live: Direxion "Correlate the first 10" left all 10 out) ----
T('Correlation builds every fund from daily files when none has TickerInside weekly returns, to the last completed Friday (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-corr'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, fr = new Date(); fr.setUTCDate(fr.getUTCDate() - ((fr.getUTCDay() + 2) % 7 || 7)); const end = fr.toISOString().slice(0, 10);
    stubBatch(w2, { LEVA: { weekly: weekly(3, 0.03, 5) }, LEVB: { weekly: weekly(4, 0.03, 5) } });
    const csv = k => { const rows = ['Date,Open,High,Low,Close']; let c = 100; for (let t = Date.parse(end) - 1200 * 864e5; t <= Date.parse(end); t += 864e5) { const dd = new Date(t), wd = dd.getUTCDay(); if (wd === 0 || wd === 6) continue; c *= 1 + 0.01 * Math.sin(k * t / 864e5); rows.push(`${dd.toISOString().slice(0, 10)},${c},${c},${c},${c}`); } return rows.join('\n'); };
    const inner = w2.fetch; w2.fetch = async (url, o) => { const m = /(LEVA|LEVB)-ohlc\.csv/.exec(String(url)); return m ? new Response(csv(m[1] === 'LEVA' ? 1 : 1.7), { status: 200 }) : /-ohlc\.csv/.test(String(url)) ? new Response('', { status: 404 }) : inner(url, o); };
    const d2 = f.contentDocument, o = d2.getElementById('corrOut'); d2.getElementById('corrTickers').value = 'LEVA, LEVB'; d2.getElementById('corrRun').click();
    await until(() => /built from the daily price file|Fewer than two/.test(o.textContent), 20000);
    ok(new RegExp('weekly returns of LEVA, LEVB are built from the daily price file \\(weekly closes to ' + end + '\\)').test(o.textContent), o.textContent.slice(0, 300));
    ok(!/Fewer than two/.test(o.textContent) && !/left out/.test(o.textContent));
  } finally { f.remove(); }
});

// ---- dec6 exp 186: Overlap names the fund without holdings and offers Correlation (found live: SOXL vs SOXS said "one or both") ----
T('Overlap with a 0-holding fund names it and its button opens Correlation for the pair (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, INV: { holdings: [] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'INV'; d2.getElementById('ovRun').click();
    const m = await until(() => d2.querySelector('#ovOut .ovNoHold'), 20000);
    ok(/^No holdings listed for INV, so/.test(m.textContent), m.textContent);
    let ran = 0; d2.getElementById('corrRun').onclick = () => { ran++; };
    m.querySelector('.ovNoHoldCorr').click();
    eq(d2.getElementById('corrTickers').value, 'AAA, INV'); eq(ran, 1); ok(!d2.getElementById('tab-corr').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 187: Sectors with a fund listing no stocks says so, shows no similarity and offers Correlation (found live: SOXL vs SOXS read 0.0%) ----
T('Sectors with a 0-stock fund names it, shows — for similarity, drops the stock-basis button and opens Correlation (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 30], ['X2', 30]] }, INV: { holdings: [] } });
    const d2 = f.contentDocument, o = d2.getElementById('secOut'); d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'INV'; d2.getElementById('secRun').click();
    const m = await until(() => o.querySelector('.secNoStock'), 30000);
    ok(/INV lists no stock holdings/.test(m.textContent), m.textContent); eq(o.querySelector('.overlap-big').textContent, '—'); ok(!o.querySelector('.secToNorm'));
    let ran = 0; d2.getElementById('corrRun').onclick = () => { ran++; }; m.querySelector('.secNoStockCorr').click();
    eq(d2.getElementById('corrTickers').value, 'AAA, INV'); eq(ran, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 188: the data check does not call the 9/11 market closure a gap (found live: SPY flagged 2001-09-10 → 2001-09-17) ----
T('ohlcQuality: the 9/11 closure is not a gap but a 2002 gap of the same length is', (w, d, E) => {
  const Q = E.ohlcQuality([{ d: '2001-09-07', c: 100 }, { d: '2001-09-10', c: 99 }, { d: '2001-09-17', c: 94 }, { d: '2001-09-18', c: 93 }]);
  eq(Q.gaps.length, 0); eq(Q.closed.length, 1); eq(Q.closed[0].days, 7); ok(Q.clean);
  const R = E.ohlcQuality([{ d: '2002-09-10', c: 99 }, { d: '2002-09-17', c: 94 }]); eq(R.gaps.length, 1); eq(R.closed.length, 0);
});

// ---- dec6 exp 189: near-clones get a plain fee-gap line (found live: SPY vs IVV, active share 0.1%, showed no cost line at all) ----
T('Overlap near-clone with different fees says the dearer one costs the gap for nothing; same fees say nothing (stubbed)', async () => {
  for (const [ea, eb, want] of [[0.09, 0.03, true], [0.03, 0.03, false]]) {
    const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
    try {
      await until(() => f.contentWindow.ETF);
      const H = Array.from({ length: 100 }, (_, i) => ['X' + i, 1]);
      stubBatch(f.contentWindow, { AAA: { holdings: H, expense_ratio: ea }, BBB: { holdings: H, expense_ratio: eb } });
      const d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
      await until(() => /Returns &/.test(d2.getElementById('ovOut').textContent), 20000);
      const p = d2.querySelector('#ovOut .ovTwin');
      if (want) ok(p && /AAA and BBB hold almost the same thing \(active share 0\.0%\), so AAA’s extra 0\.06% a year \(0\.09% vs 0\.03%\) buys next to nothing: about \$6 a year per \$10,000/.test(p.textContent), p && p.textContent);
      else ok(!p, 'no twin line for equal fees');
    } finally { f.remove(); }
  }
});

// ---- dec6 exp 190: TickerInside "US Listed" is labelled "No sector in file (US-listed)", not "ADR / foreign" (found live: RKT, ALAB are US companies) ----
T('Sectors labels a "US Listed" holding as no sector in file and ranks it after a smaller real sector (stubbed sector lookup)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); const w2 = f.contentWindow;
    stubBatch(w2, { AAA: { holdings: [['X1', 60], ['X2', 40]] }, BBB: { holdings: [['X1', 50], ['X2', 50]] } });
    const inner = w2.fetch; w2.fetch = async (url, o) => { const u = String(url); return /\/sec\/x1\.json/.test(u) ? new Response(JSON.stringify({ sector: 'US Listed', industry: null }), { status: 200 }) : /\/sec\/x2\.json/.test(u) ? new Response(JSON.stringify({ sector: 'Financials' }), { status: 200 }) : inner(url, o); };
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'AAA'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    await until(() => /holdings classified/.test(d2.getElementById('secOut').textContent), 30000);
    const t = d2.getElementById('secOut').textContent; ok(/No sector in file \(US-listed\)/.test(t) && !/ADR/.test(t), t.slice(0, 300));
    ok(/40\.0%Largest group, AAAFinancials/.test(t), 'a real sector is the largest group even though the US-listed bucket is bigger');
  } finally { f.remove(); }
});

// ---- dec6 exp 191: Fund Browser "Holds stock" lists every fund holding a stock, with its weight (screen?holds=, no issuer needed) ----
T('Fund Browser Holds stock queries screen?holds= without an issuer, heads "Funds holding NVDA" and shows each weight; none found is explained (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), urls = [];
    w2.fetch = async (url, o) => { const u = String(url); if (/\/screen\?/.test(u)) { urls.push(u); const hit = /holds=NVDA/.test(u); return new Response(JSON.stringify({ total: hit ? 2 : 0, funds: hit ? [{ ticker: 'SHOC', name: 'Semis', weight_pct: 21.79 }, { ticker: 'QQQ', name: 'Nasdaq', weight_pct: 8.1 }] : [] }), { status: 200 }); } return real(url, o); };
    const d2 = f.contentDocument, o = d2.getElementById('fbOut'); d2.getElementById('fbIssuer').value = ''; d2.getElementById('fbHolds').value = 'nvda'; d2.getElementById('fbRun').click();
    const h = await until(() => o.querySelector('h2'), 20000);
    ok(/^Funds holding NVDA · 2 of 2 funds/.test(h.textContent), h.textContent); ok(urls.some(u => /screen\?holds=NVDA&limit=50/.test(u)) && !urls.some(u => /issuer=/.test(u)), urls.join(' '));
    eq(o.querySelector('.fbHeld').textContent, '· 21.79% NVDA');
    await until(() => !d2.getElementById('fbRun').disabled, 5000); d2.getElementById('fbHolds').value = 'ZZZZ'; d2.getElementById('fbRun').click();
    const m = await until(() => o.querySelector('.fbNoHolder'), 20000); ok(/No covered fund lists ZZZZ among its holdings/.test(m.textContent), m.textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 192: Fund Browser sorts by the held stock's weight (biggest NVDA bets first) ----
T('Fund Browser "Largest weight in held stock" sort puts the heaviest holder first, funds without a weight last (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds: [{ ticker: 'BIG', name: 'Big', net_assets: 9e11, weight_pct: 7 }, { ticker: 'NOW', name: 'No weight', net_assets: 5e11 }, { ticker: 'SEMI', name: 'Semis', net_assets: 2e8, weight_pct: 21.8 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument, o = d2.getElementById('fbOut'); d2.getElementById('fbIssuer').value = ''; d2.getElementById('fbHolds').value = 'NVDA'; d2.getElementById('fbRun').click();
    await until(() => o.querySelectorAll('tbody tr').length >= 3, 20000);
    const s = d2.getElementById('fbSort'); s.value = 'held'; s.dispatchEvent(new w2.Event('change'));
    const order = [...o.querySelectorAll('.fbBtn[data-act="a"]')].map(b => b.dataset.t); eq(order.join(','), 'SEMI,BIG,NOW');
  } finally { f.remove(); }
});

// ---- dec6 exp 193: the Fund Browser CSV carries the held stock's weight when Holds stock is used ----
T('fundsCsv with a held stock adds NVDA_weight_pct as the last column (blank when unknown); without one the header is unchanged', (w, d, E) => {
  const t = E.fundsCsv([{ ticker: 'SEMI', name: 'Semis', weight_pct: 21.79 }, { ticker: 'NOW', name: 'None' }], 'NVDA').split('\n');
  eq(t[0], 'ticker,name,category,expense_ratio_pct,net_assets_usd,holdings,NVDA_weight_pct'); eq(t[1], 'SEMI,Semis,,,,,21.79'); eq(t[2], 'NOW,None,,,,,');
  eq(E.fundsCsv([{ ticker: 'A' }]).split('\n')[0], 'ticker,name,category,expense_ratio_pct,net_assets_usd,holdings');
});

// ---- dec6 exp 194: a link with Holds stock and no issuer lists every issuer's holders (found live: fbHolds=NVDA kept the "Invesco" default) ----
T('Opening #tab-funds?fbHolds=NVDA clears the default issuer and queries all issuers; a link naming an issuer keeps it (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), urls = [];
    w2.fetch = async (url, o) => { const u = String(url); if (/\/screen\?/.test(u)) { urls.push(u); return new Response(JSON.stringify({ total: 1, funds: [{ ticker: 'SEMI', name: 'Semis', weight_pct: 20 }] }), { status: 200 }); } return real(url, o); };
    const d2 = f.contentDocument; eq(d2.getElementById('fbIssuer').value, 'Invesco');
    w2.location.hash = '#tab-funds?fbHolds=NVDA';
    await until(() => urls.length && d2.querySelector('#fbOut h2'), 20000);
    eq(d2.getElementById('fbIssuer').value, ''); ok(/screen\?holds=NVDA/.test(urls[0]) && !/issuer=/.test(urls[0]), urls[0]);
    await until(() => !d2.getElementById('fbRun').disabled, 5000); urls.length = 0;
    w2.location.hash = '#tab-funds?fbIssuer=iShares&fbHolds=AAPL';
    await until(() => urls.length, 20000); eq(d2.getElementById('fbIssuer').value, 'iShares'); ok(/issuer=iShares&holds=AAPL/.test(urls[0]), urls[0]);
  } finally { f.remove(); }
});

// ---- dec6 exp 195: Holdings Change trace links to every fund holding that stock (Fund Browser Holds stock) ----
T('Holdings Change trace card button opens Fund Browser listing every holder of the traced stock (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-change'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF); stubHist(f.contentWindow, { AAA: HIST_AAA });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('chgTickers').value = 'AAA'; d2.getElementById('chgRun').click();
    const inp = await until(() => d2.getElementById('chgFind'), 20000); inp.value = 'k1'; inp.dispatchEvent(new w2.Event('input'));
    const b = d2.querySelector('#chgTrail .chgWhoHolds'); eq(b.textContent, 'Funds holding K1 →');
    let ran = 0; d2.getElementById('fbRun').onclick = () => { ran++; }; b.click();
    eq(d2.getElementById('fbHolds').value, 'K1'); eq(d2.getElementById('fbIssuer').value, ''); eq(ran, 1); ok(!d2.getElementById('tab-funds').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 196: Overlap "Find a holding" offers every fund holding the found stock ----
T('Overlap Find a holding: one match shows a Funds holding button that opens Fund Browser; no match shows none (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { AAA: { holdings: [['X1', 50], ['X2', 50]] }, BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const w2 = f.contentWindow, d2 = f.contentDocument; d2.getElementById('ovA').value = 'AAA'; d2.getElementById('ovB').value = 'BBB'; d2.getElementById('ovRun').click();
    const inp = await until(() => d2.getElementById('ovFind'), 20000);
    inp.value = 'Q'; inp.dispatchEvent(new w2.Event('input')); ok(!d2.querySelector('#ovFindWho .ovWhoHolds'));
    inp.value = 'x5'; inp.dispatchEvent(new w2.Event('input')); const b = d2.querySelector('#ovFindWho .ovWhoHolds'); eq(b.textContent, 'Funds holding X5 →');
    let ran = 0; d2.getElementById('fbRun').onclick = () => { ran++; }; b.click();
    eq(d2.getElementById('fbHolds').value, 'X5'); eq(d2.getElementById('fbIssuer').value, ''); eq(ran, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 197: Holds stock summary: median weight, how many hold 5%+, the largest holder ----
T('heldSummary: median of the known weights, count at 5% or more, largest holder; none known gives nothing', (w, d, E) => {
  const t = E.heldSummary([{ ticker: 'A', weight_pct: 1 }, { ticker: 'B', weight_pct: 21.79 }, { ticker: 'C', weight_pct: 5 }, { ticker: 'D' }, { ticker: 'E', weight_pct: 3 }], 'NVDA');
  ok(/^<p class="msg fbHeldSum">NVDA in these funds: median weight <b>4\.00%<\/b> · 2 hold 5% or more · largest <b>B 21\.79%<\/b><\/p>$/.test(t), t);
  eq(E.heldSummary([{ ticker: 'D' }], 'NVDA'), ''); ok(/median weight <b>2\.00%/.test(E.heldSummary([{ ticker: 'A', weight_pct: 2 }], 'X')));
});

// ---- dec6 exp 198: Fund Browser "Min weight %" keeps only funds where the held stock is at least that big ----
T('Fund Browser Min weight % filters a Holds stock list live and the summary follows (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?/.test(String(url)) ? new Response(JSON.stringify({ total: 3, funds: [{ ticker: 'LOW', name: 'Low', weight_pct: 1 }, { ticker: 'MID', name: 'Mid', weight_pct: 7 }, { ticker: 'TOP', name: 'Top', weight_pct: 21 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument, o = d2.getElementById('fbOut'); d2.getElementById('fbIssuer').value = ''; d2.getElementById('fbHolds').value = 'NVDA'; d2.getElementById('fbRun').click();
    await until(() => o.querySelectorAll('.fbBtn[data-act="a"]').length === 3, 20000);
    const m = d2.getElementById('fbMinW'); m.value = '5'; m.dispatchEvent(new w2.Event('input'));
    eq([...o.querySelectorAll('.fbBtn[data-act="a"]')].map(b => b.dataset.t).sort().join(','), 'MID,TOP');
    ok(/NVDA in these funds: median weight 14\.00% · 2 hold 5% or more/.test(o.querySelector('.fbHeldSum').textContent), o.querySelector('.fbHeldSum').textContent);
  } finally { f.remove(); }
});

// ---- dec6 exp 199: Clear filters also clears Min weight % (else a cleared Holds stock list stayed cut) ----
T('Fund Browser Clear filters empties Min weight % and shows every holder again (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2);
    w2.fetch = async (url, o) => /\/screen\?/.test(String(url)) ? new Response(JSON.stringify({ total: 2, funds: [{ ticker: 'LOW', name: 'Low', weight_pct: 1 }, { ticker: 'TOP', name: 'Top', weight_pct: 21 }] }), { status: 200 }) : real(url, o);
    const d2 = f.contentDocument, o = d2.getElementById('fbOut'); d2.getElementById('fbIssuer').value = ''; d2.getElementById('fbHolds').value = 'NVDA'; d2.getElementById('fbRun').click();
    await until(() => o.querySelectorAll('.fbBtn[data-act="a"]').length === 2, 20000);
    const m = d2.getElementById('fbMinW'); m.value = '5'; m.dispatchEvent(new w2.Event('input')); eq(o.querySelectorAll('.fbBtn[data-act="a"]').length, 1);
    d2.getElementById('fbClear').click();
    await until(() => o.querySelectorAll('.fbBtn[data-act="a"]').length === 2, 5000); eq(m.value, ''); eq(d2.getElementById('fbHolds').value, 'NVDA');
  } finally { f.remove(); }
});

// ---- dec6 exp 200: Overlap with a stock typed in offers the funds that hold it ----
T('Overlap with an uncovered ticker keeps the explanation and its Funds holding button opens Fund Browser (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'BBB'; d2.getElementById('ovB').value = 'STK'; d2.getElementById('ovRun').click();
    const b = await until(() => d2.querySelector('#ovOut .ovStockHolders'), 20000);
    ok(/No data for STK — TickerInside covers ETFs only/.test(d2.getElementById('ovOut').textContent)); eq(b.textContent, 'Funds holding STK →');
    let ran = 0; d2.getElementById('fbRun').onclick = () => { ran++; }; b.click();
    eq(d2.getElementById('fbHolds').value, 'STK'); eq(d2.getElementById('fbIssuer').value, ''); eq(ran, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 201: Sectors with a stock typed in also offers the funds that hold it ----
T('Sectors with an uncovered ticker keeps the explanation and its Funds holding button opens Fund Browser (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-sectors'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, { BBB: { holdings: [['X1', 50], ['X5', 50]] } });
    const d2 = f.contentDocument; d2.getElementById('secA').value = 'STK'; d2.getElementById('secB').value = 'BBB'; d2.getElementById('secRun').click();
    const b = await until(() => d2.querySelector('#secOut .secStockHolders'), 20000);
    ok(/No data for STK — TickerInside covers ETFs only/.test(d2.getElementById('secOut').textContent)); eq(b.textContent, 'Funds holding STK →');
    let ran = 0; d2.getElementById('fbRun').onclick = () => { ran++; }; b.click();
    eq(d2.getElementById('fbHolds').value, 'STK'); eq(ran, 1); ok(!d2.getElementById('tab-funds').hidden);
  } finally { f.remove(); }
});

// ---- dec6 exp 202: the Fund Browser hint explains Holds stock and its example button runs it ----
T('Fund Browser hint mentions Holds stock; its NVDA example empties Issuer, fills Holds stock and runs (no network: run stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-funds'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const d2 = f.contentDocument, h = d2.querySelector('.fbHoldsHint'); ok(h && /type a stock in Holds stock/.test(h.textContent), h && h.textContent);
    let ran = 0; d2.getElementById('fbRun').onclick = () => { ran++; }; h.querySelector('.fbHoldsTry').click();
    eq(d2.getElementById('fbIssuer').value, ''); eq(d2.getElementById('fbHolds').value, 'NVDA'); eq(ran, 1);
  } finally { f.remove(); }
});

// ---- dec6 exp 203: Overlap with two stocks typed in (NVDA vs AAPL) offers the holders of each ----
T('Overlap with two uncovered tickers shows a Funds holding button for each; the same ticker twice shows one (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    stubBatch(f.contentWindow, {});
    const d2 = f.contentDocument; d2.getElementById('ovA').value = 'STK'; d2.getElementById('ovB').value = 'STQ'; d2.getElementById('ovRun').click();
    await until(() => d2.querySelectorAll('#ovOut .ovStockHolders').length === 2, 20000);
    eq([...d2.querySelectorAll('#ovOut .ovStockHolders')].map(b => b.dataset.h).join(','), 'STK,STQ');
    d2.getElementById('ovB').value = 'STK'; d2.getElementById('ovRun').click();
    await until(() => d2.querySelectorAll('#ovOut .ovStockHolders').length === 1, 20000); ok(true);
  } finally { f.remove(); }
});

// ---- dec7: the Net flow ranking never goes blank: when the newest closes have no flow it shows the latest closes that do, labelled ----
T('Flows ranking: a fund with no flow in its newest 5 closes shows the latest window that has data, labelled; a fund with data is unlabelled (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2027, 11, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map((dd, i) => [dd, i < 14 ? 1e6 : null, 0, 0.1]), BBB: days.map(dd => [dd, 2e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA, BBB'; d2.getElementById('flowRun').click();
    await until(() => d2.querySelector('#flowOut tbody tr'), 20000);
    const rows = [...d2.querySelectorAll('#flowOut tbody tr')].filter(r => /^(AAA|BBB)/.test(r.textContent));
    const a = rows.find(r => /^AAA/.test(r.textContent)), b = rows.find(r => /^BBB/.test(r.textContent));
    ok(a.querySelector('.flowLate') && /latest data to /.test(a.querySelector('.flowLate').textContent), a.textContent);
    ok(!/—/.test(a.cells[1].textContent) && /5\/5/.test(a.cells[4].textContent), a.cells[1].textContent + ' | ' + a.cells[4].textContent);
    ok(!b.querySelector('.flowLate'));
  } finally { f.remove(); }
});

// ---- dec7: the Flows gap banner explains the lag for what it is (SPDR posts late, refresh daily) and the lack of a gap-fill for other funds ----
T('Flows gap banner: no stale "this PC" wording; a fund without issuer data gets its own reason (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10));
    flowFetch(f.contentWindow, { AAA: days.map(dd => [dd, 1e6, 0, 0.1]) });
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'AAA'; d2.getElementById('flowRun').click();
    await until(() => d2.querySelector('#flowOut .card'), 20000);
    const t = d2.getElementById('flowOut').textContent;
    ok(!/this PC/.test(t), 'no "this PC": ' + t.slice(0, 400));
    const n = d2.querySelector('#flowOut .flowWhyNone'); ok(n && /AAA:/.test(n.textContent) && /not published on this page/.test(n.textContent) || n && /no issuer file feeds the gap-fill/.test(n.textContent), n ? n.textContent : 'no reason line: ' + t.slice(0, 300));
  } finally { f.remove(); }
});

// ---- dec6: funds TickerInside has no flows for (Invesco) are built from the issuer's own daily numbers, labelled not checked ----
T('Flows: an Invesco fund with no TickerInside series uses the issuer file; one saved day explains the wait (stubbed)', async () => {
  const f = document.createElement('iframe'); f.src = '../index.html#tab-overlap'; document.body.appendChild(f);
  try {
    await until(() => f.contentWindow.ETF);
    const w2 = f.contentWindow, real = w2.fetch.bind(w2), days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
    const cols = ['date', 'nav', 'shares_outstanding', 'total_net_assets'];
    const iss = { schema: 'etf-issuer-flows/1', generated_at: '2026-12-05T12:00:00Z', funds: {
      INV: { issuer: 'Invesco', snapshot: true, columns: cols, rows: days.map((d, i) => [d, 10, [1e6, 1.1e6, 1.05e6, 1.05e6][i], 1e7]) },
      ONE: { issuer: 'Invesco', snapshot: true, columns: cols, rows: [['2026-12-04', 10, 1e6, 1e7]] } } };
    w2.fetch = async (url, o) => { const u = String(url);
      return /etf-flows\/series\.json/.test(u) ? new Response(JSON.stringify({ columns: ['close', 'flow_usd'], series: { AAA: days.map(d => [d, 1e6]) } }), { status: 200 })
        : /issuer-flows\.json/.test(u) ? new Response(JSON.stringify(iss), { status: 200 }) : /tickerinside\.com/.test(u) ? new Response('{}', { status: 404 }) : real(url, o); };
    const d2 = f.contentDocument; d2.getElementById('flowTickers').value = 'INV ONE'; d2.getElementById('flowRun').click();
    const note = await until(() => d2.querySelector('#flowOut .flowIssOnly'), 20000);
    ok(/INV/.test(note.textContent) && /Invesco, 3 day\(s\) 12-02 → 12-04/.test(note.textContent) && /Not checked/.test(note.textContent), note.textContent);
    const row = [...d2.querySelectorAll('#flowOut table tbody tr')].find(r => /^INV/.test(r.cells[0].textContent));
    ok(row && /\+\$0\.5M/.test(row.cells[1].textContent), row ? row.cells[1].textContent : 'no INV row');
    const t = d2.getElementById('flowOut').textContent;
    ok(/ONE: no TickerInside flow series for ONE; its issuer's own numbers are collected daily but Invesco publishes no history: the daily refresh job has saved 1 day/.test(t), t.slice(0, 500));
    ok(!/TickerInside's flows stop at/.test(t), 'no TickerInside gap banner for issuer-only funds');
  } finally { f.remove(); }
});
