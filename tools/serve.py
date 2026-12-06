"""Local server for the dashboard: no GitHub, Vercel, accounts, keys or installs beyond Python 3.9+.

Serves this folder at http://127.0.0.1:8765/ and fetches the CORS-blocked free sources on demand:
  GET /<TICKER>-ohlc.csv   Yahoo daily OHLC for any ticker (cached in cache/ for 6 h)
  GET /issuer-flows.json   SPDR NAV history + the iShares days saved in data/ (rebuilt every 6 h;
                           the previous copy is served while it rebuilds)
While it runs, it also saves the iShares snapshot every 6 h (data/ishares-daily.json). That file
cannot be rebuilt: iShares publishes no history, so keep it and let the server (or the scheduled
`python tools/issuer_data.py collect`) run on weekdays.

Usage: python tools/serve.py [--port 8765] [--open]
Binds to 127.0.0.1 only: Yahoo / issuer data is for personal use, never expose it on a network.
"""
import json
import mimetypes
import os
import re
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import issuer_data as src  # noqa: E402

ROOT = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE, DATA = os.path.join(ROOT, 'cache'), os.path.join(ROOT, 'data')
MAX_AGE = 6 * 3600
TICKER = re.compile(r'^[A-Z0-9.\-^=]{1,15}$')
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
         '.json': 'application/json', '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
         '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'}
os.makedirs(CACHE, exist_ok=True)
os.makedirs(DATA, exist_ok=True)


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def age(path):
    try:
        return time.time() - os.path.getmtime(path)
    except OSError:
        return float('inf')


def write_atomic(path, text):
    tmp = path + '.part'                    # a failed fetch never replaces the last good file
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    os.replace(tmp, path)


_locks, _locks_guard = {}, threading.Lock()


def lock_for(key):
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


# ---------- issuer data: one refresh at a time, in the background ----------
FLOWS = os.path.join(CACHE, 'issuer-flows.json')
_refreshing = threading.Lock()


def refresh_issuer(force=False):
    if not _refreshing.acquire(blocking=False):
        return                                                 # already running
    try:
        snap = os.path.join(DATA, 'ishares-daily.json')
        if force or age(snap) > MAX_AGE:
            try:
                d, n = src.collect_ishares(DATA)
                log('iShares snapshot saved: %d funds as of %s' % (n, d))
            except Exception as e:
                log('iShares snapshot failed: %s' % e)
        if force or age(FLOWS) > MAX_AGE or age(snap) < age(FLOWS):
            log('Building issuer-flows.json (SPDR files, ~20 s) ...')
            try:
                doc = src.build_issuer_flows(DATA, log=lambda *_: None)
                write_atomic(FLOWS, json.dumps(doc, separators=(',', ':')) + '\n')
                log('issuer-flows.json: %d funds (%d iShares days saved), %d skipped'
                    % (len(doc['funds']), doc['ishares_days'], len(doc['failed'])))
            except Exception as e:
                log('issuer-flows.json failed: %s' % e)
    finally:
        _refreshing.release()


def refresh_in_background():
    threading.Thread(target=refresh_issuer, daemon=True).start()


def scheduler():
    while True:
        refresh_issuer()
        time.sleep(1800)                                       # checks every 30 min; work happens when 6 h old


class Handler(BaseHTTPRequestHandler):
    server_version = 'etf-dashboard'

    def log_message(self, fmt, *args):                         # keep the window readable: errors only
        if args and str(args[1])[:1] in '45':
            log('%s %s' % (args[1], self.path))

    def send(self, code, ctype, body, extra=None):
        if isinstance(body, str):
            body = body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def send_file(self, path, extra=None):
        ext = os.path.splitext(path)[1].lower()
        with open(path, 'rb') as f:
            self.send(200, TYPES.get(ext) or mimetypes.guess_type(path)[0] or 'application/octet-stream', f.read(), extra)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            p = re.sub(r'/{2,}', '/', unquote(urlsplit(self.path).path))
            if p == '/':
                p = '/index.html'
            m = re.match(r'^/([^/]+)-ohlc\.csv$', p, re.I)
            if m and TICKER.match(m.group(1).upper()):
                return self.ohlc(m.group(1).upper())
            if p == '/issuer-flows.json':
                return self.issuer()
            full = os.path.realpath(os.path.join(ROOT, p.lstrip('/')))
            rel = full[len(ROOT):]
            # stay inside the folder; never serve dot-folders (.github, .claude) or half-written files
            if not full.startswith(ROOT + os.sep) or re.search(r'[\\/]\.', rel) or full.endswith('.part'):
                return self.send(403, 'text/plain', 'Forbidden')
            if not os.path.isfile(full):
                return self.send(404, 'text/plain', 'Not found: ' + p)
            self.send_file(full)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            log('error', self.path, e)
            try:
                self.send(500, 'text/plain', 'Server error')
            except Exception:
                pass

    def ohlc(self, t):
        cached, published = os.path.join(CACHE, t + '-ohlc.csv'), os.path.join(ROOT, t + '-ohlc.csv')
        with lock_for(t):
            if age(cached) > MAX_AGE:
                try:
                    write_atomic(cached, src.yahoo_ohlc_csv(t))
                    log('Yahoo %s ok' % t)
                except Exception as e:
                    why = str(e)[:200]
                    log('Yahoo %s failed: %s' % (t, why))
                    for f in (cached, published):
                        if os.path.isfile(f):
                            return self.send_file(f, {'X-Data-Source': 'stale: ' + why.encode('ascii', 'replace').decode()})
                    return self.send(404, 'text/plain; charset=utf-8', 'Yahoo has no daily prices for %s (%s)' % (t, why))
        self.send_file(cached, {'X-Data-Source': 'yahoo'})

    def issuer(self):
        have = [f for f in (FLOWS, os.path.join(ROOT, 'issuer-flows.json')) if os.path.isfile(f)]
        if have:
            refresh_in_background()
            return self.send_file(min(have, key=age))
        refresh_issuer()                                       # first run ever: wait for it
        if os.path.isfile(FLOWS):
            return self.send_file(FLOWS)
        self.send(404, 'text/plain', 'Issuer files unavailable right now')


def main():
    argv = sys.argv[1:]
    port = int(argv[argv.index('--port') + 1]) if '--port' in argv else int(os.environ.get('PORT') or 8765)
    try:
        httpd = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    except OSError:
        print('Port %d is busy: the dashboard may already be running at http://127.0.0.1:%d/ (or use --port %d).'
              % (port, port, port + 1))
        sys.exit(1)
    url = 'http://127.0.0.1:%d/' % port
    log('ETF dashboard at %s  (close this window or press Ctrl+C to stop)' % url)
    threading.Thread(target=scheduler, daemon=True).start()
    if '--open' in argv:
        webbrowser.open(url)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
