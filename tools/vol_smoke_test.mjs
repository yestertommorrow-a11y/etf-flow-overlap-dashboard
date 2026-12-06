// Smoke test for the ETF dashboard's Volatility tab.
//   node tools/vol_smoke_test.mjs
// Checks the inline script parses, the CSV/snapshot readers normalise prices,
// and all eight estimators produce finite numbers on a 755-session file.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let pass = 0;
const ok = (cond, label, extra = '') => { if (!cond) { console.error(`FAIL  ${label}${extra ? ' — ' + extra : ''}`); process.exitCode = 1; } else { pass++; console.log(`ok    ${label}${extra ? ' — ' + extra : ''}`); } };

// 1. the whole inline script parses
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok(scripts.length === 1, 'one inline script block');
try { new Function(scripts[0]); ok(true, 'inline script parses'); } catch (e) { ok(false, 'inline script parses', e.message); }

// 2. pull out the two pure readers and the formula block
const between = (start, end) => {
  const a = html.indexOf(start), b = html.indexOf(end);
  if (a < 0 || b < 0) throw new Error(`markers not found: ${start}`);
  return html.slice(a, b);
};
const readers = new Function(between('  // ---------- input: daily OHLC CSV', '  function volEstimatorOptions')
  + '\nreturn { parseOhlc, parseSnapshot };')();
const formulas = new Function(between('// >>> volatility formulas', '// <<< volatility formulas')
  + '\nreturn { computeVol, vMean, vStd, vQuantile };')();

// 3. a real Yahoo-format CSV
const csvPath = process.argv[2] || 'C:/Users/yeste/volatility-trading/tests/JPM.csv';
if (fs.existsSync(csvPath)) {
  const rows = readers.parseOhlc(fs.readFileSync(csvPath, 'utf8'), 'JPM.csv');
  ok(rows.length > 700, 'CSV rows parsed', String(rows.length));
  ok(rows[0].d < rows[rows.length - 1].d, 'CSV sorted ascending', `${rows[0].d} → ${rows[rows.length - 1].d}`);
  // the repo's own test CSV has Adj Close / Close disagreeing so Close sits outside
  // High-Low: the parser must report that, never clamp High/Low to hide it.
  ok(rows.inconsistent > 0, 'CSV OHLC inconsistencies reported, not clamped', `${rows.inconsistent} rows`);
  ok(rows.every(r => r.h >= r.l), 'CSV High ≥ Low after swap');
  ok(rows.some(r => r.c > r.h || r.c < r.l), 'CSV Close left outside High-Low (not clamped)');
  ok(rows.adjusted === true, 'CSV Adj Close applied to O/H/L');
} else {
  console.log(`skip  ${csvPath} not found (pass a Yahoo CSV as argv[2])`);
}

// 4. close-only CSV: raw estimators still work, range ones are flagged
const closeRows = readers.parseOhlc('Date,Close\n' + Array.from({ length: 160 }, (_, i) => {
  const d = new Date(Date.UTC(2023, 0, 2) + i * 864e5);
  return `${d.toISOString().slice(0, 10)},${(100 + Math.sin(i / 4) * 5).toFixed(2)}`;
}).join('\n'), 'close.csv');
ok(closeRows.partial === true, 'close-only CSV flagged partial');
ok(closeRows.length >= 120, 'close-only CSV rows', String(closeRows.length));

