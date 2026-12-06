"""Free data the browser cannot fetch itself (no CORS headers), for the local server.

Python standard library only (3.9+). Ports of tools/yahoo-ohlc-csv.mjs and tools/issuer-flows.mjs,
plus a daily iShares collector:

  yahoo_ohlc_csv(ticker)        Yahoo daily OHLC as Date,Open,High,Low,Close,Adj Close,Volume
  spdr_nav_history(ticker)      SPDR NAV / shares outstanding / net assets, ~last 70+ sessions
  collect_ishares(data_dir)     today's NAV + net assets for every iShares ETF (one request),
                                appended to data/ishares-daily.json. iShares publishes no history,
                                so this is the only way to build one: run it every weekday.
  build_issuer_flows(data_dir)  issuer-flows.json document (schema etf-issuer-flows/1) for the page

CLI:
  python tools/issuer_data.py collect                 # iShares snapshot (for a daily scheduled task)
  python tools/issuer_data.py merge FILE [--allow-jumps]
                                                      # add days from the private cloud collector's ishares-daily.json
  python tools/issuer_data.py flows [out.json]        # SPDR + Invesco + iShares -> issuer-flows.json
  python tools/issuer_data.py ohlc SPY [out.csv]
"""
import datetime as dt
import io
import json
import math
import os
import re
import shutil
import sys
import time
import urllib.request
import zipfile
from html import unescape

UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'
SPDR_FUNDS = ['SPY', 'XLK', 'XLF', 'XLV', 'XLE', 'XLI', 'XLU', 'XLY', 'XLC', 'XLP', 'XLB', 'XLRE',
              'DIA', 'MDY', 'SPYG', 'SPYV', 'SPTM', 'XBI', 'KRE', 'KBE', 'XOP', 'XHB', 'XME', 'XRT']
SPDR_URL = 'https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/navhist-us-en-{}.xlsx'
ISHARES_SCREENER = ('https://www.ishares.com/us/product-screener/product-screener-v3.1.jsn?dcrPath=/templatedata/config/'
                    'product-screener-v3/data/en/us-ishares/ishares-product-screener-backend-config&siteEntryPassthrough=true')
KEEP_ROWS = 70          # sessions per fund in issuer-flows.json: 20-close window + calibration days
KEEP_SNAPSHOTS = 260    # iShares days kept in data/ishares-daily.json (~1 year, ~48 KB a day, ~12 MB)
SCHEMA = 'ishares-daily/1'
MERGE_MAX_BYTES = 30 * 1024 * 1024
TICKER_RE = re.compile(r'^[A-Z0-9.\-]{1,12}$')
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def fetch(url, timeout=60):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x == x and abs(x) != float('inf') else None


def _fmt(v):
    if v is None:
        return ''
    s = repr(round(v, 6))
    return s[:-2] if s.endswith('.0') else s


# ---------------- Yahoo daily OHLC ----------------
def yahoo_ohlc_csv(ticker):
    url = ('https://query1.finance.yahoo.com/v8/finance/chart/' + urllib.request.quote(ticker)
           + '?period1=0&period2=%d&interval=1d&events=div%%2Csplits' % int(time.time()))
    try:
        j = json.loads(fetch(url, 30))
    except urllib.error.HTTPError as e:
        raise RuntimeError('%s: HTTP %d' % (ticker, e.code)) from None
    res = ((j.get('chart') or {}).get('result') or [None])[0]
    if not res or not res.get('timestamp'):
        raise RuntimeError('%s: no chart data' % ticker)
    q = res['indicators']['quote'][0]
    adj = ((res['indicators'].get('adjclose') or [{}])[0] or {}).get('adjclose')
    off = (res.get('meta') or {}).get('gmtoffset') or 0
    out = ['Date,Open,High,Low,Close,Adj Close,Volume']
    for i, ts in enumerate(res['timestamp']):
        o, h, l, c = (_num(q[k][i]) for k in ('open', 'high', 'low', 'close'))
        if None in (o, h, l, c):
            continue
        d = dt.datetime.fromtimestamp(ts + off, dt.timezone.utc).strftime('%Y-%m-%d')
        a = _num(adj[i]) if adj else c
        vol = _num(q['volume'][i])
        out.append(','.join([d, _fmt(o), _fmt(h), _fmt(l), _fmt(c), _fmt(a if a is not None else c), '' if vol is None else str(int(vol))]))
    if len(out) < 2:
        raise RuntimeError('%s: no usable rows' % ticker)
    return '\n'.join(out) + '\n'


