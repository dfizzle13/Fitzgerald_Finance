from contextlib import closing
import http.cookiejar
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Server'))
from main import FinanceHTTPServer

DATA = {'budgets': [], 'transactions': [], 'incomes': [], 'categories': [], 'bills': [], 'monthlyArchives': [], 'theme': 'evergreen'}
PASSWORD = 'test-household-password'

class Client:
    def __init__(self, url):
        self.url, self.csrf = url, ''
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def call(self, path, method='GET', data=None, csrf=True):
        headers = {'Content-Type': 'application/json', 'X-Finance-Request': '1'}
        if csrf:
            headers['X-CSRF-Token'] = self.csrf
        request = urllib.request.Request(self.url + path, data=None if data is None else json.dumps(data).encode(), method=method, headers=headers)
        try:
            response = self.opener.open(request)
        except urllib.error.HTTPError as error:
            response = error
        raw = response.read()
        response.close()
        result = json.loads(raw) if response.headers.get_content_type() == 'application/json' else raw.decode()
        if isinstance(result, dict) and 'csrf' in result:
            self.csrf = result['csrf']
        return response.status, result

class HouseholdServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / 'finance.sqlite3'
        self.server = FinanceHTTPServer(('127.0.0.1', 0), self.path)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = 'http://127.0.0.1:' + str(self.server.server_port)
        self.admin = Client(self.url)
        status, result = self.admin.call('/api/setup', 'POST', {'username': 'householdAdmin', 'password': PASSWORD, 'data': DATA})
        self.assertEqual(status, 201)
        self.assertEqual(result['user']['role'], 'admin')
    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()
    def member(self):
        self.assertEqual(self.admin.call('/api/users', 'POST', {'username': 'spouse', 'password': PASSWORD})[0], 201)
        member = Client(self.url)
        self.assertEqual(member.call('/api/login', 'POST', {'username': 'spouse', 'password': PASSWORD})[0], 200)
        return member
    def test_installable_finance_uses_live_household(self):
        status, page = self.admin.call('/')
        self.assertEqual(status, 200)
        self.assertIn('window.FITZGERALD_SHARED=true', page)
        self.assertIn('rel="apple-touch-icon"', page)
        self.assertIn('class="jade-hero"', page)
        status, manifest = self.admin.call('/manifest.webmanifest')
        self.assertEqual(status, 200)
        manifest = json.loads(manifest)
        for key in ('start_url', 'scope', 'id'):
            self.assertEqual(manifest[key], './')
        self.assertEqual(manifest['display'], 'standalone')
        for name, size in [('apple-touch-icon', 180), ('icon-192', 192), ('icon-512', 512)]:
            with urllib.request.urlopen(self.url + '/PWA/' + name + '.png') as icon:
                self.assertEqual(icon.headers.get_content_type(), 'image/png')
                header = icon.read(24)
                self.assertEqual(header[16:24], size.to_bytes(4, 'big') * 2)
        status, offline = self.admin.call('/PWA/offline.html')
        self.assertEqual(status, 200)
        self.assertIn('name="finance-offline"', offline)
        self.assertNotIn('householdAdmin', offline)
        self.assertEqual(self.admin.call('/PWA/README.md')[0], 404)

    def test_two_accounts_share_data_and_stale_writes_are_rejected(self):
        member = self.member()
        data = dict(DATA, transactions=[{'id': 'receipt', 'date': '2026-11-07', 'amount': 12.50}])
        status, saved = self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': data})
        self.assertEqual(status, 200)
        self.assertEqual(member.call('/api/state')[1]['data']['transactions'][0]['amount'], 12.50)
        status, conflict = member.call('/api/state', 'PUT', {'revision': 1, 'data': DATA})
        self.assertEqual(status, 409)
        self.assertEqual(conflict['revision'], saved['revision'])
        self.assertEqual(self.admin.call('/api/state')[1]['data']['transactions'], data['transactions'])
        with closing(sqlite3.connect(self.path)) as con:
            self.assertEqual(json.loads(con.execute('SELECT data FROM household').fetchone()[0])['transactions'], data['transactions'])
        self.assertTrue(list((self.path.parent / 'backups').glob('*.sqlite3')))
    def test_auth_csrf_roles_password_and_logout(self):
        anonymous = Client(self.url)
        self.assertEqual(anonymous.call('/api/state')[0], 401)
        self.assertEqual(anonymous.call('/api/setup', 'POST', {'username': 'attacker', 'password': PASSWORD, 'data': DATA})[0], 409)
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': DATA}, csrf=False)[0], 403)
        member = self.member()
        self.assertEqual(member.call('/api/users')[0], 403)
        self.assertEqual(member.call('/api/users', 'POST', {'username': 'stranger', 'password': PASSWORD})[0], 403)
        self.assertEqual(member.call('/api/password', 'POST', {'current': PASSWORD, 'password': 'a-new-password-123'})[0], 200)
        self.assertEqual(anonymous.call('/api/login', 'POST', {'username': 'spouse', 'password': PASSWORD})[0], 401)
        self.assertEqual(anonymous.call('/api/login', 'POST', {'username': 'spouse', 'password': 'a-new-password-123'})[0], 200)
        self.assertEqual(member.call('/api/logout', 'POST', {})[0], 200)
        self.assertEqual(member.call('/api/state')[0], 401)
    def test_only_app_files_are_served_and_hosted_mode_is_explicit(self):
        anonymous = Client(self.url)
        for path in ('/Database/finance.sqlite3', '/Server/main.py', '/.git/config', '/../Database/finance.sqlite3'):
            self.assertEqual(anonymous.call(path)[0], 404)
        status, html = anonymous.call('/')
        self.assertEqual(status, 200)
        self.assertIn('window.FITZGERALD_SHARED=true', html)
        self.assertNotIn('password_hash', html)
        for client in ('account-client.js','connection-client.js','device-client.js','shared-client.js'):
            self.assertNotIn('<script src="./'+client+'">', html)
        self.assertIn('class FinanceServer', html)
        self.assertIn('root.FinanceConnection=', html)
        self.assertIn('root.FinanceAccounts=', html)
        self.assertEqual(anonymous.call('/shared-client.js')[0], 200)
        headers = {'Content-Type': 'application/json', 'X-Finance-Request': '1', 'Origin': 'https://another-site.example'}
        request = urllib.request.Request(self.url + '/api/login', data=b'{}', headers=headers)
        with self.assertRaises(urllib.error.HTTPError) as error:
            urllib.request.urlopen(request)
        self.assertEqual(error.exception.code, 403)
    def test_unsafe_data_and_untrusted_host_are_rejected(self):
        for row in ({'id': '\" onclick=bad', 'date': '2026-11-07', 'amount': 10}, {'id': 'bad', 'date': 'not-a-date', 'amount': 10}, {'id': 'bad', 'date': '2026-11-07', 'amount': -1}):
            self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': dict(DATA, transactions=[row])})[0], 400)
        request = urllib.request.Request(self.url + '/api/status', headers={'Host': 'untrusted.example'})
        with self.assertRaises(urllib.error.HTTPError) as error:
            urllib.request.urlopen(request)
        self.assertEqual(error.exception.code, 403)
    def test_hosted_app_integration(self):
        result = subprocess.run(['node', 'tests/hosted-app.test.cjs', self.url], cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True, timeout=25)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        print(result.stdout)
    def test_bill_start_date_is_persisted_and_validated(self):
        bill={'id':'future-bill','name':'Internet','frequency':'monthly','day':8,'month':2,'startDate':'2027-02-08','monthlyAmounts':{'2027-02':80}}
        self.assertEqual(self.admin.call('/api/state','PUT',{'revision':1,'data':dict(DATA,bills=[bill])})[0],200)
        self.assertEqual(self.admin.call('/api/state')[1]['data']['bills'][0]['startDate'],'2027-02-08')
        self.assertEqual(self.admin.call('/api/state','PUT',{'revision':2,'data':dict(DATA,bills=[dict(bill,startDate='bad')])})[0],400)
    def test_one_time_budgets_validate_and_sync(self):
        line={'id':'one-time','name':'Repair','cadence':'monthly','amount':250,'recurrence':'one-time','budgetDate':'2026-11-08','history':[{'from':'2026-11-01','cadence':'monthly','amount':250,'recurrence':'one-time','budgetDate':'2026-11-08'}]}
        data=dict(DATA,budgets=[line])
        self.assertEqual(self.admin.call('/api/state','PUT',{'revision':1,'data':data})[0],200)
        second=Client(self.url)
        self.assertEqual(second.call('/api/login','POST',{'username':'householdAdmin','password':PASSWORD})[0],200)
        self.assertEqual(second.call('/api/state')[1]['data']['budgets'][0]['recurrence'],'one-time')
        for changed in (dict(line,recurrence='daily'),dict(line,budgetDate='2026-02-31'),dict(line,history=[dict(line['history'][0],budgetDate='bad')])):
            self.assertEqual(self.admin.call('/api/state','PUT',{'revision':2,'data':dict(DATA,budgets=[changed])})[0],400)
        self.assertEqual(second.call('/api/state')[1]['data']['budgets'][0],line)
    def test_funds_transfer_confirmation_sync_and_validation(self):
        from datetime import date
        today = date.today().isoformat()
        purchase = {'id': 'repair', 'date': today, 'amount': 500, 'budgetId': None,
                    'fundsTransfer': {'date': today, 'purchaseDate': today, 'amount': 500, 'budgetId': None, 'source': 'covered'}}
        data = dict(DATA, transactions=[purchase])
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': data})[0], 200)
        member = self.member()
        self.assertEqual(member.call('/api/state')[1]['data']['transactions'][0], purchase)
        for transfer in ('invalid', dict(purchase['fundsTransfer'], source='unknown'),
                         dict(purchase['fundsTransfer'], source='budget'), dict(purchase['fundsTransfer'], date='bad'),
                         dict(purchase['fundsTransfer'], amount=499),
                         dict(purchase['fundsTransfer'], budgetId='different'),
                         dict(purchase['fundsTransfer'], purchaseDate='2000-01-01')):
            invalid = dict(DATA, transactions=[dict(purchase, fundsTransfer=transfer)])
            self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 2, 'data': invalid})[0], 400)
        self.assertEqual(member.call('/api/state')[1]['data']['transactions'][0], purchase)
        slush_purchase = dict(purchase, fundsTransfer=dict(purchase['fundsTransfer'], source='slush'))
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 2, 'data': dict(DATA, transactions=[slush_purchase])})[0], 200)
        self.assertEqual(member.call('/api/state')[1]['data']['transactions'][0]['fundsTransfer']['source'], 'slush')
        budget_purchase = dict(purchase, budgetId='annual', fundsTransfer=dict(purchase['fundsTransfer'], budgetId='annual', source='budget'))
        annual = {'id': 'annual', 'cadence': 'annual', 'amount': 1000}
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 3, 'data': dict(DATA, budgets=[annual], transactions=[budget_purchase])})[0], 200)
        invalid_budget = dict(budget_purchase, fundsTransfer=dict(budget_purchase['fundsTransfer'], source='covered'))
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 4, 'data': dict(DATA, budgets=[annual], transactions=[invalid_budget])})[0], 400)

    def test_weekly_budget_creation_is_removed_and_history_remains_readable(self):
        weekly = {'id': 'legacy', 'cadence': 'weekly', 'amount': 100}
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': dict(DATA, budgets=[weekly])})[0], 400)
        monthly = dict(weekly, cadence='monthly', amount=500, history=[
            {'from': '2026-01-01', 'cadence': 'weekly', 'amount': 100},
            {'from': '2026-11-01', 'cadence': 'monthly', 'amount': 500}])
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': dict(DATA, budgets=[monthly])})[0], 200)
        self.assertEqual(self.admin.call('/api/state')[1]['data']['budgets'][0]['history'], monthly['history'])

    def test_data_validation_and_password_hashing(self):
        self.assertEqual(self.admin.call('/api/state', 'PUT', {'revision': 1, 'data': {'budgets': 'wrong'}})[0], 400)
        self.assertEqual(self.admin.call('/api/users', 'POST', {'username': 'spouse', 'password': 'short'})[0], 400)
        with closing(sqlite3.connect(self.path)) as con:
            account = con.execute('SELECT salt,password_hash FROM accounts').fetchone()
            self.assertNotEqual(account[1], PASSWORD)
            self.assertEqual(len(account[0]), 32)
            self.assertNotIn(PASSWORD, self.path.read_bytes().decode('utf-8', errors='ignore'))

if __name__ == '__main__':
    unittest.main()