// 5. every estimator produces values on clean synthetic OHLC (all eight need coverage)
const synth = [];
{
  let price = 100;
  for (let i = 0; i < 240; i++) {
    const drift = Math.sin(i / 9) * 0.4 + Math.cos(i / 23) * 0.3;
    const o = price, c = Math.max(1, price * (1 + drift / 100));
    const rng = Math.abs(drift) / 100 + 0.004 + 0.002 * Math.abs(Math.sin(i / 5));
    synth.push({ d: new Date(Date.UTC(2024, 0, 2) + i * 864e5).toISOString().slice(0, 10), o, h: Math.max(o, c) * (1 + rng), l: Math.min(o, c) * (1 - rng), c });
    price = c;
  }
}
for (const name of ['GarmanKlass', 'HodgesTompkins', 'Kurtosis', 'Parkinson', 'Raw', 'RogersSatchell', 'Skew', 'YangZhang']) {
  const s = formulas.computeVol(synth, name, 30, 252).filter(v => v != null && Number.isFinite(v));
  ok(s.length > 190, `${name} produces values on clean OHLC`, String(s.length));
}
const jpmVals = fs.existsSync(csvPath) ? formulas.computeVol(readers.parseOhlc(fs.readFileSync(csvPath, 'utf8'), 'JPM.csv'), 'GarmanKlass', 30, 252).filter(v => v != null && Number.isFinite(v)) : [];
if (fs.existsSync(csvPath)) ok(jpmVals.length < 300, 'inconsistent CSV drops negative Garman-Klass windows instead of clamping', `${jpmVals.length} values`);

// 6. the demo snapshot loads and keeps its estimator series
const snapPath = path.join(root, 'volatility-snapshot-demo.json');
if (fs.existsSync(snapPath)) {
  const snap = readers.parseSnapshot(JSON.parse(fs.readFileSync(snapPath, 'utf8')), 'demo.json');
  ok(snap.fund.rows.length > 700, 'snapshot fund rows', String(snap.fund.rows.length));
  ok(Object.keys(snap.fund.est).length === 8, 'snapshot estimators', String(Object.keys(snap.fund.est).length));
  ok(snap.bench && snap.bench.rows.length > 700, 'snapshot benchmark rows', String(snap.bench && snap.bench.rows.length));
} else {
  console.log('skip  demo snapshot not built');
}

// 7. CSV edge cases found in review (2026-11-22)
{
  const days = Array.from({ length: 45 }, (_, i) => new Date(Date.UTC(2024, 0, 2 + i)));
  // US-style dates are calendar days in any timezone (Date.parse+toISOString shifted them a day east of UTC)
  const us = 'Date,Open,High,Low,Close\n' + days.map(d => `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()},10,11,9,10.5`).join('\n');
  const r1 = readers.parseOhlc(us, 'us.csv');
  ok(r1[0].d === '2024-01-02', 'MM/DD/YYYY dates keep their calendar day', r1[0].d);
  // quoted numbers containing the separator (Investing.com-style), "Price" as the close column
  const q = '"Date","Price","Open","High","Low","Vol."\n' + days.map(d => `"${d.toISOString().slice(0, 10)}","1,234.50","1,230.00","1,240.00","1,220.00","1.2M"`).join('\n');
  const r2 = readers.parseOhlc(q, 'quoted.csv');
  ok(r2.length === 45 && r2[0].c === 1234.5 && r2[0].h === 1240, 'quoted "1,234.50" cells parse as one number', `${r2[0].c} / ${r2[0].h}`);
  // epoch-seconds timestamps
  const ep = 'timestamp,open,high,low,close\n' + days.map(d => `${d.getTime() / 1000},10,11,9,10.5`).join('\n');
  ok(readers.parseOhlc(ep, 'epoch.csv')[0].d === '2024-01-02', 'epoch-second timestamps parse as UTC dates');
  // 60 rows but only 20 distinct dates must be rejected (the minimum counts distinct sessions)
  const dup = 'Date,Close\n' + Array.from({ length: 60 }, (_, i) => `${days[i % 20].toISOString().slice(0, 10)},10`).join('\n');
  let threw = false; try { readers.parseOhlc(dup, 'dup.csv'); } catch (e) { threw = /distinct/.test(e.message); }
  ok(threw, 'duplicate-date file below 40 distinct sessions is rejected');
}