# ---------------- SPDR NAV history (.xlsx) ----------------
_MON = {m: i + 1 for i, m in enumerate('jan feb mar apr may jun jul aug sep oct nov dec'.split())}


def _iso(v, is_text):
    if is_text:
        m = re.match(r'^(\d{1,2})-([A-Za-z]{3})-(\d{4})$', str(v).strip())          # 19-Nov-2026
        if m and m.group(2).lower() in _MON:
            return '%s-%02d-%02d' % (m.group(3), _MON[m.group(2).lower()], int(m.group(1)))
        m = re.match(r'^(\d{4}-\d{2}-\d{2})', str(v))
        return m.group(1) if m else ''
    x = _num(v)                                                                       # Excel day serial
    return (dt.date(1899, 12, 30) + dt.timedelta(days=int(x))).isoformat() if x and x > 20000 else ''


def _xml_text(s):
    return unescape(re.sub(r'<[^>]+>', '', s))


def spdr_nav_history(ticker):
    z = zipfile.ZipFile(io.BytesIO(fetch(SPDR_URL.format(ticker.lower()))))
    names = z.namelist()
    ss = [_xml_text(m) for m in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode('utf-8', 'replace'), re.S)] \
        if 'xl/sharedStrings.xml' in names else []
    if 'xl/worksheets/sheet1.xml' not in names:
        raise RuntimeError('no worksheet')
    sheet = z.read('xl/worksheets/sheet1.xml').decode('utf-8', 'replace')
    rows = []
    for body in re.findall(r'<row[^>]*>(.*?)</row>', sheet, re.S):
        cells = []
        for attrs, v in re.findall(r'<c([^>]*)>(?:<f>[^<]*</f>)?<v>([^<]*)</v></c>', body):
            cells.append({'s': ss[int(v)]} if 't="s"' in attrs else {'v': v})
        rows.append(cells)
    hi = next((i for i, r in enumerate(rows)
               if 'date' in [str(c.get('s', '')).lower().strip() for c in r]
               and any('shares outstanding' in str(c.get('s', '')).lower() for c in r)), -1)
    if hi < 0:
        raise RuntimeError('no Date / Shares Outstanding header')
    head = [str(c.get('s', '')).lower().strip() for c in rows[hi]]
    i_d, i_n = head.index('date'), (head.index('nav') if 'nav' in head else -1)
    i_s = next(i for i, x in enumerate(head) if 'shares outstanding' in x)
    i_t = next((i for i, x in enumerate(head) if 'net assets' in x), -1)
    if i_n < 0:
        raise RuntimeError('no NAV column')
    cell = lambda r, i: _num(r[i]['v']) if 0 <= i < len(r) and 'v' in r[i] else None
    data = []
    for r in rows[hi + 1:]:
        if i_d >= len(r):
            continue
        c = r[i_d]
        d = _iso(c['s'], True) if 's' in c else _iso(c.get('v'), False)
        nav, sh, tna = cell(r, i_n), cell(r, i_s), cell(r, i_t)
        if d and nav and nav > 0 and sh and sh > 0:
            data.append([d, nav, sh, tna])
    data.sort(key=lambda x: x[0])
    return data


