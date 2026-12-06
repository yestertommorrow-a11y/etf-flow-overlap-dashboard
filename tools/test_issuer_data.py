"""Tests for the iShares saver and the strict merge command. Standard library only (the workflow-structure tests
also need PyYAML and are skipped without it).

    python tools/test_issuer_data.py
"""
import datetime as dt
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import issuer_data as idata  # noqa: E402

spec = importlib.util.spec_from_file_location('collector', os.path.join(ROOT, 'ishares-collector', 'collect.py'))
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)

TODAY = dt.date(2026, 12, 5)
WORKFLOW = os.path.join(ROOT, 'ishares-collector', '.github', 'workflows', 'collect.yml')


def day(n=300, nav=100.0, shares=1_000_000.0, tag='F'):
    return {'%s%03d' % (tag, i): [nav + i, (nav + i) * shares, '/us/products/%d/x' % i] for i in range(n)}


def doc(days):
    return {'schema': 'ishares-daily/1', 'days': days}


class TmpCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.data = os.path.join(self.tmp, 'data')
        os.makedirs(self.data)
        self.store = os.path.join(self.data, 'ishares-daily.json')
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def write(self, name, obj, raw=False):
        p = os.path.join(self.tmp, name)
        with open(p, 'w', encoding='utf-8') as f:
            f.write(obj if raw else json.dumps(obj))
        return p

    def seed(self, days):
        with open(self.store, 'w', encoding='utf-8') as f:
            json.dump(doc(days), f)

    def saved(self):
        with open(self.store, encoding='utf-8') as f:
            return json.load(f)['days']

    def merge(self, p, **kw):
        return idata.merge_ishares(self.data, p, today=TODAY, **kw)

    def store_bytes(self):
        if not os.path.exists(self.store):
            return None
        with open(self.store, 'rb') as f:
            return f.read()

    def refuses(self, p, text, **kw):
        before = self.store_bytes()
        with self.assertRaises(RuntimeError) as cm:
            self.merge(p, **kw)
        self.assertIn(text, str(cm.exception))
        self.assertEqual(before, self.store_bytes(), 'store changed')
        self.assertFalse(os.path.exists(os.path.join(self.data, 'backup')), 'backup made for a refused merge')


class MergeGood(TmpCase):
    def test_merges_into_empty_store_and_is_idempotent(self):
        p = self.write('in.json', doc({'2026-12-02': day(), '2026-12-03': day(nav=101)}))
        r = self.merge(p)
        self.assertEqual((r['days_added'], r['entries_added']), (2, 600))
        self.assertEqual(sorted(self.saved()), ['2026-12-02', '2026-12-03'])
        r = self.merge(p)                                           # same file again: nothing new, nothing rewritten
        self.assertEqual((r['days_added'], r['entries_added'], r['kept_yours']), (0, 0, 600))
        self.assertFalse(os.path.exists(os.path.join(self.data, 'backup')))

    def test_your_own_values_win_and_a_backup_is_made(self):
        self.seed({'2026-12-02': day(nav=100)})
        incoming = day(nav=100)
        incoming['F000'][0] = 100.4                                # 0.4 % different: kept yours, no alarm
        r = self.merge(self.write('in.json', doc({'2026-12-02': incoming, '2026-12-03': day(nav=101)})))
        self.assertEqual(r['days_added'], 1)
        self.assertEqual(self.saved()['2026-12-02']['F000'][0], 100.0)
        self.assertEqual(len(os.listdir(os.path.join(self.data, 'backup'))), 1)

    def test_backups_are_capped_at_five(self):
        self.seed({'2026-11-02': day()})
        bdir = os.path.join(self.data, 'backup')
        os.makedirs(bdir)
        for i in range(7):
            open(os.path.join(bdir, 'ishares-daily-20260101-00000%d.json' % i), 'w').close()
        self.merge(self.write('in.json', doc({'2026-12-03': day()})))
        self.assertEqual(len([f for f in os.listdir(bdir) if f.startswith('ishares-daily-')]), 5)

    def test_a_few_invalid_entries_are_dropped_not_fatal(self):
        d = day()
        d['bad ticker!'] = [1, 1]
        d['lower'] = [1, 1]
        d['F001'] = [-5, 10]
        r = self.merge(self.write('in.json', doc({'2026-12-03': d})))
        self.assertEqual(r['entries_added'], 299)
        self.assertEqual(r['rejected']['bad ticker'], 2)
        self.assertEqual(r['rejected']['bad numbers'], 1)


