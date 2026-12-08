// review 2026-12-07 (POST-HOC): the seven findings of the review of the Shariah data loaders. Each rule here was
// changed after results existed; none changes a saved verdict except the three history rows named under finding 7.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { foreignInputs } from '../scripts/sec/foreign-shariah.js';
import { newErrors, revenueFree, inputsAt } from '../scripts/shariah/sec-lib.js';
import { fundVerdict, screenStock } from '../engine/shariah.js';
import { fundSummary } from '../engine/funds.js';

// ---- a foreign filer with a 20-F (US GAAP, year to 2026-06-30) and one 6-K of 2026-11-20 ----
const base = 'https://www.sec.gov/Archives/edgar/data/1/', K6 = `${base}000000000126000009/`, F20 = `${base}000000000126000002/`;
const f = (val, end, start) => ({ ...(start ? { start } : {}), end, val, form: '20-F', fy: 2026, fp: 'FY', filed: '2026-10-08', accn: '0000000001-26-000002' });
const Y = ['2026-06-30', '2025-07-01'], P = ['2025-06-30', '2024-07-01'];
const u = (...xs) => ({ units: { USD: xs } });
const sub = (with6K = true) => ({ sic: '3670', fiscalYearEnd: '0630', name: 'Test Ltd', filings: { recent: {
  form: [...(with6K ? ['6-K'] : []), '20-F'], filingDate: [...(with6K ? ['2026-11-20'] : []), '2026-10-08'], reportDate: [...(with6K ? [''] : []), '2026-06-30'],
  accessionNumber: [...(with6K ? ['0000000001-26-000009'] : []), '0000000001-26-000002'], size: [...(with6K ? [900000] : []), 900000], primaryDocument: [...(with6K ? ['c.htm'] : []), 'b.htm'] } } });
// (C1, POST-HOC 2026-12-08: the annual report's own document is in the fixture too; one that does not load is an error now)
const cover = { [`${F20}R1.htm`]: '<p>Title of 12(b) Security Class A ordinary shares Trading Symbol X</p>', [`${F20}b.htm`]: '<p>Annual report</p>' };
const getOf = (files) => (url, json = true) => { const x = { ...cover, ...files }[url]; return x == null ? null : json ? JSON.parse(x) : x; };
const usd = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };
const dei = { EntityCommonStockSharesOutstanding: { units: { shares: [f(10e6, '2026-06-30')] } } };
const gaap = { entityName: 'Test Ltd', facts: { dei, 'us-gaap': {
  Revenues: u(f(50e6, ...P), f(60e6, ...Y)), InvestmentIncomeInterest: u(f(1.2e6, ...Y)), NetIncomeLoss: u(f(4e6, ...Y)),
  CashAndCashEquivalentsAtCarryingValue: u(f(8e6, P[0]), f(9e6, Y[0])), LongTermDebt: u(f(7e6, Y[0])), Liabilities: u(f(20e6, Y[0])), StockholdersEquity: u(f(30e6, Y[0])) } } };
// IFRS, no revenue line among its facts, interest received 1.2 million
const ifrsNoRevenue = { entityName: 'Test Ltd', facts: { dei, 'ifrs-full': {
  InterestReceivedClassifiedAsOperatingActivities: u(f(1.2e6, ...Y)), ProfitLoss: u(f(-4e6, ...Y)),
  CashAndCashEquivalents: u(f(8e6, P[0]), f(9e6, Y[0])), Borrowings: u(f(7e6, Y[0])), Liabilities: u(f(20e6, Y[0])), Equity: u(f(30e6, Y[0])) } } };
const run = (cf, files, more = {}) => foreignInputs('0000000001', more.s ?? sub(), cf, { get: getOf(files), fx: usd, avgYield: () => 4, today: '2026-12-07', ...more });