# ---------------- iShares daily collector ----------------
def _ymd(r):
    r = int(r)
    return '%04d-%02d-%02d' % (r // 10000, r // 100 % 100, r % 100)


def collect_ishares(data_dir):
    """Append today's iShares screener NAV + net assets to data/ishares-daily.json. Returns (as_of, n_funds)."""
    j = json.loads(fetch(ISHARES_SCREENER, 90))
    day = {}
    for rec in j.values():
        t = str(rec.get('localExchangeTicker') or '').upper()
        nav, tna = rec.get('navAmount') or {}, rec.get('totalNetAssetsFund') or rec.get('totalNetAssets') or {}
        nav_d, tna_d = (rec.get('navAmountAsOf') or {}).get('r'), (rec.get('totalNetAssetsFundAsOf') or {}).get('r')
        n, a = _num(nav.get('r')), _num(tna.get('r'))
        # only when NAV and net assets are for the same day: their ratio is that day's shares outstanding
        if re.match(r'^[A-Z0-9.\-]{1,12}$', t) and n and a and n > 0 and a > 0 and nav_d and nav_d == tna_d:
            day.setdefault(_ymd(nav_d), {})[t] = [n, a, (rec.get('productPageUrl') or '')]
    if not day:
        raise RuntimeError('iShares screener returned no NAV / net-assets pairs')
    path = os.path.join(data_dir, 'ishares-daily.json')
    store = _load_store(path)
    for d, funds in day.items():
        store['days'].setdefault(d, {}).update(funds)              # per fund: a few stale funds never wipe a full day
    _save_store(path, store)
    newest = max(day)
    return newest, len(day[newest])


def _load_store(path):
    if not os.path.exists(path):
        return {'schema': SCHEMA, 'source': ISHARES_SCREENER, 'days': {}}
    try:
        with open(path, encoding='utf-8') as f:
            store = json.load(f)
        if not isinstance(store, dict) or store.get('schema') != SCHEMA or not isinstance(store.get('days'), dict):
            raise ValueError('wrong shape')
    except (OSError, ValueError) as e:
        # never start over silently: these saved days cannot be downloaded again
        raise RuntimeError('%s is unreadable (%s). It was not overwritten: fix it or move it aside.' % (path, e)) from None
    return store


def _save_store(path, store):
    for d in sorted(store['days'])[:-KEEP_SNAPSHOTS]:
        del store['days'][d]
    store['updated_at'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.part'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(store, f, separators=(',', ':'))
    os.replace(tmp, path)


# ---------------- merge a file downloaded from the private cloud collector ----------------
# The file is treated as untrusted DATA: parsed with json only, every field checked, nothing executed.
JUMP = 0.5   # a fund whose NAV or share count moves over 50% in one saved step is not merged without --allow-jumps


def _entry(v):
    """[nav, net_assets, product_path] -> clean list, or None if it does not look like a real iShares entry."""
    if not isinstance(v, list) or len(v) not in (2, 3):
        return None
    nav, tna = v[0], v[1]
    if any(isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) for x in (nav, tna)):
        return None
    if not (0 < nav < 1e5 and 0 < tna < 1e13):
        return None
    url = v[2] if len(v) == 3 else ''
    if not isinstance(url, str) or len(url) > 200 or (url and not url.startswith('/us/')) or re.search(r'[\x00-\x1f<>"\']', url):
        return None
    return [float(nav), float(tna), url]


def _day_ok(d, today):
    if not isinstance(d, str) or not DATE_RE.match(d):
        return False
    try:
        x = dt.date.fromisoformat(d)
    except ValueError:
        return False
    return x.year >= 2020 and x <= today + dt.timedelta(days=1)


def merge_ishares(data_dir, path, today=None, allow_jumps=False):
    """Add the days of a downloaded ishares-daily.json to data/ishares-daily.json. Returns a summary dict.

    Days and funds you already saved always win. Raises RuntimeError (and changes nothing) when the file does not
    look right: wrong format, too many invalid entries, too many implausible jumps, or disagreement with your own days."""
    today = today or dt.datetime.now(dt.timezone.utc).date()
    if os.path.getsize(path) > MERGE_MAX_BYTES:
        raise RuntimeError('file is over %d MB' % (MERGE_MAX_BYTES // 1048576))

    def _bad(c):
        raise ValueError('non-finite number ' + c)
    try:
        with open(path, 'rb') as f:
            doc = json.loads(f.read(MERGE_MAX_BYTES + 1).decode('utf-8'), parse_constant=_bad)
    except (ValueError, UnicodeDecodeError) as e:
        raise RuntimeError('not a valid JSON file (%s)' % str(e)[:80]) from None
    if not isinstance(doc, dict) or doc.get('schema') != SCHEMA or not isinstance(doc.get('days'), dict):
        raise RuntimeError('not an %s file' % SCHEMA)
    if len(doc['days']) > 800:
        raise RuntimeError('too many days in the file (%d)' % len(doc['days']))
    incoming, rejected = {}, {'bad date': 0, 'bad ticker': 0, 'bad numbers': 0}
    for d, funds in doc['days'].items():
        if not _day_ok(d, today) or not isinstance(funds, dict) or len(funds) > 3000:
            rejected['bad date'] += len(funds) if isinstance(funds, dict) else 1
            continue
        for t, v in funds.items():
            if not TICKER_RE.match(str(t)):
                rejected['bad ticker'] += 1
                continue
            e = _entry(v)
            if e is None:
                rejected['bad numbers'] += 1
                continue
            incoming.setdefault(d, {})[t] = e
    n_in, n_rej = sum(len(v) for v in incoming.values()), sum(rejected.values())
    if not n_in:
        raise RuntimeError('nothing usable in the file')
    if n_rej > max(5, 0.02 * (n_in + n_rej)):
        raise RuntimeError('too many invalid entries (%d of %d); file not merged' % (n_rej, n_in + n_rej))

    store_path = os.path.join(data_dir, 'ishares-daily.json')
    store = _load_store(store_path)
    merged = {d: dict(f) for d, f in store['days'].items()}
    old_days = set(merged)
    last, added, kept, conflicts, overlap, jumps = {}, 0, 0, 0, 0, []
    for d in sorted(old_days | set(incoming)):
        local = dict(merged.get(d, {}))
        last.update(local)                                         # your own saved entries are the trusted baseline
        for t, e in incoming.get(d, {}).items():
            if t in local:                                         # yours wins; just note a big disagreement
                overlap += 1
                kept += 1
                if abs(e[0] / local[t][0] - 1) > 0.01 or abs(e[1] / local[t][1] - 1) > 0.01:
                    conflicts += 1
                continue
            p = last.get(t)
            if p and not allow_jumps and (abs(e[0] / p[0] - 1) > JUMP or abs((e[1] / e[0]) / (p[1] / p[0]) - 1) > JUMP):
                jumps.append('%s %s' % (t, d))
                continue
            merged.setdefault(d, {})[t] = e
            last[t] = e
            added += 1
    if jumps and len(jumps) > max(3, 0.02 * (added + len(jumps))):
        raise RuntimeError('%d implausible jumps (e.g. %s); file not merged. If they are real (splits), use --allow-jumps.'
                           % (len(jumps), ', '.join(jumps[:3])))
    if overlap and conflicts > max(3, 0.05 * overlap):
        raise RuntimeError('%d of %d overlapping entries disagree with your own saved days by over 1%%; file not merged'
                           % (conflicts, overlap))
    res = {'days_added': len(set(merged) - old_days), 'entries_added': added, 'kept_yours': kept,
           'disagreements': conflicts, 'jumps_skipped': jumps, 'rejected': rejected}
    if not added:
        return res
    if os.path.exists(store_path):                                 # a copy first, so any merge can be undone by hand
        bdir = os.path.join(data_dir, 'backup')
        os.makedirs(bdir, exist_ok=True)
        shutil.copy2(store_path, os.path.join(bdir, 'ishares-daily-%s.json' % time.strftime('%Y%m%d-%H%M%S')))
        for old in sorted(f for f in os.listdir(bdir) if re.match(r'^ishares-daily-[\d-]+\.json$', f))[:-5]:
            os.remove(os.path.join(bdir, old))
    store['days'] = merged
    _save_store(store_path, store)
    return res


def ishares_rows(data_dir):
    """{TICKER: {rows:[[date, nav, shares, tna]], url}} from the collected snapshots."""
    try:
        with open(os.path.join(data_dir, 'ishares-daily.json'), encoding='utf-8') as f:
            days = json.load(f).get('days') or {}
    except (OSError, ValueError):
        return {}
    out = {}
    for d in sorted(days):
        for t, v in days[d].items():
            nav, tna = v[0], v[1]
            e = out.setdefault(t, {'rows': [], 'url': v[2] if len(v) > 2 else ''})
            e['rows'].append([d, nav, round(tna / nav), tna])   # creation units are whole shares
    return out


# ---------------- Invesco: today's NAV + shares outstanding per fund, kept day by day ----------------
INVESCO_FUNDS = ['RSP', 'RSPT', 'RSPF', 'RSPH', 'RSPG', 'RSPN', 'RSPC', 'RSPD', 'RSPS', 'RSPM', 'RSPR', 'RSPU',
                 'QQQM', 'SPLV', 'SPHQ', 'RSPE', 'PBW', 'PHO', 'PSI', 'PNQI', 'TAN']   # same list as tools/issuer-flows.mjs
INVESCO_CUSIP = {'RSP': '46137V357', 'RSPT': '46137V282', 'RSPF': '46137V340', 'RSPH': '46137V332', 'RSPG': '46137V365', 'RSPN': '46137V324', 'RSPC': '46137Y609',
               'RSPD': '46137V381', 'RSPS': '46137V373', 'RSPM': '46137V316', 'RSPR': '46137V290', 'RSPU': '46137V274', 'QQQM': '46138G649', 'SPLV': '46138E354',
               'SPHQ': '46137V241', 'RSPE': '46138G516', 'PBW': '46137V134', 'PHO': '46137V142', 'PSI': '46137V647', 'PNQI': '46137V530', 'TAN': '46138G706'}   # fixed for a fund's life; invesco.com hides them from cloud runners
INVESCO_PAGE = 'https://www.invesco.com/us/financial-products/etfs/product-detail?audienceType=Investor&ticker={}'
INVESCO_PRICES = ('https://dng-api.invesco.com/cache/v1/accounts/en_US/shareclasses/{}/prices'
                  '?idType=cusip&variationType=priceListing&productType=ETF&productSubType=ETF')


def _text(url, timeout=30):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode('utf-8', 'replace')


def collect_invesco(data_dir, funds=INVESCO_FUNDS, log=print, pause=0.7):
    """Add today's row per Invesco fund to data/invesco-daily.json; Invesco publishes no history."""
    path = os.path.join(data_dir, 'invesco-daily.json')
    try:
        with open(path, encoding='utf-8') as f:
            saved = json.load(f)
    except (OSError, ValueError):
        saved = {}
    for t in funds:
        e = saved.setdefault(t, {'cusip': '', 'rows': []})
        e['cusip'] = e['cusip'] or INVESCO_CUSIP.get(t, '')
        try:
            if not e['cusip']:
                m = re.search(r'name="cusip" content="([0-9A-Z]{9})"', _text(INVESCO_PAGE.format(t)))
                if not m:
                    raise RuntimeError('no CUSIP on the product page')
                e['cusip'] = m.group(1)
            j = json.loads(_text(INVESCO_PRICES.format(e['cusip'])))
            d, nav, sh, tna = str(j.get('effectiveDate') or '')[:10], float(j.get('nav') or 0), float(j.get('sharesOutstanding') or 0), float(j.get('marketValue') or 0)
            if not re.match(r'^\d{4}-\d{2}-\d{2}$', d) or nav <= 0 or sh <= 0:
                raise RuntimeError('no NAV / shares outstanding in the answer')
            e['rows'] = sorted([x for x in e['rows'] if x[0] != d] + [[d, nav, sh, tna if tna > 0 else nav * sh]])[-KEEP_SNAPSHOTS:]
            log('Invesco %s: %d day(s), through %s' % (t, len(e['rows']), d))
        except Exception as ex:  # one fund must not drop the others
            log('Invesco %s: skipped (%s)' % (t, str(ex)[:200]))
        time.sleep(pause)
    os.makedirs(data_dir, exist_ok=True)
    _write(path, json.dumps(saved, separators=(',', ':')) + '\n')
    return {t: e for t, e in saved.items() if e.get('rows')}


# ---------------- issuer-flows.json ----------------
def build_issuer_flows(data_dir, spdr=SPDR_FUNDS, log=print, pause=0.7):
    funds, failed = {}, {}
    for t in spdr:
        try:
            rows = spdr_nav_history(t)
            if len(rows) < 3:
                raise RuntimeError('only %d usable rows' % len(rows))
            funds[t] = {'issuer': 'State Street SPDR', 'source_url': SPDR_URL.format(t.lower()), 'through': rows[-1][0],
                        'columns': ['date', 'nav', 'shares_outstanding', 'total_net_assets'], 'rows': rows[-KEEP_ROWS:]}
            log('SPDR %s: %d rows, through %s' % (t, len(rows), rows[-1][0]))
        except Exception as e:  # one bad file must not drop the others
            failed[t] = str(e)[:200]
            log('SPDR %s: skipped (%s)' % (t, failed[t]))
        time.sleep(pause)                                          # be gentle with the issuer's site
    try:
        inv = collect_invesco(data_dir, log=log)
    except Exception as e:
        inv = {}
        log('Invesco: skipped (%s)' % e)
    for t, e in inv.items():
        funds[t] = {'issuer': 'Invesco', 'snapshot': True, 'cusip': e['cusip'], 'source_url': INVESCO_PAGE.format(t),
                    'through': e['rows'][-1][0], 'columns': ['date', 'nav', 'shares_outstanding', 'total_net_assets'],
                    'rows': e['rows'][-KEEP_ROWS:]}
    ish = ishares_rows(data_dir)
    for t, e in ish.items():
        if t in funds:
            continue                                               # SPDR's own history wins where both exist
        funds[t] = {'issuer': 'iShares', 'source_url': 'https://www.ishares.com' + e['url'] if e['url'] else ISHARES_SCREENER,
                    'through': e['rows'][-1][0], 'columns': ['date', 'nav', 'shares_outstanding', 'total_net_assets'],
                    'rows': e['rows'][-KEEP_ROWS:]}
    if not funds:
        raise RuntimeError('no issuer data read')
    return {
        'schema': 'etf-issuer-flows/1',
        'generated_at': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': 'State Street SPDR daily NAV history files (ssga.com); iShares product screener and Invesco daily fund prices, saved daily on this PC (ishares.com, invesco.com)',
        'method': ('Raw daily NAV, shares outstanding and net assets (iShares: net assets / NAV). The dashboard derives '
                   'flow = change in shares outstanding x NAV and checks the timing against TickerInside before using it.'),
        'ishares_days': len({r[0] for e in ish.values() for r in e['rows']}),
        'funds': funds, 'failed': failed,
    }


def _write(path, text):
    tmp = path + '.part'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    os.replace(tmp, path)


if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data_dir = os.path.join(root, 'data')
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    try:
        if cmd == 'collect':
            d, n = collect_ishares(data_dir)
            print('iShares: %d funds as of %s -> data/ishares-daily.json' % (n, d))
        elif cmd == 'merge' and len(sys.argv) > 2:
            r = merge_ishares(data_dir, sys.argv[2], allow_jumps='--allow-jumps' in sys.argv)
            print('merged: %d new day(s), %d new entries; kept your own %d; %d disagreement(s); %d jump(s) skipped%s; rejected %s'
                  % (r['days_added'], r['entries_added'], r['kept_yours'], r['disagreements'], len(r['jumps_skipped']),
                     (' (' + ', '.join(r['jumps_skipped'][:5]) + ')') if r['jumps_skipped'] else '', r['rejected']))
        elif cmd == 'flows':
            out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(root, 'issuer-flows.json')
            doc = build_issuer_flows(data_dir)
            _write(out, json.dumps(doc, separators=(',', ':')) + '\n')
            print('wrote %s: %d funds, %d skipped' % (out, len(doc['funds']), len(doc['failed'])))
        elif cmd == 'ohlc' and len(sys.argv) > 2:
            t = sys.argv[2].upper()
            out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(root, t + '-ohlc.csv')
            _write(out, yahoo_ohlc_csv(t))
            print('wrote ' + out)
        else:
            print(__doc__)
            sys.exit(2)
    except Exception as e:
        print('error: %s' % e, file=sys.stderr)
        sys.exit(1)