class MergeRefusesBadFiles(TmpCase):
    def setUp(self):
        super().setUp()
        self.seed({'2026-12-02': day()})

    def test_not_json(self):
        self.refuses(self.write('x.json', '<html>login</html>', raw=True), 'not a valid JSON')

    def test_nan_and_infinity_literals(self):
        self.refuses(self.write('x.json', '{"schema":"ishares-daily/1","days":{"2026-12-03":{"AAA":[NaN,5]}}}', raw=True), 'not a valid JSON')

    def test_wrong_schema_or_shape(self):
        self.refuses(self.write('x.json', {'schema': 'other', 'days': {}}), 'not an ishares-daily/1 file')
        self.refuses(self.write('y.json', [1, 2, 3]), 'not an ishares-daily/1 file')
        self.refuses(self.write('z.json', {'schema': 'ishares-daily/1', 'days': []}), 'not an ishares-daily/1 file')

    def test_too_large(self):
        old = idata.MERGE_MAX_BYTES
        idata.MERGE_MAX_BYTES = 100
        try:
            self.refuses(self.write('x.json', doc({'2026-12-03': day()})), 'over')
        finally:
            idata.MERGE_MAX_BYTES = old

    def test_too_many_days(self):
        days = {(dt.date(2026, 1, 1) + dt.timedelta(days=i)).isoformat(): {} for i in range(801)}
        self.refuses(self.write('x.json', doc(days)), 'too many days')

    def test_future_and_ancient_dates_and_code_like_keys(self):
        days = {'2027-01-15': day(10), '2019-05-01': day(10), "__import__('os').system('calc')": day(10), '2026-13-40': day(10),
                '2026-12-03': {'__IMPORT__': [1, 2], 'EVIL;DEL': [1, 2]}}
        self.refuses(self.write('x.json', doc(days)), 'nothing usable')

    def test_too_many_bad_entries(self):
        d = day(100)
        for i in range(20):
            d['G%03d' % i] = ['100', 1e9]                          # numbers as strings
        self.refuses(self.write('x.json', doc({'2026-12-03': d})), 'too many invalid entries')

    def test_bad_number_kinds(self):
        for bad in ([True, 5], [0, 5], [5, 0], [-1, 5], [1e9, 5], [5, 1e14], [5], [5, 5, 5, 5], ['a', 'b'], [None, None]):
            self.assertIsNone(idata._entry(bad), bad)
        for bad in ('http://evil/x', '/us/<script>', '/us/' + 'a' * 300, 5):
            self.assertIsNone(idata._entry([100, 1e9, bad]), bad)
        self.assertEqual(idata._entry([100, 1e9]), [100.0, 1e9, ''])

    def test_one_jump_is_skipped_and_reported(self):
        d = day()
        d['F005'][0] *= 3                                          # NAV triples overnight
        r = self.merge(self.write('x.json', doc({'2026-12-03': d})))
        self.assertEqual(r['jumps_skipped'], ['F005 2026-12-03'])
        self.assertEqual(r['entries_added'], 299)
        self.assertNotIn('F005', self.saved()['2026-12-03'])

    def test_share_count_jump_is_skipped_too(self):
        d = day()
        d['F007'][1] *= 4                                          # net assets x4 at the same NAV = shares x4
        r = self.merge(self.write('x.json', doc({'2026-12-03': d})))
        self.assertEqual(r['jumps_skipped'], ['F007 2026-12-03'])

    def test_many_jumps_refuse_the_whole_file(self):
        d = day()
        for i in range(30):
            d['F%03d' % i][1] *= 5
        self.refuses(self.write('x.json', doc({'2026-12-03': d})), 'implausible jumps')

    def test_allow_jumps_accepts_real_splits(self):
        d = day()
        for i in range(30):
            d['F%03d' % i][0] *= 3
        r = self.merge(self.write('x.json', doc({'2026-12-03': d})), allow_jumps=True)
        self.assertEqual(r['entries_added'], 300)

    def test_disagreement_with_your_own_days_refuses(self):
        d = day()
        for i in range(60):                                        # 20 % of the overlap differs by 10 %
            d['F%03d' % i][1] *= 1.1
        self.refuses(self.write('x.json', doc({'2026-12-02': d, '2026-12-03': day()})), 'disagree')

    def test_unreadable_local_store_is_never_overwritten(self):
        with open(self.store, 'w') as f:
            f.write('{broken')
        p = self.write('x.json', doc({'2026-12-03': day()}))
        with self.assertRaises(RuntimeError) as cm:
            self.merge(p)
        self.assertIn('unreadable', str(cm.exception))
        self.assertEqual(self.store_bytes(), b'{broken')


