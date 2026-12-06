// Fetch SPDR's public daily NAV-history files, plus Invesco's daily NAV and shares outstanding, (NAV, shares outstanding, net assets per
// trading day) and write issuer-flows.json next to index.html. The Flows tab uses it to
// fill days that TickerInside has not published flows for yet.
//
// Why a script and not the browser: ssga.com sends no CORS header, so a static page cannot
// read the file itself. Same pattern as tools/yahoo-ohlc-csv.mjs.
//
// The file only carries raw daily rows. The page turns them into flows and checks them against
// TickerInside's own flows on the days both cover before showing any (see issuerFlowsFor in
// index.html), so a change in SPDR's file format or timing shows up as "not used", not as wrong numbers.
//
// Usage: node tools/issuer-flows.mjs [out.json] [TICKER ...]      (no deps, Node 18+)
import fs from 'node:fs';
import zlib from 'node:zlib';

const DEFAULT = ['SPY', 'XLK', 'XLF', 'XLV', 'XLE', 'XLI', 'XLU', 'XLY', 'XLC', 'XLP', 'XLB', 'XLRE',
  'DIA', 'MDY', 'SPYG', 'SPYV', 'SPTM', 'XBI', 'KRE', 'KBE', 'XOP', 'XHB', 'XME', 'XRT'];   // SPDR funds TickerInside measures flows for (gold trusts and renamed funds left out: nothing to check them against)
// Invesco funds: TickerInside has no flow series at all for them (SEC-filed issuer). Invesco's own site
// publishes today's NAV and shares outstanding per fund but no history, so each daily run adds one row and
// keeps the rows already in the published file: flows start from the second collected day.
// CUSIPs are fixed for a fund's life; written here because invesco.com serves GitHub's runners a page without them.
const INVESCO_CUSIP = { RSP: '46137V357', RSPT: '46137V282', RSPF: '46137V340', RSPH: '46137V332', RSPG: '46137V365', RSPN: '46137V324', RSPC: '46137Y609',
  RSPD: '46137V381', RSPS: '46137V373', RSPM: '46137V316', RSPR: '46137V290', RSPU: '46137V274', QQQM: '46138G649', SPLV: '46138E354',
  SPHQ: '46137V241', RSPE: '46138G516', PBW: '46137V134', PHO: '46137V142', PSI: '46137V647', PNQI: '46137V530', TAN: '46138G706' };
const INVESCO = Object.keys(INVESCO_CUSIP);
const args = process.argv.slice(2);
const out = args[0] && /\.json$/i.test(args[0]) ? args.shift() : 'issuer-flows.json';
const pick = l => l.map(t => t.toUpperCase()).filter(t => /^[A-Z0-9.\-]{1,12}$/.test(t));
const asked = args.length ? pick(args) : null;
const tickers = asked ? asked.filter(t => !INVESCO.includes(t)) : DEFAULT;
const invesco = asked ? asked.filter(t => INVESCO.includes(t)) : INVESCO;
const KEEP = 70;   // trading days kept per fund: covers the 20-close flow window plus calibration days
const urlFor = t => `https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/navhist-us-en-${t.toLowerCase()}.xlsx`;

// ---- minimal .xlsx reader: zip central directory → inflate → regex the two XML parts we need ----
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28), start = off + 30 + lnl + lel;
    const raw = buf.subarray(start, start + csize);
    files.set(name, () => method === 8 ? zlib.inflateRawSync(raw) : method === 0 ? raw : (() => { throw new Error('zip method ' + method); })());
    p += 46 + nl + el + cl;
  }
  return files;
}
const xmlText = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function isoDate(v, isText) {
  if (isText) {
    const m = String(v).trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);           // 19-Nov-2026
    if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const iso = String(v).match(/^(\d{4}-\d{2}-\d{2})/); return iso ? iso[1] : '';
  }
  const serial = Number(v);                                                          // Excel day serial
  return Number.isFinite(serial) && serial > 20000 ? new Date(Date.UTC(1899, 11, 30) + serial * 864e5).toISOString().slice(0, 10) : '';
}
function readNavHistory(buf) {
  const files = unzip(buf);
  const ssPart = files.get('xl/sharedStrings.xml'), sheetName = [...files.keys()].find(k => /^xl\/worksheets\/sheet1\.xml$/.test(k));
  if (!sheetName) throw new Error('no worksheet');
  const ss = ssPart ? [...ssPart().toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText(m[1])) : [];
  const rows = [...files.get(sheetName)().toString('utf8').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(m =>
    [...m[1].matchAll(/<c([^>]*)>(?:<f>[^<]*<\/f>)?<v>([^<]*)<\/v><\/c>/g)].map(c => /t="s"/.test(c[1]) ? { s: ss[Number(c[2])] } : { v: c[2] }));
  const hi = rows.findIndex(r => { const h = r.map(c => String(c.s || '').toLowerCase()); return h.includes('date') && h.some(x => x.includes('shares outstanding')); });
  if (hi < 0) throw new Error('no Date / Shares Outstanding header');
  const head = rows[hi].map(c => String(c.s || '').toLowerCase().trim());
  const iD = head.indexOf('date'), iN = head.indexOf('nav'), iS = head.findIndex(x => x.includes('shares outstanding')), iT = head.findIndex(x => x.includes('net assets'));
  if (iN < 0) throw new Error('no NAV column');
  const num = c => c && c.v != null && Number.isFinite(Number(c.v)) ? Number(c.v) : null;
  const data = [];
  for (const r of rows.slice(hi + 1)) {
    const d = r[iD] ? isoDate(r[iD].s != null ? r[iD].s : r[iD].v, r[iD].s != null) : '';
    const nav = num(r[iN]), sh = num(r[iS]), tna = iT >= 0 ? num(r[iT]) : null;
    if (d && nav > 0 && sh > 0) data.push([d, nav, sh, tna]);
  }
  data.sort((a, b) => a[0].localeCompare(b[0]));
  return data;
}

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; etf-dashboard-refresh)' };
let prev = {};
try { prev = JSON.parse(fs.readFileSync(out, 'utf8')).funds || {}; } catch (e) { /* first run: nothing collected yet */ }