test('finding 1: a 6-K folder listed in the submissions that does not load is a failed fetch: no period, never the annual report in its place', () => {
  // the folder's index does not load (the getter gives null after its six tries)
  const a = run(gaap, {});
  assert.equal(a.period, undefined);
  assert.match(a.foreignError, /6-K folder did not load.*0000000001-26-000009/);
  // the index loads, the exhibit it lists does not
  const b = run(gaap, { [`${K6}index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 90000 }] } }) });
  assert.equal(b.period, undefined);
  assert.match(b.foreignError, /6-K exhibit did not load.*ex99\.htm/);
  // the weekly run counts it: it had a quarter last week and has none now
  assert.equal(newErrors({ X: { fx: { path: '6-K' }, period: { end: '2026-09-30' }, sic: '3670' } }, { X: a }).length, 1);
  // a folder that loads and holds no statements is "no documents", as before: the annual report is the period
  const c = run(gaap, { [`${K6}index.json`]: JSON.stringify({ directory: { item: [{ name: 'c.htm', size: 900 }] } }), [`${K6}c.htm`]: '<p>Notice of meeting</p>' });
  assert.equal(c.period?.end, '2026-06-30');
  assert.equal(c.period.annual, true);
});

// the 20-F's own XBRL instance, as SEC serves it
const ctx = (id, s, e, dim = false) => `<context id="${id}"><entity><identifier scheme="x">1</identifier>${dim ? '<segment><xbrldi:explicitMember dimension="ifrs-full:SegmentsAxis">abc:SubMember</xbrldi:explicitMember></segment>' : ''}</entity><period><startDate>${s}</startDate><endDate>${e}</endDate></period></context>`;
const inst = (facts) => `<xbrl>${ctx('y', '2025-07-01', '2026-06-30')}${ctx('d', '2025-07-01', '2026-06-30', true)}${ctx('p', '2024-07-01', '2025-06-30')}<ifrs-full:ProfitLoss contextRef="y" unitRef="usd" decimals="0">-4000000</ifrs-full:ProfitLoss>${facts}</xbrl>`;
const annualFiles = (facts) => ({ [`${F20}index.json`]: JSON.stringify({ directory: { item: [{ name: 'abc-20260630_htm.xml' }] } }), [`${F20}abc-20260630_htm.xml`]: inst(facts) });
const scan = (files) => ({ s: sub(false), annualRevenueFree: (cik, s, D) => revenueFree(cik, s, getOf(files), D, /^(20|40)-F$/) === D });

test('finding 2: the annual path reads "no revenue" only when the annual report\'s own XBRL, scanned as on the US path, holds no revenue-like fact', () => {
  // no revenue-like fact in any namespace or context: revenue 0, and the exact interest fails R3 (as before)
  const none = annualFiles('<ifrs-full:InterestReceivedClassifiedAsOperatingActivities contextRef="y" unitRef="usd">1200000</ifrs-full:InterestReceivedClassifiedAsOperatingActivities><abc:TimeCharterRevenues contextRef="p" unitRef="usd">9</abc:TimeCharterRevenues>');
  const r = run(ifrsNoRevenue, none, scan(none));
  assert.equal(r.period?.end, '2026-06-30');
  assert.equal(r.revenue, 0);
  assert.deepEqual(screenStock(r, 100e6, { fail: [], review: [], companies: {} }).failed, ['R3']);
  // revenue under the company's own tag, or a revenue-like fact in a dimensioned context only: no annual verdict
  for (const line of ['<abc:TimeCharterRevenues contextRef="y" unitRef="usd">50000000</abc:TimeCharterRevenues>', '<ifrs-full:RevenueAndOperatingIncome contextRef="d" unitRef="usd">-547477</ifrs-full:RevenueAndOperatingIncome>']) {
    const files = annualFiles(line), x = run(ifrsNoRevenue, files, scan(files));
    assert.equal(x.period, undefined, line);
    assert.match(x.foreignError, /annual report.*does not confirm a year without revenue/, line);
  }
  // the instance does not load, or nobody scans it: no verdict on revenue 0 either
  assert.match(run(ifrsNoRevenue, {}, scan({})).foreignError, /does not confirm a year without revenue/);
  assert.match(run(ifrsNoRevenue, {}, { s: sub(false) }).foreignError, /does not confirm a year without revenue/);
  // a year with a revenue line the list reads needs no scan
  assert.equal(run(gaap, {}, { s: sub(false) }).revenue, 60e6);
});

test('finding 2: revenueFree reads the form it is asked for (a 20-F under IFRS: its net result is ifrs-full:ProfitLoss)', () => {
  const s = sub(false), files = annualFiles('');
  assert.equal(revenueFree('0000000001', s, getOf(files), '2026-06-30', /^(20|40)-F$/), '2026-06-30');
  assert.equal(revenueFree('0000000001', s, getOf(files), '2026-06-30'), null); // by default a 10-Q or 10-K only, as before
});

test('finding 3: inputsAt never makes a US-path quarter of a 6-K\'s revenue read (as inputsFor)', () => {
  const read = (form) => ({ '0000000777': { t: 'X', end: '2026-09-30', form, revenue: { v: 1e12, ccy: 'KRW', start: '2026-07-01', end: '2026-09-30', form, filed: '2026-11-10', where: 'hand read' } } });
  const cf = { facts: { dei: {} } }, s = { sic: '3674', filings: { recent: { form: [], filingDate: [] } } };
  assert.equal(inputsAt('0000000777', cf, s, '2026-11-25', () => 5, read('6-K')).period ?? null, null);
  assert.equal(inputsAt('0000000777', cf, s, '2026-11-25', () => 5, read('10-Q')).period?.end, '2026-09-30'); // a 10-Q's read still does
});

// ---- fund-history.js, offline: the script in a copy of the repository, curl replaced by SEC's company list and FRED ----
function historyDir() {
  const root = new URL('..', import.meta.url).pathname, d = mkdtempSync(join(tmpdir(), 'fh-'));
  for (const p of ['engine', 'scripts/shariah', 'scripts/sec']) cpSync(join(root, p), join(d, p), { recursive: true });
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  const put = (name, x) => writeFileSync(join(d, name), typeof x === 'string' ? x : JSON.stringify(x));
  put('data/shariah/funds-list.json', { funds: [{ sym: 'KSA' }, { sym: 'SMH' }] });
  put('data/shariah/funds.json', { funds: [] });
  put('data/shariah/sic-activity.json', { fail: [], review: [], companies: {} });
  put('data/shariah/alrajhi-saudi.json', { period: 'Q3 2026', rows: [{ code: '0000', ok: false, isin: 'SA0000000001' }] });
  put('tickers.json', Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [i, { cik_str: 9000000 + i, ticker: `ZZ${i}`, title: `Pad ${i}` }])));
  const days = []; for (let t = Date.parse('2025-06-01'); t <= Date.parse('2026-12-07'); t += 864e5) days.push(`${new Date(t).toISOString().slice(0, 10)},4.0`);
  put('fred.csv', ['observation_date,Y', ...days].join('\n'));
  mkdirSync(join(d, 'bin'));
  put('bin/curl', `#!/bin/sh\nfor a; do u="$a"; done\ncase "$u" in *company_tickers.json) cat "${d}/tickers.json";; *fred*) cat "${d}/fred.csv";; *) printf 'no'; printf '\\n404'; exit 0;; esac\nprintf '\\n200'\n`);
  chmodSync(join(d, 'bin/curl'), 0o755);
  const report = (fund, as_of, filed) => JSON.stringify({ fund, accession: `a-${fund}-${as_of}`, filed, as_of, net_assets: 1000,
    holdings: [{ name: 'Saudi Test Co', asset: 'EC', country: 'SA', isin: 'SA0000000001', pct: 100, usd: 1000, balance: 10, units: 'NS' }] });
  const runIt = (lines) => { put('in.jsonl', lines.join('\n') + '\n');
    return spawnSync('node', ['scripts/shariah/fund-history.js', 'in.jsonl'], { cwd: d, env: { ...process.env, PATH: `${join(d, 'bin')}:${process.env.PATH}`, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '1' }, encoding: 'utf8' }); };
  return { d, put, report, runIt };
}

test('finding 4: the fund history applies the Saudi list to reports dated from the first day of the list\'s quarter', () => {
  const { d, report, runIt } = historyDir();
  // 2026-08-31 is inside Q3 2026; 2026-06-30 is the day before it
  const r = runIt([report('KSA', '2026-11-30', '2027-01-25'), report('KSA', '2026-08-31', '2026-10-23'), report('KSA', '2026-06-30', '2026-08-25'), report('SMH', '2026-09-30', '2026-11-25')]);
  assert.equal(r.status, 0, r.stderr.slice(-600));
  const rows = JSON.parse(readFileSync(join(d, 'data/shariah/fund-history.json'), 'utf8')).funds.KSA;
  assert.deepEqual(rows.map((x) => [x.as_of, x.state ?? null]), [['2026-11-30', null], ['2026-08-31', 'غير جائز'], ['2026-06-30', 'ما ينحكم']]);
});

test('finding 6: the fund history stops, writing nothing, when a fund it holds rows for has no report line in the input', () => {
  const { d, put, report, runIt } = historyDir();
  const before = JSON.stringify({ built: 'x', funds: { KSA: [{ as_of: '2026-08-31' }], SMH: [{ as_of: '2026-06-30' }], OLDFUND: [{ as_of: '2026-06-30' }] } });
  put('data/shariah/fund-history.json', before);
  // SMH's line is an error (one document failed in nport.py); OLDFUND is no longer on the list of funds: not a loss
  const r = runIt([report('KSA', '2026-11-30', '2027-01-25'), JSON.stringify({ fund: 'SMH', err: 'fetch failed: HTTP Error 503' })]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /SMH/);
  assert.doesNotMatch(r.stderr, /OLDFUND|KSA/);
  assert.equal(readFileSync(join(d, 'data/shariah/fund-history.json'), 'utf8'), before);
  // every fund of the file present: written
  assert.equal(runIt([report('KSA', '2026-11-30', '2027-01-25'), report('SMH', '2026-09-30', '2026-11-25')]).status, 0);
  assert.notEqual(readFileSync(join(d, 'data/shariah/fund-history.json'), 'utf8'), before);
});

test('finding 5: nport.py takes an amendment filed on the same day as the report it amends, and the newest of several', () => {
  const py = `
import importlib.util, io, json, sys, contextlib, builtins
spec = importlib.util.spec_from_file_location('nport', sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
def doc(pct): return f'<edgarSubmission xmlns="http://www.sec.gov/edgar/nport"><formData><genInfo><repPdDate>2026-09-30</repPdDate></genInfo><fundInfo><netAssets>1000</netAssets></fundInfo><invstOrSecs><invstOrSec><name>X CORP</name><valUSD>{pct*10}</valUSD><pctVal>{pct}</pctVal><assetCat>EC</assetCat></invstOrSec></invstOrSecs></formData></edgarSubmission>'.encode()
def entry(form, acc, filed): return f'<entry><content><accession-number>{acc}</accession-number><filing-date>{filed}</filing-date><filing-type>{form}</filing-type></content></entry>'
m.EXTRA['TESTFUND'] = [1, 'S000000001']
real_open = builtins.open
builtins.open = lambda *a, **k: io.StringIO(json.dumps({'fields': ['cik', 'seriesId', 'classId', 'symbol'], 'data': []})) if a[0] == 'mf.json' else real_open(*a, **k)
for feed in sys.argv[2:]:
    atom = '<feed>' + ''.join(entry(*e.split(',')) for e in feed.split(';')) + '</feed>'
    m.get = lambda u: atom.encode() if 'browse-edgar' in u else doc(50) if '000000000126000003' in u else doc(70) if '000000000126000002' in u else doc(99)
    sys.argv = ['nport.py', 'mf.json', 'TESTFUND']
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf): m.main()
    r = json.loads(buf.getvalue()); print(r['accession'], r['filed'], r['holdings'][0]['pct'])
`;
  const P1 = 'NPORT-P,0000000001-26-000001,2026-11-25', A2 = (d) => `NPORT-P/A,0000000001-26-000002,${d}`, A3 = (d) => `NPORT-P/A,0000000001-26-000003,${d}`;
  const out = execFileSync('python3', ['-I', '-B', '-c', py, new URL('../scripts/shariah/nport.py', import.meta.url).pathname,
    `${A2('2026-11-25')};${P1}`, `${A2('2026-11-26')};${P1}`, `${A3('2026-11-25')};${A2('2026-11-25')};${P1}`, P1], { env: { ...process.env, SEC_USER_AGENT: 'test' }, encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(out, [
    '0000000001-26-000002 2026-11-25 70.0',   // the amendment of the same day (it had been ignored: the original's 99%)
    '0000000001-26-000002 2026-11-25 70.0',   // a later amendment, with the date the period was first reported, as before
    '0000000001-26-000003 2026-11-25 50.0',   // two amendments on that day: the feed is newest first, the first one met
    '0000000001-26-000001 2026-11-25 99.0']); // no amendment: the report itself
});

test('finding 7: a non-compliant weight of 5% or more is «غير جائز» even when the listed total is over 100.5%, when every weight is itself valid', () => {
  const ok = { state: 'مختلط جائز', illicit: 0, marketValue: 1 }, bad = { state: 'غير جائز', illicit: null, marketValue: 1 }, unk = { state: 'ما ينحكم', illicit: null, marketValue: 1 };
  // (a fund of bills, shares and a swap worth less than nothing: the listed total is 102.6%)
  assert.equal(fundVerdict([{ ...bad, weight: 0.663 }, { ...ok, weight: 0.416 }, { ...unk, weight: 0.054 }], 1.026).state, 'غير جائز');
  assert.equal(fundVerdict([{ ...ok, weight: 0.98 }, { ...bad, weight: 0.05 }], 1.03).state, 'غير جائز');
  // under 5%, a total over 100.5% is still not judged, pass or not
  assert.equal(fundVerdict([{ ...ok, weight: 0.99 }, { ...bad, weight: 0.04 }], 1.03).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...ok, weight: 0.6 }, { ...ok, weight: 0.43 }], 1.03).state, 'ما ينحكم');
  // a weight that is itself invalid (not a fraction, negative, over 1) leaves the fund unjudged whatever the rest
  assert.equal(fundVerdict([{ ...bad, weight: 0.66 }, { ...ok, weight: NaN }]).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...bad, weight: 0.66 }, { ...ok, weight: -0.05 }]).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...bad, weight: 66 }, { ...ok, weight: 34 }]).state, 'ما ينحكم');
  // through fundSummary (the fund loader and the history): bills 66.3%, shares 41.6%, a swap at -5.4%
  const s = fundSummary([{ w: 0.663, kind: 'debt', purification: 0.01 }, { w: 0.416, kind: 'equity', state: 'مختلط جائز', purification: 0 }, { w: -0.054, kind: 'derivative' }]);
  assert.equal(s.state, 'غير جائز');
  assert.ok(Math.abs(s.badWeight - 0.663) < 1e-12);
});