// 8. monthly returns heatmap helpers
{
  const esc = s => String(s);
  const mh = new Function('esc', between('  // ---------- monthly returns heatmap', 'function extractReturns(data)') + '\nreturn { monthlyFromDaily, monthlyFromWeekly, monthlyHeatmap };')(esc);
  const rows = [['2024-01-02', 100], ['2024-01-31', 110], ['2024-02-15', 99], ['2024-02-29', 121], ['2024-03-04', 121]].map(([d, c]) => ({ d, c }));
  const m = mh.monthlyFromDaily(rows);
  ok(Math.abs(m.get('2024-01').r - 0.10) < 1e-12 && m.get('2024-01').partial, 'daily: first month from first close, marked partial');
  ok(Math.abs(m.get('2024-02').r - 0.10) < 1e-12 && !m.get('2024-02').partial, 'daily: Feb = last Feb close ÷ last Jan close');
  ok(m.get('2024-03').partial, 'daily: month still open at the end is marked partial');
  const w = mh.monthlyFromWeekly([0.1, 0.1, NaN, -0.5], '2024-02-09');   // weeks end Jan 19, Jan 26, Feb 2 (NaN), Feb 9
  ok(Math.abs(w.get('2024-01').r - 0.21) < 1e-12 && Math.abs(w.get('2024-02').r + 0.5) < 1e-12, 'weekly: weeks compound into the month they end in');
  const html = mh.monthlyHeatmap(m, '');
  ok(/2024/.test(html) && /10\.0\*/.test(html) && /<b>21\.0%\*<\/b>/.test(html), 'heatmap renders months and the compounded year');
}

// 9. treemap layout: cells tile the box exactly, areas ∝ weights, no overlaps
{
  const { squarify } = new Function(between('  // ---------- holdings treemap', '  const TM_PAL') + '\nreturn { squarify };')();
  const items = [40, 25, 12, 8, 6, 4, 3, 1.5, 0.5].map((v, i) => ({ v, t: 'T' + i }));
  const cells = squarify(items, 0, 0, 560, 340), area = 560 * 340, sum = 100;
  ok(cells.length === items.length, 'treemap: one cell per holding');
  ok(cells.every(c => Math.abs(c.w * c.h - c.it.v / sum * area) < 1e-6 * area), 'treemap: each area ∝ its weight');
  ok(cells.every(c => c.x >= -1e-9 && c.y >= -1e-9 && c.x + c.w <= 560 + 1e-6 && c.y + c.h <= 340 + 1e-6), 'treemap: cells stay inside the box');
  const overlap = cells.some((p, i) => cells.some((q, j) => i < j && Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1e-6 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1e-6));
  ok(!overlap, 'treemap: no two cells overlap');
  const worst = Math.max(...cells.map(c => Math.max(c.w / c.h, c.h / c.w)));
  ok(worst < 6, 'treemap: squarified (worst aspect ratio)', worst.toFixed(2));
}

// 10. issuer gap-fill: used only when its timing matches TickerInside's own flows
{
  const { issuerFlowsFor } = new Function(between('// >>> issuer flows', '// <<< issuer flows') + '\nreturn { issuerFlowsFor };')();
  const dates = Array.from({ length: 12 }, (_, i) => `2026-11-${String(2 + i).padStart(2, '0')}`);
  const shares = [100, 103, 101, 106, 106, 104, 109, 111, 110, 115, 113, 118].map(x => x * 1e6), nav = 50;
  const rec = { rows: dates.map((d, i) => [d, nav, shares[i], nav * shares[i]]) };
  // TickerInside books day i's flow as shares(i+1) − shares(i) (the issuer reports shares a day late), first 8 days only
  const ti = dates.slice(0, 8).map((d, i) => ({ d, f: (shares[i + 1] - shares[i]) * nav, pc: i ? dates[i - 1] : null }));
  const r = issuerFlowsFor(rec, ti);
  ok(r.ok && r.lag === 1 && r.n === 8, 'issuer flows: next-day timing detected and accepted', r.ok ? `lag ${r.lag}, ${r.n} days` : r.why);
  ok(r.ok && r.flows.get('2026-11-10').f === (shares[9] - shares[8]) * nav, 'issuer flows: gap day = Δ shares × NAV');
  const bad = issuerFlowsFor(rec, ti.map(x => ({ ...x, f: x.f * -3 + 7e8 })));
  ok(!bad.ok && /match/.test(bad.why), 'issuer flows: refused when they disagree with TickerInside', bad.why);
  ok(!issuerFlowsFor(rec, ti.slice(0, 3)).ok, 'issuer flows: refused with too few days to check');
}

console.log(`\n${pass} checks passed`);