// Invesco: the product page names the fund's CUSIP; Invesco's price API answers by CUSIP only.
const invUrl = t => `https://www.invesco.com/us/financial-products/etfs/product-detail?audienceType=Investor&ticker=${t}`;
async function invescoToday(t) {
  const cusip = INVESCO_CUSIP[t] || (prev[t] && prev[t].cusip) || ((await (await fetch(invUrl(t), { headers: UA })).text()).match(/name="cusip" content="([0-9A-Z]{9})"/) || [])[1];
  if (!cusip) throw new Error('no CUSIP on the product page');
  const r = await fetch(`https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/${cusip}/prices?idType=cusip&variationType=priceListing&productType=ETF&productSubType=ETF`, { headers: UA });
  if (!r.ok) throw new Error('price API HTTP ' + r.status);
  const j = await r.json(), d = String(j.effectiveDate || '').slice(0, 10), nav = Number(j.nav), sh = Number(j.sharesOutstanding), tna = Number(j.marketValue);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(nav > 0) || !(sh > 0)) throw new Error('no NAV / shares outstanding in the answer');
  return { cusip, row: [d, nav, sh, tna > 0 ? tna : nav * sh] };
}

const funds = {}, failed = {};
for (const t of invesco) {
  const old = prev[t] && prev[t].issuer === 'Invesco' && Array.isArray(prev[t].rows) ? prev[t] : null;
  try {
    const { cusip, row } = await invescoToday(t);
    const rows = (old ? old.rows.filter(r => r[0] !== row[0]) : []).concat([row]).sort((a, b) => a[0].localeCompare(b[0])).slice(-KEEP);
    funds[t] = { issuer: 'Invesco', snapshot: true, cusip, source_url: invUrl(t), through: rows[rows.length - 1][0], columns: ['date', 'nav', 'shares_outstanding', 'total_net_assets'], rows };
    console.log(`${t}: ${rows.length} saved day(s), through ${funds[t].through}`);
  } catch (e) {
    failed[t] = String(e.message || e); console.error(`${t}: skipped — ${failed[t]}`);
    if (old) funds[t] = old;   // keep the days already collected
  }
  await new Promise(res => setTimeout(res, 700));
}
for (const t of tickers) {
  try {
    const r = await fetch(urlFor(t), { headers: UA, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rows = readNavHistory(Buffer.from(await r.arrayBuffer()));
    if (rows.length < 3) throw new Error('only ' + rows.length + ' usable rows');
    funds[t] = { source_url: urlFor(t), through: rows[rows.length - 1][0], columns: ['date', 'nav', 'shares_outstanding', 'total_net_assets'], rows: rows.slice(-KEEP) };
    console.log(`${t}: ${rows.length} rows, through ${funds[t].through}`);
  } catch (e) { failed[t] = String(e.message || e); console.error(`${t}: skipped — ${failed[t]}`); }
  await new Promise(res => setTimeout(res, 700));   // be gentle with the issuer's site
}
if (!Object.keys(funds).length) { console.error('no fund files read — leaving any existing output untouched'); process.exit(1); }
const doc = {
  schema: 'etf-issuer-flows/1',
  generated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
  source: 'State Street Global Advisors (SPDR) daily NAV history files, ssga.com; Invesco daily fund prices, invesco.com (one day per run, collected from the first run on)',
  method: 'Raw daily NAV, shares outstanding and net assets. The dashboard derives flow = change in shares outstanding × NAV and checks the timing against TickerInside before using it; Invesco funds have no TickerInside flows to check against and are labelled not checked.',
  funds, failed
};
fs.writeFileSync(out, JSON.stringify(doc) + '\n');
console.log(`wrote ${out}: ${Object.keys(funds).length} funds, ${Object.keys(failed).length} skipped`);