def screener(n=250, nav_d=20261202, tna_d=20261202, tag='F', nav=100.0):
    return {str(i): {'localExchangeTicker': '%s%03d' % (tag, i), 'navAmount': {'r': nav + i}, 'totalNetAssetsFund': {'r': (nav + i) * 1e6},
                     'navAmountAsOf': {'r': nav_d}, 'totalNetAssetsFundAsOf': {'r': tna_d}, 'productPageUrl': '/us/products/%d/x' % i}
            for i in range(n)}


class Collector(TmpCase):
    def run_collect(self, scr, today=TODAY):
        return collector.collect(self.data, today=today, reply=json.dumps(scr).encode())

    def test_saves_and_second_run_changes_nothing(self):
        newest, n, changed = self.run_collect(screener())
        self.assertEqual((newest, n, changed), ('2026-12-02', 250, 250))
        self.assertEqual(self.run_collect(screener())[2], 0)
        self.assertEqual(len(self.saved()['2026-12-02']), 250)

    def test_broken_reply_saves_nothing(self):
        with self.assertRaises(RuntimeError):
            self.run_collect(screener(n=50))
        self.assertFalse(os.path.exists(self.store))

    def test_nav_and_net_assets_must_be_the_same_day(self):
        s = screener(n=300)
        for i in range(60):
            s[str(i)]['totalNetAssetsFundAsOf'] = {'r': 20261130}
        _, n, _ = self.run_collect(s)
        self.assertEqual(n, 240)

    def test_future_dates_bad_tickers_and_numbers_are_skipped(self):
        s = screener(n=260)
        s['0']['navAmountAsOf'] = {'r': 20270101}; s['0']['totalNetAssetsFundAsOf'] = {'r': 20270101}
        s['1']['localExchangeTicker'] = 'bad ticker'
        s['2']['navAmount'] = {'r': -1}
        s['3']['navAmount'] = {'r': float('nan')}
        s['4']['productPageUrl'] = 'http://evil.example/'
        _, n, _ = self.run_collect(s)
        self.assertEqual(n, 256)                                   # 0-3 skipped; 4 kept with its URL blanked
        self.assertEqual(self.saved()['2026-12-02']['F004'][2], '')

    def test_stale_funds_never_wipe_a_full_day(self):
        self.run_collect(screener(250))
        s = screener(250, nav_d=20261203, tna_d=20261203)
        for i in range(3):                                         # three funds still report the old day, with new values
            s[str(i)].update({'navAmountAsOf': {'r': 20261202}, 'totalNetAssetsFundAsOf': {'r': 20261202}, 'navAmount': {'r': 55.0}})
        self.run_collect(s)
        self.assertEqual(len(self.saved()['2026-12-02']), 250)
        self.assertEqual(self.saved()['2026-12-02']['F000'][0], 55.0)

    def test_unreadable_saved_file_stops_the_job(self):
        with open(self.store, 'w') as f:
            f.write('garbage')
        with self.assertRaises(RuntimeError):
            self.run_collect(screener())
        self.assertEqual(self.store_bytes(), b'garbage')

    def test_keeps_only_the_newest_260_days(self):
        days = {(dt.date(2025, 1, 1) + dt.timedelta(days=i)).isoformat(): {'AAA': [1.0, 2.0, '']} for i in range(270)}
        self.seed(days)
        self.run_collect(screener())
        self.assertEqual(len(self.saved()), 260)
        self.assertIn('2026-12-02', self.saved())


class Workflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            import yaml
        except ImportError:
            raise unittest.SkipTest('PyYAML not installed')
        with open(WORKFLOW, encoding='utf-8') as f:
            cls.text = f.read()
        cls.wf = yaml.safe_load(cls.text)

    def test_no_default_permissions_and_one_minimal_job(self):
        self.assertEqual(self.wf['permissions'], {})
        jobs = self.wf['jobs']
        self.assertEqual(list(jobs), ['collect'])
        self.assertEqual(jobs['collect']['permissions'], {'contents': 'write'})

    def test_only_manual_and_scheduled_triggers(self):
        triggers = self.wf.get('on') or self.wf.get(True)          # YAML reads a bare `on` as True
        self.assertEqual(sorted(triggers), ['schedule', 'workflow_dispatch'])

    def test_every_action_is_first_party_and_pinned_to_a_commit(self):
        import re
        uses = re.findall(r'uses:\s*(\S+)', self.text)
        self.assertEqual(len(uses), 1)
        for u in uses:
            self.assertRegex(u, r'^actions/[a-z\-]+@[0-9a-f]{40}$')

    def test_no_secrets_or_personal_tokens(self):
        self.assertNotIn('secrets.', self.text)
        self.assertNotRegex(self.text, r'ghp_|github_pat_|PERSONAL')
        self.assertNotRegex(self.text, r'@(gmail|outlook|hotmail|yahoo)\.')

    def test_commits_as_the_bot_not_a_person(self):
        self.assertIn('github-actions[bot]', self.text)
        self.assertIn('users.noreply.github.com', self.text)

    def test_the_private_check_runs_before_anything_is_saved(self):
        steps = self.wf['jobs']['collect']['steps']
        self.assertTrue(steps[0]['name'].startswith('Stop unless this repository is private'))
        self.assertLess(self.text.index('private'), self.text.index('collect.py'))
        self.assertLess(self.text.index('private'), self.text.index('git push'))

    def _bash(self):
        for c in (r'C:\Program Files\Git\bin\bash.exe', shutil.which('bash')):
            if c and os.path.exists(c) and 'system32' not in c.lower():
                return c
        self.skipTest('no Git Bash / bash found')

    def _run_guard(self, fake):
        block = self.wf['jobs']['collect']['steps'][0]['run']
        prefix = 'gh() { if [ "$FAKE_GH" = fail ]; then return 1; fi; echo "$FAKE_GH"; }; '
        env = dict(os.environ, FAKE_GH=fake, GITHUB_REPOSITORY='me/repo', GH_TOKEN='t')
        return subprocess.run([self._bash(), '-e', '-c', prefix + block], env=env, capture_output=True, text=True)

    def test_guard_passes_only_for_a_private_repo(self):
        self.assertEqual(self._run_guard('true').returncode, 0)

    def test_guard_stops_for_a_public_repo(self):
        r = self._run_guard('false')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('not private', r.stdout + r.stderr)

    def test_guard_fails_closed_when_visibility_cannot_be_read(self):
        self.assertNotEqual(self._run_guard('fail').returncode, 0)
        self.assertNotEqual(self._run_guard('').returncode, 0)


if __name__ == '__main__':
    unittest.main(verbosity=1)
