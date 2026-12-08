// The weekly Shariah refresh scripts (scripts/shariah): what they keep and what stops them (external audit 2026-11-22)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync as fsCp, chmodSync as fsChmod, readdirSync as fsReaddir } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newErrors, uaFor, lostFunds, canFlip } from '../scripts/shariah/sec-lib.js';

test('fix review: a throttled fetch (403/429) is waited out and retried; only a 404 means no data (a refused fetch read as "no SIC" stopped the reload)', async () => {
  const { createServer } = await import('node:http');
  let hits = 0;
  const srv = createServer((req, res) => { hits++; if (req.url === '/gone') { res.statusCode = 404; return res.end('no'); }
    if (hits <= 2) { res.statusCode = 429; return res.end('slow down'); } res.end(JSON.stringify({ ok: 1 })); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const { execFileSync } = await import('node:child_process');
  // the getter runs synchronously (curl), so it runs in a child process while this one serves
  const run = (path) => new Promise((ok) => {
    const code = `import { getter } from ${JSON.stringify(new URL('../scripts/shariah/sec-lib.js', import.meta.url).href)}; console.log(JSON.stringify(getter()(${JSON.stringify(base + path)})))`;
    import('node:child_process').then(({ execFile }) => execFile('node', ['--input-type=module', '-e', code], { env: { ...process.env, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '20', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } }, (e, out) => ok(out.trim())));
  });
  try {
    assert.equal(await run('/data'), JSON.stringify({ ok: 1 }));   // two 429s, then the data
    assert.equal(await run('/gone'), 'null');
  } finally { srv.close(); void execFileSync; }
});
test('fix review: the SEC contact header goes to SEC hosts only, never to FRED or any other site', () => {
  assert.equal(uaFor('https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json', 'Name contact'), 'Name contact');
  assert.equal(uaFor('https://www.sec.gov/files/company_tickers.json', 'Name contact'), 'Name contact');
  assert.equal(uaFor('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DTB3', 'Name contact'), null);   // curl's own name
  assert.equal(uaFor('https://www.sec.gov.example.com/x', 'Name contact'), null);
});

const MERGE = new URL('../scripts/shariah/merge-quarter-prices.js', import.meta.url).pathname;
test('audit: merging new quarter averages keeps the ones already saved (a week without their part file lost 18 exact averages)', () => {
  const d = mkdtempSync(join(tmpdir(), 'qp-'));
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), JSON.stringify({ fund: 'X', holdings: [] }) + '\n');
  writeFileSync(join(d, 'data/shariah/funds.json'), JSON.stringify({ funds: [] }));
  const old = { start: '2026-04-01', end: '2026-06-30', avg: 10, n: 62, first: '2026-04-01', last: '2026-06-30', source: 'bars' };
  writeFileSync(join(d, 'data/shariah/quarter-prices.json'), JSON.stringify({ built: '2026-10-03T22:30:00.000Z', prices: { AAA: old, BBB: old }, rejected: [] }));
  const q = (t, o) => JSON.stringify({ t, start: '2026-07-01', end: '2026-09-30', avg: 12, n: 63, first: '2026-07-01', last: '2026-09-30', min: 11, max: 13, source: 'TradingView', asOf: '2026-11-28', ...o });
  writeFileSync(join(d, 'part.jsonl'), [q('BBB'), q('CCC'), q('AAA', { n: 10 })].join('\n'));
  execFileSync('node', [MERGE, 'part.jsonl'], { cwd: d });
  const out = JSON.parse(readFileSync(join(d, 'data/shariah/quarter-prices.json'), 'utf8'));
  assert.equal(out.prices.AAA.end, '2026-06-30');            // this week's AAA was refused: the saved one stays (fund-load checks its period)
  assert.equal(out.prices.BBB.end, '2026-09-30');            // replaced by the newer quarter
  assert.equal(out.prices.CCC.avg, 12);                      // added
  assert.deepEqual(out.rejected.map((r) => r.t), ['AAA']);   // and this week's refusal is still reported
  // each average keeps the date its prices were adjusted to (a split after it divides it in fund-load): a kept one its
  // own, else its old file's date, not the date of a later merge
  assert.equal(out.prices.AAA.asOf, '2026-10-03');
  assert.equal(out.prices.BBB.asOf, '2026-11-28');
});
test('audit: companies SEC newly gives no numbers for are counted (a refused fetch looked like "no XBRL facts" and passed every gate)', () => {
  const prev = { A: { period: {} }, B: { error: 'no CIK' }, C: { period: {} }, E: { period: {}, sic: '6022' } };
  assert.deepEqual(newErrors(prev, { A: { error: 'no XBRL facts' }, B: { error: 'no CIK' }, C: { period: {} }, D: { error: 'no CIK' }, E: { period: {}, sic: null } }),
    ['A (no XBRL facts)', 'E (no SIC)']);   // a refused submissions fetch loses the industry code: a bank would no longer fail R1
});
test('fix review: an average from the saved bars is not checked against a report price on another share basis (APH, CRWD, MNST, MRNA were thrown out)', () => {
  const d = mkdtempSync(join(tmpdir(), 'qp-'));
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  // one fund holds AAA at a pre-split report price of 200; its quarter average in today's split-adjusted bars is 90
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), JSON.stringify({ fund: 'X', holdings: [{ name: 'AAA Corp', units: 'NS', balance: 10, usd: 2000, cur: 'USD' },
    { name: 'BBB Corp', units: 'NS', balance: 10, usd: 2000, cur: 'USD' }] }) + '\n');   // POST-HOC 2026-12-08: currency added (A4b)
  writeFileSync(join(d, 'data/shariah/funds.json'), JSON.stringify({ funds: [{ sym: 'X', rows: [{ n: 'AAA Corp', t: 'AAA' }, { n: 'BBB Corp', t: 'BBB' }] }] }));
  const q = (t, source) => JSON.stringify({ t, start: '2026-07-01', end: '2026-09-30', avg: 90, n: 63, first: '2026-07-01', last: '2026-09-30', min: 80, max: 100, source });
  writeFileSync(join(d, 'part.jsonl'), [q('AAA', 'TradingView 1D saved in data/us/bars (last bar 2026-10-06)'), q('BBB', 'TradingView')].join('\n'));
  execFileSync('node', [MERGE, 'part.jsonl'], { cwd: d });
  const out = JSON.parse(readFileSync(join(d, 'data/shariah/quarter-prices.json'), 'utf8'));
  assert.equal(out.prices.AAA.avg, 90);                          // fund-load puts it on the share basis (quarterOn)
  assert.equal(out.prices.BBB, undefined);                       // a fetched average still gets the 40% check
  assert.deepEqual(out.rejected.map((r) => r.t), ['BBB']);
});
// POST-HOC 2026-12-08 (A4b): five sound averages were refused: FICO and LQDA fell hard in the quarter (the report price is
// the quarter's last close, the window's own min), JD, HLN and GDS were held by one fund as the home-market ordinary share
// (currency blank) while the average is of the US ADS (2, 2 and 8 ordinary shares each)
test('A4b: a report price inside the window\'s own closes, or a foreign ordinary share, does not refuse the average', () => {
  const d = mkdtempSync(join(tmpdir(), 'qp-'));
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), [
    { fund: 'X', holdings: [{ name: 'Fell Corp', units: 'NS', balance: 10, usd: 600, cur: 'USD' },
      { name: 'Ord Ltd', units: 'NS', balance: 10, usd: 40, cur: '' },
      { name: 'Split Corp', units: 'NS', balance: 10, usd: 2000, cur: 'USD' }] },
    { fund: 'Y', holdings: [{ name: 'Ord Ltd', units: 'NS', balance: 10, usd: 310, cur: 'USD' }] }].map((r) => JSON.stringify(r)).join('\n') + '\n');
  writeFileSync(join(d, 'data/shariah/funds.json'), JSON.stringify({ funds: [{ sym: 'X', rows: [{ n: 'Fell Corp', t: 'FELL' }, { n: 'Ord Ltd', t: 'ORD' }, { n: 'Split Corp', t: 'SPLT' }] },
    { sym: 'Y', rows: [{ n: 'Ord Ltd', t: 'ORD' }] }] }));
  const q = (t, avg, min, max) => JSON.stringify({ t, start: '2026-07-01', end: '2026-09-30', avg, n: 64, first: '2026-07-01', last: '2026-09-30', min, max, source: 'TradingView' });
  // FELL: report 60 = the window's min, avg 109 (+82%); ORD: fund X holds the ordinary (4), fund Y the ADS (31), avg 32;
  // SPLT: report 200, the split-adjusted window 80..100 (a split after the quarter): still refused
  writeFileSync(join(d, 'part.jsonl'), [q('FELL', 109, 59.25, 137), q('ORD', 32, 29.6, 35.4), q('SPLT', 90, 80, 100)].join('\n'));
  execFileSync('node', [MERGE, 'part.jsonl'], { cwd: d });
  const out = JSON.parse(readFileSync(join(d, 'data/shariah/quarter-prices.json'), 'utf8'));
  assert.deepEqual(Object.keys(out.prices).sort(), ['FELL', 'ORD']);
  assert.deepEqual(out.rejected.map((r) => r.t), ['SPLT']);
});
test('fix review: the page keeps every input field the engine reads (dropping debtHigh or illicitHigh from the page data changed verdicts unnoticed)', async () => {
  const { KEEP: keep } = await import('../scripts/shariah/sec-lib.js');   // (since 2026-11-30 shared with the database's inputs)
  const { screenStock, purificationIllicit } = await import('../engine/shariah.js');
  const sic = JSON.parse(readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url), 'utf8'));
  const stocks = JSON.parse(readFileSync(new URL('../data/shariah/sec-inputs.json', import.meta.url), 'utf8')).stocks;
  let n = 0;
  for (const r of Object.values(stocks)) {
    if (!r.period) continue;
    const kept = Object.fromEntries(keep.filter((k) => r[k] != null).map((k) => [k, r[k]]));
    for (const mv of [1e9, 1e10, 1e11]) assert.deepEqual(screenStock(kept, mv, sic), screenStock(r, mv, sic), r.name);
    assert.equal(purificationIllicit(kept), purificationIllicit(r)); n++;
  }
  assert.ok(n > 300);
});
test('verification: an average that covers only part of the quarter is rejected (EFX: 47 of 64 days, to 09-04)', () => {
  const d = mkdtempSync(join(tmpdir(), 'qp-'));
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), JSON.stringify({ fund: 'X', holdings: [] }) + '\n');
  writeFileSync(join(d, 'data/shariah/funds.json'), JSON.stringify({ funds: [] }));
  const q = (t, o) => JSON.stringify({ t, start: '2026-07-01', end: '2026-09-30', avg: 164, n: 63, first: '2026-07-01', last: '2026-09-30', min: 150, max: 180, source: 'TradingView', ...o });
  writeFileSync(join(d, 'part.jsonl'), [q('EFX', { n: 47, last: '2026-09-04' }), q('OK1'), q('LATE', { first: '2026-07-20' })].join('\n'));
  execFileSync('node', [MERGE, 'part.jsonl'], { cwd: d });
  const out = JSON.parse(readFileSync(join(d, 'data/shariah/quarter-prices.json'), 'utf8'));
  assert.deepEqual(Object.keys(out.prices), ['OK1']);
  assert.deepEqual(out.rejected.map((r) => r.t).sort(), ['EFX', 'LATE']);
});
test('fix review round 2: a fund that had its holdings last week and has none now stops the run (a refused N-PORT fetch published XLK as "no report")', () => {
  const prev = [{ sym: 'XLK', rows: [{}] }, { sym: 'SPUS', rows: [{}] }, { sym: 'GLD', kind: 'none' }, { sym: 'URNM', err: 'not in SEC fund list' }];
  const next = [{ sym: 'XLK', err: 'fetch failed: HTTP Error 403' }, { sym: 'SPUS', rows: [{}] }, { sym: 'GLD', kind: 'none' }, { sym: 'URNM', err: 'not in SEC fund list' }];
  assert.deepEqual(lostFunds(prev, next), ['XLK (fetch failed: HTTP Error 403)']);
});
test('final check: a stale entry keeps the newer 10-Q its submissions list (NextEra: SEC\'s figures stop at 2026-03-31, 10-Qs were filed after)', async () => {
  const { inputsFor } = await import('../scripts/shariah/sec-lib.js');
  const cf = { entityName: 'X', facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2026-01-01', end: '2026-03-31', val: 10, form: '10-Q', filed: '2026-04-23' }] } } } } };
  const sub = { sic: '4911', filings: { recent: { form: ['10-Q', '8-K'], filingDate: ['2026-10-21', '2026-10-01'], reportDate: ['2026-09-30', '2026-10-01'] } } };
  const old = process.env.SEC_CACHE; delete process.env.SEC_CACHE;
  try {
    const r = inputsFor('0000753308', (u) => (u.includes('companyfacts') ? cf : sub), () => 5, null, {});
    assert.equal(r.stale, '2026-03-31'); assert.deepEqual(r.newerFiling, { f: '10-Q', d: '2026-10-21', p: '2026-09-30', inData: false });
    // a stale entry whose newer 10-Q SEC does carry (only its revenue is under tags we do not read: APA, TMC)
    const cf2 = { ...cf, facts: { 'us-gaap': { ...cf.facts['us-gaap'], Assets: { units: { USD: [{ end: '2026-09-30', val: 1, form: '10-Q', filed: '2026-10-21' }] } } } } };
    assert.equal(inputsFor('0000753308', (u) => (u.includes('companyfacts') ? cf2 : sub), () => 5, null, {}).newerFiling.inData, true);
    // a prospectus's fee exhibit filed after the 10-Q is not that report in SEC's data (POST-HOC 2026-12-07)
    const cf3 = { ...cf, facts: { ...cf.facts, ffd: { NetFeeAmt: { units: { USD: [{ end: '2026-11-03', val: 1, form: '424B2', filed: '2026-11-03' }] } } } } };
    assert.equal(inputsFor('0000753308', (u) => (u.includes('companyfacts') ? cf3 : sub), () => 5, null, {}).newerFiling.inData, false);
  } finally { if (old != null) process.env.SEC_CACHE = old; }
});

test('final check: SEC still refusing after about 15 minutes stops the run instead of reading as no data; a server error still reads as none (SEC\'s block lasts ten minutes)', async () => {
  const { createServer } = await import('node:http');
  const srv = createServer((req, res) => { res.statusCode = req.url === '/down' ? 503 : 429; res.end('no'); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const { execFile } = await import('node:child_process');
  const run = (path) => new Promise((ok) => {
    const code = `import { getter } from ${JSON.stringify(new URL('../scripts/shariah/sec-lib.js', import.meta.url).href)}; console.log(JSON.stringify(getter()(${JSON.stringify(base + path)})))`;
    execFile('node', ['--input-type=module', '-e', code], { env: { ...process.env, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '5', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } }, (e, out, err) => ok({ e, out: out.trim(), err }));
  });
  try {
    const refused = await run('/x');
    assert.ok(refused.e, 'exits non-zero'); assert.match(refused.err, /SEC refused/);
    const down = await run('/down');
    assert.equal(down.e, null); assert.equal(down.out, 'null');
  } finally { srv.close(); }
});
test('final check: the N-PORT download waits out SEC\'s refusals like the companyfacts one and stops when they last (a refused fund had read as "no report")', async () => {
  const { createServer } = await import('node:http');
  let hits = 0;
  const srv = createServer((req, res) => { hits++; if (req.url === '/ok' && hits > 2) return res.end('<x/>'); res.statusCode = 429; res.end('no'); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const { execFile } = await import('node:child_process');
  const dir = new URL('../scripts/shariah/', import.meta.url).pathname;
  const run = (path) => new Promise((ok) => execFile('python3', ['-I', '-B', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(dir)}); import nport; print(nport.get(${JSON.stringify(base + path)}).decode())`],
    { env: { ...process.env, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '5', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } }, (e, out, err) => ok({ e, out: out.trim(), err })));
  try {
    const ok2 = await run('/ok');
    assert.equal(ok2.e, null, ok2.err); assert.equal(ok2.out, '<x/>');      // two 429s, then the report
    const refused = await run('/x');
    assert.ok(refused.e); assert.match(refused.err, /Refused/);
  } finally { srv.close(); }
});
test('final check: the weekly report keeps a bank without numbers a sure fail and names companies that lost their industry code', () => {
  const d = mkdtempSync(join(tmpdir(), 'di-'));
  const a = { stocks: { BAC: { cik: '1', sic: '6021', period: { end: '2026-09-30' }, illicit: 1, revenue: 10 }, GM: { cik: '2', sic: '3711', period: { end: '2026-09-30' }, illicit: 0, revenue: 10 } } };
  const b = { stocks: { BAC: { cik: '1', sic: '6021', error: 'no XBRL facts' }, GM: { cik: '2', sic: null, period: { end: '2026-09-30' }, illicit: 0, revenue: 10 } } };
  writeFileSync(join(d, 'a.json'), JSON.stringify(a)); writeFileSync(join(d, 'b.json'), JSON.stringify(b));
  const out = JSON.parse(execFileSync('node', [new URL('../scripts/shariah/diff-inputs.mjs', import.meta.url).pathname, join(d, 'a.json'), join(d, 'b.json')]).toString());
  assert.deepEqual(out.noLongerFails, []);      // BAC still fails R1 on its industry alone
  assert.deepEqual(out.lostSic, ['GM']);
});
test('final check: in a passing fund an unknown row gets priority only when its fail would cross 5% (DHI in SPUS: its 0.103% was counted twice)', () => {
  const spus = { state: 'مختلط جائز', badWeight: 0.00795, unknownWeight: 0.04118 };
  assert.equal(canFlip(spus, { s: 'ما ينحكم', w: 0.00103 }), false);     // DHI
  assert.equal(canFlip(spus, { s: 'مختلط جائز', w: 0.00103 }), true);    // a pass that would turn unknown crosses 5%
  assert.equal(canFlip(spus, { s: 'ما ينحكم', w: 0.045 }), true);        // a fail this large crosses on its own
  assert.equal(canFlip({ ...spus, old: true }, { s: 'مختلط جائز', w: 0.01 }), false);
  // an unjudged fund under 5% non-compliant: an unknown that would pass it, or a fail that would cross
  const unj = { state: 'ما ينحكم', badWeight: 0.01, unknownWeight: 0.05 };
  assert.equal(canFlip(unj, { s: 'ما ينحكم', w: 0.02 }), true); assert.equal(canFlip(unj, { s: 'مختلط جائز', w: 0.02 }), false);
});
test('final check: a non-reliance notice (8-K item 4.02) after the report in use is kept until SEC carries the quarter again, refiled or newer (Datavault AI)', async () => {
  const { inputsFor } = await import('../scripts/shariah/sec-lib.js');
  // (review of the final check: any later 10-Q or 10-K had cleared it, a 10-K/A of the withdrawn year too, while the
  // figures judged were still the withdrawn ones)
  const cf = (filed) => ({ entityName: 'X', facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2026-04-01', end: '2026-06-30', val: 6.7, form: '10-Q', filed }] } } } } });
  const sub = (forms, dates, items) => ({ sic: '7372', filings: { recent: { form: forms, filingDate: dates, reportDate: dates, items } } });
  const old = process.env.SEC_CACHE; delete process.env.SEC_CACHE;
  try {
    const run = (filed, s) => inputsFor('0001682149', (u) => (u.includes('companyfacts') ? cf(filed) : s), () => 5);
    assert.equal(run('2026-08-19', sub(['NT 10-Q', '8-K', '10-Q'], ['2026-11-17', '2026-10-26', '2026-08-19'], ['', '4.02,9.01', ''])).nonReliance, '2026-10-26');
    // a 10-K/A of the withdrawn year does not replace the quarter in use
    assert.equal(run('2026-08-19', sub(['10-K/A', '8-K', '10-Q'], ['2026-12-01', '2026-10-26', '2026-08-19'], ['', '4.02', ''])).nonReliance, '2026-10-26');
    // the quarter refiled (a 10-Q/A that companyfacts carries) clears it
    assert.equal(run('2026-12-01', sub(['10-Q/A', '8-K', '10-Q'], ['2026-12-01', '2026-10-26', '2026-08-19'], ['', '4.02', ''])).nonReliance, undefined);
    assert.equal(run('2026-08-19', sub(['8-K', '10-Q'], ['2026-10-26', '2026-08-19'], ['2.02,9.01', ''])).nonReliance, undefined);   // another item
  } finally { if (old != null) process.env.SEC_CACHE = old; }
});
test('final check: the fund loader runs end to end on saved data, offline (a missing import had crashed it after an hour of fetching)', () => {
  const { cpSync, chmodSync, readdirSync } = require_fs();
  const root = new URL('..', import.meta.url).pathname, d = mkdtempSync(join(tmpdir(), 'fl-'));
  for (const p of ['engine', 'scripts/shariah', 'scripts/sec', 'data/shariah']) cpSync(join(root, p), join(d, p), { recursive: true });
  // --reuse takes fund-companies.json only up to 36 hours old: the copy is dated now
  const fc = JSON.parse(readFileSync(join(d, 'data/shariah/fund-companies.json'), 'utf8')); fc.built = new Date().toISOString();
  writeFileSync(join(d, 'data/shariah/fund-companies.json'), JSON.stringify(fc));
  // a stand-in for curl: SEC's company list (the dashboard's companies, padded to SEC's size) and FRED's bill yield
  const stocks = JSON.parse(readFileSync(join(d, 'data/shariah/sec-inputs.json'), 'utf8')).stocks;
  const list = Object.entries(stocks).filter(([, r]) => r.cik).map(([t, r], i) => [i, { cik_str: +r.cik, ticker: t, title: r.name ?? t }]);
  for (let i = list.length; i < 6000; i++) list.push([i, { cik_str: 9000000 + i, ticker: `ZZ${i}`, title: `Pad ${i}` }]);
  const bin = join(d, 'bin'); mkdirSync(bin);
  writeFileSync(join(d, 'tickers.json'), JSON.stringify(Object.fromEntries(list)));
  const days = []; for (let t = Date.parse('2025-06-01'); t <= Date.now(); t += 864e5) days.push(`${new Date(t).toISOString().slice(0, 10)},4.0`);
  writeFileSync(join(d, 'dtb3.csv'), ['observation_date,DTB3', ...days].join('\n'));
  writeFileSync(join(bin, 'curl'), `#!/bin/sh\nfor a; do u="$a"; done\ncase "$u" in *company_tickers.json) cat "${d}/tickers.json";; *fred*) cat "${d}/dtb3.csv";; *) printf 'no'; printf '\\n404'; exit 0;; esac\nprintf '\\n200'\n`);
  chmodSync(join(bin, 'curl'), 0o755);
  let out = '', err = '', code = 0;
  try { out = execFileSync('node', ['scripts/shariah/fund-load.js', '--reuse'], { cwd: d, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString(); }
  catch (e) { code = e.status; out = String(e.stdout); err = String(e.stderr); }
  assert.doesNotMatch(err, /ReferenceError|TypeError|SyntaxError/, err.slice(-600));
  assert.match(out, /^funds \d+ \(with holdings \d+\)/m, out.slice(-600) + err.slice(-600));
  assert.ok(readdirSync(join(d, 'data/shariah')).includes('band-needed.json'));
  void code;
});
function require_fs() { return { cpSync: fsCp, chmodSync: fsChmod, readdirSync: fsReaddir }; }

test('review of the final check: a refusal anywhere in the six tries stops the run, whatever the last try gets (five 429s, then a server error)', async () => {
  const { createServer } = await import('node:http');
  let hits = 0;
  const srv = createServer((req, res) => { hits++; res.statusCode = hits <= 5 ? 429 : 503; res.end('no'); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const { execFile } = await import('node:child_process');
  const code = `import { getter } from ${JSON.stringify(new URL('../scripts/shariah/sec-lib.js', import.meta.url).href)}; console.log(JSON.stringify(getter()(${JSON.stringify(base + '/x')})))`;
  try {
    const r = await new Promise((ok) => execFile('node', ['--input-type=module', '-e', code], { env: { ...process.env, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '5', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } }, (e, out, err) => ok({ e, err })));
    assert.ok(r.e, 'exits non-zero'); assert.match(r.err, /SEC refused/);
  } finally { srv.close(); }
});
test('review of the final check: the weekly report judges withdrawn statements on the activity alone, and lists zero-coupon entries a newer quarter has left behind', () => {
  const d = mkdtempSync(join(tmpdir(), 'di-'));
  const q = { end: '2026-06-30' }, q3 = { end: '2026-09-30' };
  const a = { stocks: { DVLT: { cik: '1', sic: '7372', period: q, illicit: 0.1, revenue: 10 }, AKAM: { cik: '0001086222', sic: '7389', period: q, illicit: 0, revenue: 10 } } };
  const b = { stocks: { DVLT: { cik: '1', sic: '7372', period: q, illicit: 1.5, illicitEstimated: false, revenue: 10, nonReliance: '2026-10-26' },
    AKAM: { cik: '0001086222', sic: '7389', period: { end: '2026-12-31' }, illicit: 0, revenue: 10 } } };
  writeFileSync(join(d, 'a.json'), JSON.stringify(a)); writeFileSync(join(d, 'b.json'), JSON.stringify(b));
  const out = JSON.parse(execFileSync('node', [new URL('../scripts/shariah/diff-inputs.mjs', import.meta.url).pathname, join(d, 'a.json'), join(d, 'b.json')]).toString());
  assert.deepEqual(out.nowFails, []);                 // 15% of exact interest, but on statements the company withdrew
  assert.deepEqual(out.zeroCouponStale, ['AKAM (2026-09-30 → 2026-12-31)']);
  void q3;
});
test('review of the final check: the fund loader writes nothing when a fund lost its holdings, so a rerun still sees the loss', () => {
  const root = new URL('..', import.meta.url).pathname, d = mkdtempSync(join(tmpdir(), 'fl2-'));
  for (const p of ['engine', 'scripts/shariah', 'scripts/sec', 'data/shariah']) fsCp(join(root, p), join(d, p), { recursive: true });
  const fc = JSON.parse(readFileSync(join(d, 'data/shariah/fund-companies.json'), 'utf8')); fc.built = new Date().toISOString();
  writeFileSync(join(d, 'data/shariah/fund-companies.json'), JSON.stringify(fc));
  // XLK's report line refused this week
  const lines = readFileSync(join(d, 'data/shariah/nport-latest.jsonl'), 'utf8').trim().split('\n').map((l) => (JSON.parse(l).fund === 'XLK' ? JSON.stringify({ fund: 'XLK', err: 'fetch failed: HTTP Error 503' }) : l));
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), lines.join('\n') + '\n');
  const stocks = JSON.parse(readFileSync(join(d, 'data/shariah/sec-inputs.json'), 'utf8')).stocks;
  const list = Object.entries(stocks).filter(([, r]) => r.cik).map(([t, r], i) => [i, { cik_str: +r.cik, ticker: t, title: r.name ?? t }]);
  for (let i = list.length; i < 6000; i++) list.push([i, { cik_str: 9000000 + i, ticker: `ZZ${i}`, title: `Pad ${i}` }]);
  const bin = join(d, 'bin'); mkdirSync(bin);
  writeFileSync(join(d, 'tickers.json'), JSON.stringify(Object.fromEntries(list)));
  const days = []; for (let t = Date.parse('2025-06-01'); t <= Date.now(); t += 864e5) days.push(`${new Date(t).toISOString().slice(0, 10)},4.0`);
  writeFileSync(join(d, 'dtb3.csv'), ['observation_date,DTB3', ...days].join('\n'));
  writeFileSync(join(bin, 'curl'), `#!/bin/sh\nfor a; do u="$a"; done\ncase "$u" in *company_tickers.json) cat "${d}/tickers.json";; *fred*) cat "${d}/dtb3.csv";; *) printf 'no'; printf '\\n404'; exit 0;; esac\nprintf '\\n200'\n`);
  fsChmod(join(bin, 'curl'), 0o755);
  const before = readFileSync(join(d, 'data/shariah/funds.json'), 'utf8');
  let failed = false, err = '';
  try { execFileSync('node', ['scripts/shariah/fund-load.js', '--reuse'], { cwd: d, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SEC_USER_AGENT: 'test', SEC_BACKOFF_MS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { failed = true; err = String(e.stderr) + String(e.stdout); }
  assert.ok(failed, 'the run stops'); assert.match(err, /XLK/);
  assert.equal(readFileSync(join(d, 'data/shariah/funds.json'), 'utf8'), before);   // last week's file stays, so a rerun stops too
});
// POST-HOC 2026-12-07: reversed. 0.00% convertible notes count as borrowing (test/sec-zero-coupon-1207.test.js), so the
// whole of the tagged notes is the debt
test('a company on the zero-coupon list has its 0.00% notes in the debt since 2026-12-07 (Akamai)', async () => {
  const { inputsFor } = await import('../scripts/shariah/sec-lib.js');
  const cf = { entityName: 'AKAMAI', facts: { 'us-gaap': { Revenues: { units: { USD: [{ start: '2026-07-01', end: '2026-09-30', val: 1000e6, form: '10-Q', filed: '2026-11-06' }] } },
    ConvertibleLongTermNotesPayable: { units: { USD: [{ end: '2026-09-30', val: 7567.687e6, form: '10-Q', filed: '2026-11-06' }] } },
    Liabilities: { units: { USD: [{ end: '2026-09-30', val: 10398.3e6, form: '10-Q', filed: '2026-11-06' }] } } } } };
  const old = process.env.SEC_CACHE; delete process.env.SEC_CACHE;
  try {
    const r = inputsFor('0001086222', (u) => (u.includes('companyfacts') ? cf : { sic: '7389', filings: { recent: {} } }), () => 5);
    assert.ok(Math.abs(r.debt - 7567.687e6) < 1, String(r.debt));
  } finally { if (old != null) process.env.SEC_CACHE = old; }
});
test('2026-11-23: a quarter average from saved daily bars needs the whole quarter (the page shows it when TradingView does not answer)', async () => {
  const { barsQuarterAvg } = await import('../scripts/shariah/sec-lib.js');
  const days = (a, b) => { const out = []; for (let t = Date.parse(a); t <= Date.parse(b); t += 864e5) if (![0, 6].includes(new Date(t).getUTCDay())) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
  const bars = (a, b) => { const date = days(a, b); return { date, close: date.map((_, i) => 100 + (i % 2)) }; };
  const full = barsQuarterAvg(bars('2026-06-01', '2026-10-06'), '2026-07-01', '2026-09-30');
  assert.equal(full.n, 66); assert.ok(Math.abs(full.a - 100.5) < 1e-9); assert.equal(full.last, '2026-10-06');
  assert.equal(barsQuarterAvg(bars('2026-06-01', '2026-09-04'), '2026-07-01', '2026-09-30'), null);   // the bars end inside the quarter
  assert.equal(barsQuarterAvg(bars('2026-07-20', '2026-10-06'), '2026-07-01', '2026-09-30'), null);   // they start inside it
  assert.equal(barsQuarterAvg(bars('2026-06-01', '2026-10-06'), '2026-09-01', '2026-09-30'), null);   // under 40 trading days
});
test('2026-11-30: the stocks of his list that data/fq does not hold are read from a database export, without Saudi ones or a repeat', async () => {
  const { extraTickers } = await import('../scripts/shariah/sec-lib.js');
  const d = mkdtempSync(join(tmpdir(), 'secx-'));
  mkdirSync(join(d, 'lists'));
  writeFileSync(join(d, 'lists/us.json'), JSON.stringify({ symbols: ['NASDAQ:AAPL', 'NYSE:ZZQA', 'NASDAQ:ZZQB', 'NYSE:ZZQA', 'TADAWUL:1120'] }));
  writeFileSync(join(d, 'lists/sa.json'), JSON.stringify({ data: { symbols: ['TADAWUL:2222', 'NYSE:ZZQ.C'] } })); // (an export may wrap a document in data)
  assert.deepEqual(extraTickers(d, ['AAPL']), ['ZZQ.C', 'ZZQA', 'ZZQB']);
  // an export without the lists, or with empty ones, stops the run: it would empty the collection
  writeFileSync(join(d, 'lists/us.json'), JSON.stringify({ symbols: [] })); writeFileSync(join(d, 'lists/sa.json'), JSON.stringify({ symbols: [] }));
  assert.throws(() => extraTickers(d, []), /no stock/);
  assert.throws(() => extraTickers(join(d, 'none'), []));
});
test('2026-11-30: the extra stocks go into a fixed set of documents, keyed safely, and read back as the same inputs; last week\'s are read for the stop on lost numbers', async () => {
  const { secxDocs, prevSecx, SECX_DOCS } = await import('../scripts/shariah/sec-lib.js');
  const stocks = { 'ZZQ.C': { cik: '1', period: { end: '2026-09-30' } }, ZZQA: { error: 'no CIK' }, ZZQB: { cik: '2', sic: '1000' } };
  const docs = secxDocs(stocks, { ZZQB: { a: 10, n: 63, s: '2026-07-01', e: '2026-09-30' } }, 5);
  assert.equal(docs.length, SECX_DOCS);
  const rows = docs.flatMap((x) => { assert.equal(x.at, 5); return Object.entries(x.rows); });
  assert.equal(rows.length, 3);
  for (const [k, x] of rows) { assert.match(k, /^[A-Za-z0-9_-]+$/); assert.deepEqual(x.in, stocks[x.t]); }
  assert.deepEqual(rows.find(([, x]) => x.t === 'ZZQB')[1].avg, { a: 10, n: 63, s: '2026-07-01', e: '2026-09-30' });
  assert.equal('avg' in rows.find(([, x]) => x.t === 'ZZQA')[1], false);
  assert.deepEqual(secxDocs(stocks, {}, 5).map((x) => Object.keys(x.rows)), secxDocs(stocks, {}, 6).map((x) => Object.keys(x.rows))); // same document each week
  const d = mkdtempSync(join(tmpdir(), 'secx-'));
  assert.deepEqual(prevSecx(d), {});   // no secx exported yet: nothing to compare with
  mkdirSync(join(d, 'secx'));
  docs.forEach((x, i) => writeFileSync(join(d, `secx/b${i}.json`), JSON.stringify(i ? x : { data: x })));
  assert.deepEqual(prevSecx(d), stocks);
});
test('2026-11-30: the inputs kept in the database are cut to the same fields, with the same saved-bar averages, as those built into the page', async () => {
  const { pageInputs, KEEP } = await import('../scripts/shariah/sec-lib.js');
  const src = readFileSync(new URL('../scripts/build-stocks-page.js', import.meta.url), 'utf8');
  assert.match(src, /pageInputs\(d\.stocks\)/);   // one function for both
  const r = Object.fromEntries([...KEEP, 'name', 'splitRatio'].map((k) => [k, k === 'period' ? { start: '2026-07-01', end: '2026-09-30' } : 1]));
  const { stocks, avg } = pageInputs({ ZZQA: r });
  assert.deepEqual(Object.keys(stocks.ZZQA), KEEP);
  assert.deepEqual(avg, {});
});

test('N3 (POST-HOC 2026-12-07): the page also carries the quarter averages kept in quarter-prices.json, for the same quarter, and not one a split may have distorted', async () => {
  const { pageInputs } = await import('../scripts/shariah/sec-lib.js');
  const per = { start: '2026-07-01', end: '2026-09-30' };
  const qp = { ZZQC: { start: '2026-07-01', end: '2026-09-30', avg: 12.5, n: 64, source: 'TradingView 1D', asOf: '2026-12-06' },
    ZZQD: { start: '2026-04-01', end: '2026-06-30', avg: 9, n: 63, source: 'TradingView 1D', asOf: '2026-12-06' },
    ZZQE: { start: '2026-07-01', end: '2026-09-30', avg: 40, n: 64, source: 'TradingView 1D', asOf: '2026-12-06' },
    ZZQF: { start: '2026-07-01', end: '2026-09-30', avg: 40, n: 64, source: 'TradingView 1D', asOf: '2026-12-06' },
    ZZQG: { start: '2026-07-01', end: '2026-09-30', avg: 40, n: 20, source: 'TradingView 1D', asOf: '2026-12-06' },
    ZZQH: { start: '2026-07-01', end: '2026-09-30', avg: 40, n: 64, source: 'TradingView 1D', asOf: '2026-12-06' } };
  const { avg } = pageInputs({ ZZQC: { period: per }, ZZQD: { period: per }, ZZQG: { period: per },
    ZZQE: { period: per, splitRatio: 4, splitWindow: ['2026-12-10', '2026-12-12'] },     // split after the bars: put on the new basis
    ZZQH: { period: per, splitRatio: 4, splitWindow: ['2026-11-01', '2026-11-10'] },     // split before the bars: already on it
    ZZQF: { period: per, splitRatio: 4, splitWindow: ['2026-12-01', '2026-12-20'] } }, qp); // the bars' side of the split is unknown
  assert.deepEqual(avg.ZZQC, { a: 12.5, n: 64, s: '2026-07-01', e: '2026-09-30' });
  assert.equal(avg.ZZQD, undefined);   // another quarter
  assert.deepEqual(avg.ZZQE, { a: 10, n: 64, s: '2026-07-01', e: '2026-09-30' });
  assert.deepEqual(avg.ZZQH, { a: 40, n: 64, s: '2026-07-01', e: '2026-09-30' });
  assert.equal(avg.ZZQF, undefined);
  assert.equal(avg.ZZQG, undefined);   // too few days to be the quarter's average
});

test('N4 inputsAt: a company as it stood on a past date: the quarter filed by then, and a withdrawal notice only if filed by then', async () => {
  const { inputsAt } = await import('../scripts/shariah/sec-lib.js');
  const q = (s, e, v, filed) => ({ start: s, end: e, val: v, form: '10-Q', filed })
  const cf = { entityName: 'X', facts: { 'us-gaap': { Revenues: { units: { USD: [q('2026-01-01', '2026-03-31', 100, '2026-05-01'), q('2026-04-01', '2026-06-30', 120, '2026-08-01')] } },
    InvestmentIncomeInterest: { units: { USD: [q('2026-01-01', '2026-03-31', 1, '2026-05-01'), q('2026-04-01', '2026-06-30', 9, '2026-08-01')] } } } } };
  const sub = { sic: '3674', sicDescription: 'Semis', filings: { recent: { form: ['8-K'], filingDate: ['2026-07-15'], reportDate: [''], items: ['4.02'] } } };
  const may = inputsAt('0000000001', cf, sub, '2026-06-15', () => 5);
  assert.equal(may.period.end, '2026-03-31'); assert.equal(may.revenue, 100); assert.equal(may.illicit, 1); assert.equal(may.nonReliance, undefined);
  const aug = inputsAt('0000000001', cf, sub, '2026-08-20', () => 5);
  assert.equal(aug.period.end, '2026-06-30'); assert.equal(aug.illicit, 9); assert.equal(aug.nonReliance, undefined); // the notice came before this quarter's filing
  const jul = inputsAt('0000000001', cf, sub, '2026-07-20', () => 5);
  assert.equal(jul.period.end, '2026-03-31'); assert.equal(jul.nonReliance, '2026-07-15');
  assert.equal(inputsAt('0000000001', cf, sub, '2026-04-01', () => 5).period, null); // nothing filed yet
  assert.equal(inputsAt('0000000001', cf, sub, '2027-06-01', () => 5).stale, '2026-06-30'); // over 200 days old by then
});
test('N3 (POST-HOC 2026-12-07): a filing with no revenue line in any taxonomy marks its quarter revenue-free; any revenue-like line, a custom one included, does not', async () => {
  const { revenueFree } = await import('../scripts/shariah/sec-lib.js');
  const ctx = (id, s, e, dim = '') => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>${dim ? `<xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementBusinessSegmentsAxis">x:A</xbrldi:explicitMember></xbrli:segment>` : ''}</xbrli:entity><xbrli:period><xbrli:startDate>${s}</xbrli:startDate><xbrli:endDate>${e}</xbrli:endDate></xbrli:period></xbrli:context>`;
  const inst = (facts) => `<xbrl>${ctx('Q', '2026-07-01', '2026-09-30')}${ctx('D', '2026-07-01', '2026-09-30', 1)}${ctx('P', '2025-07-01', '2025-09-30')}${facts}</xbrl>`;
  const sub = { filings: { recent: { form: ['8-K', '10-Q', '10-K'], reportDate: ['2026-11-01', '2026-09-30', '2025-12-31'], accessionNumber: ['a', '0001-26-000001', 'c'] } } };
  const getFor = (x) => (url, json = true) => (url.endsWith('index.json') ? { directory: { item: [{ name: 'x-20260930.htm' }, { name: 'x-20260930_htm.xml' }] } } : url.endsWith('_htm.xml') ? x : null);
  const loss = '<us-gaap:NetIncomeLoss contextRef="Q" unitRef="usd">-40000</us-gaap:NetIncomeLoss><us-gaap:SellingGeneralAndAdministrativeExpense contextRef="Q" unitRef="usd">9</us-gaap:SellingGeneralAndAdministrativeExpense>';
  assert.equal(revenueFree('1', sub, getFor(inst(loss)), '2026-06-01'), '2026-09-30');
  // a revenue line of 0 is no revenue; one in an earlier year or a segment only does not count either
  assert.equal(revenueFree('1', sub, getFor(inst(loss + '<us-gaap:Revenues contextRef="Q" unitRef="usd">0</us-gaap:Revenues><us-gaap:Revenues contextRef="P" unitRef="usd">5</us-gaap:Revenues>')), '2026-06-01'), '2026-09-30');
  for (const line of ['<us-gaap:Revenues contextRef="Q" unitRef="usd">12</us-gaap:Revenues>', '<clsk:BitcoinMiningRevenue contextRef="Q" unitRef="usd">1</clsk:BitcoinMiningRevenue>',
    '<x:ProductSales contextRef="Q" unitRef="usd">3</x:ProductSales>', '<x:CollaborationRevenue contextRef="D" unitRef="usd">3</x:CollaborationRevenue>'])
    assert.equal(revenueFree('1', sub, getFor(inst(loss + line)), '2026-06-01'), null, line);
  // POST-HOC 2026-12-07: a line that names a sale of the company's own shares is no revenue (a pre-revenue company
  // tags the shares it sold under a name of its own); a sale of anything else still is
  assert.equal(revenueFree('1', sub, getFor(inst(loss + '<x:SalesOfCommonStockNumberOfSharesIssued contextRef="Q" unitRef="shares">100</x:SalesOfCommonStockNumberOfSharesIssued>')), '2026-06-01'), '2026-09-30');
  assert.equal(revenueFree('1', sub, getFor(inst(loss + '<x:SalesOfLivestock contextRef="Q" unitRef="usd">100</x:SalesOfLivestock>')), '2026-06-01'), null);
  // a nil line (xsi:nil, the table's dash) carries no value: a nil net loss is no net loss, a nil revenue no revenue
  const nil = (n, c = 'Q') => `<${n}\n contextRef="${c}" unitRef="usd" xsi:nil="true"/>\n  `;
  assert.equal(revenueFree('1', sub, getFor(inst(nil('us-gaap:NetIncomeLoss') + '<us-gaap:Assets contextRef="Q">1</us-gaap:Assets>')), '2026-06-01'), null);
  assert.equal(revenueFree('1', sub, getFor(inst(nil('us-gaap:Revenues') + loss)), '2026-06-01'), '2026-09-30');
  // a value that is not a plain number is not read as 0
  assert.equal(revenueFree('1', sub, getFor(inst(loss + '<x:OtherRevenue contextRef="Q">n/a</x:OtherRevenue>')), '2026-06-01'), null);
  // no net loss line: nothing to screen; a filing older than the window, or none: nothing either
  assert.equal(revenueFree('1', sub, getFor(inst('<us-gaap:Assets contextRef="Q" unitRef="usd">1</us-gaap:Assets>')), '2026-06-01'), null);
  assert.equal(revenueFree('1', sub, getFor(inst(loss)), '2026-10-01'), null);
  assert.equal(revenueFree('1', sub, () => null, '2026-06-01'), null);
});
test('N3 (POST-HOC 2026-12-07): the loader applies the figures read by hand (data/shariah/filing-reads.json) for the quarter they name, and the page carries where they came from', async () => {
  const { inputsFor, inputsAt, pageInputs, KEEP } = await import('../scripts/shariah/sec-lib.js');
  const q = (val, tag = 'Revenues') => ({ [tag]: { units: { USD: [{ start: '2026-07-01', end: '2026-09-30', val, form: '10-Q', filed: '2026-11-05' }] } } });
  const cf = { entityName: 'X', facts: { 'us-gaap': { ...q(100), ...q(4, 'InterestAndOtherIncome'), LongTermDebt: { units: { USD: [{ end: '2026-09-30', val: 50, form: '10-Q', filed: '2026-11-05' }] } } } } };
  const sub = { sic: '3711', filings: { recent: { form: ['10-Q'], filingDate: ['2026-11-05'], reportDate: ['2026-09-30'], accessionNumber: ['0001-26-1'] } } };
  const reads = { '0000000001': { t: 'X', end: '2026-09-30', illicit: { v: 1.5, where: 'note 9' }, debt: { v: 163.1, where: 'note 7' } },
    '0000000002': { t: 'Y', revenue: { start: '2026-07-01', end: '2026-09-30', form: '10-Q', filed: '2026-11-05', v: 250, where: 'income statement' } } };
  const old = process.env.SEC_CACHE; delete process.env.SEC_CACHE;
  try {
    const r = inputsFor('0000000001', (u) => (u.includes('companyfacts') ? cf : sub), () => 5, null, reads);
    assert.deepEqual([r.illicit, r.illicitRead, r.debt, r.debtRead], [1.5, 'note 9', 163.1, 'note 7']);
    const y = inputsFor('0000000002', (u) => (u.includes('companyfacts') ? { entityName: 'Y', facts: { 'us-gaap': q(-3, 'NetIncomeLoss') } } : u.endsWith('index.json') ? null : sub), () => 5, null, reads);
    assert.deepEqual([y.period.end, y.revenue, y.revenueRead], ['2026-09-30', 250, 'income statement']);
    assert.equal(inputsAt('0000000001', cf, sub, '2026-11-30', () => 5, reads).debt, 163.1);
    for (const k of ['illicitRead', 'debtRead', 'revenueRead']) assert.ok(KEEP.includes(k), k);
    assert.equal(pageInputs({ X: r }, {}).stocks.X.debtRead, 'note 7');
  } finally { if (old != null) process.env.SEC_CACHE = old; }
});
test('N3 (POST-HOC 2026-12-07): the loader names the hand reads a newer quarter has left behind', async () => {
  const { staleReads } = await import('../scripts/shariah/sec-lib.js');
  const stocks = { F: { cik: '1', period: { end: '2026-12-31' } }, GM: { cik: '2', period: { end: '2026-09-30' } }, X: { cik: '3', period: null } };
  const reads = { 1: { t: 'F', end: '2026-09-30' }, 2: { t: 'GM', end: '2026-09-30' }, 3: { t: 'X', end: '2026-09-30' }, 9: { t: 'GONE', end: '2026-09-30' } };
  assert.deepEqual(staleReads(stocks, reads), ['F (read for 2026-09-30, now 2026-12-31)', 'X (read for 2026-09-30, now no quarter)']);
});
test('N3 (POST-HOC 2026-12-07): sec-extra reads the private hand reads from the database export (secx/rules), beside the public ones; prevSecx skips that document', async () => {
  const { secxReads, prevSecx } = await import('../scripts/shariah/sec-lib.js');
  const d = mkdtempSync(join(tmpdir(), 'rules-'));
  assert.deepEqual(secxReads(d, { 1: { t: 'F' } }), { 1: { t: 'F' } });
  mkdirSync(join(d, 'secx'));
  writeFileSync(join(d, 'secx', 'rules.json'), JSON.stringify({ data: { companies: {}, reads: { 2: { t: 'P', end: '2026-09-30' }, 1: { t: 'private wins not' } } } }));
  writeFileSync(join(d, 'secx', 'b0.json'), JSON.stringify({ data: { rows: { A: { t: 'A', in: { cik: '5' } } } } }));
  assert.deepEqual(secxReads(d, { 1: { t: 'F' } }), { 1: { t: 'F' }, 2: { t: 'P', end: '2026-09-30' } });
  assert.deepEqual(prevSecx(d), { A: { cik: '5' } });
});
test('review 2026-12-07 (POST-HOC): quarter averages of stocks only on the private list are kept in the database document secx/qp, not in data/shariah (52 had been merged into the public file)', async () => {
  const { secxQp } = await import('../scripts/shariah/sec-lib.js');
  const d = mkdtempSync(join(tmpdir(), 'qpx-'));
  mkdirSync(join(d, 'secx'), { recursive: true });
  const e = (avg) => ({ start: '2026-07-01', end: '2026-09-30', avg, n: 64, first: '2026-07-01', last: '2026-09-30', source: 'TradingView 1D', asOf: '2026-12-07' });
  assert.deepEqual(secxQp(d, { ZZQA: e(5) }), { ZZQA: e(5) });                                   // no private document: the public ones alone
  writeFileSync(join(d, 'secx/qp.json'), JSON.stringify({ prices: { ZZQP: e(7), ZZQA: e(9) } }));
  assert.deepEqual(secxQp(d, { ZZQA: e(5) }), { ZZQP: e(7), ZZQA: e(5) });                      // the private one is added; a public one wins, like the reads
  assert.match(readFileSync('scripts/shariah/sec-extra.js', 'utf8'), /pageInputs\(all, secxQp\(dir\)\)/);
  // the merge writes to the file it is given (QP_FILE), so a private batch never touches data/shariah
  mkdirSync(join(d, 'data/shariah'), { recursive: true });
  writeFileSync(join(d, 'data/shariah/nport-latest.jsonl'), JSON.stringify({ fund: 'X', holdings: [] }) + '\n');
  writeFileSync(join(d, 'data/shariah/funds.json'), JSON.stringify({ funds: [] }));
  writeFileSync(join(d, 'part.jsonl'), JSON.stringify({ t: 'ZZQN', ...e(12), min: 11, max: 13 }));
  execFileSync('node', [MERGE, 'part.jsonl'], { cwd: d, env: { ...process.env, QP_FILE: 'secx/qp.json' } });
  const out = JSON.parse(readFileSync(join(d, 'secx/qp.json'), 'utf8')).prices;
  assert.deepEqual(Object.keys(out).sort(), ['ZZQA', 'ZZQN', 'ZZQP']);                           // kept and added, in the private file
  assert.throws(() => readFileSync(join(d, 'data/shariah/quarter-prices.json')));                // and nothing public was written
});

test('review 2026-12-07 (POST-HOC): the source of a debt maximum read by hand is saved for the page', async () => {
  const { KEEP } = await import('../scripts/shariah/sec-lib.js');
  assert.ok(KEEP.includes('debtUpperBoundRead'));
});

test('review 2026-12-07: the fund history settles which side of a split a report price is on by the dates (splitBasis), never by leaving every split open and taking the lower price', () => {
  // an old split divided every later price (Amazon's 2024 prices by 20), and the past rows' purification came out many times too high
  const src = readFileSync(new URL('../scripts/shariah/fund-history.js', import.meta.url), 'utf8');
  assert.match(src, /const basisOf = \(c, price, asOf\) => splitBasis\(\{ price, asOf, splitRatio: c\?\.splitRatio, splitWindow: c\?\.splitWindow \}\)/);
  assert.equal((src.match(/onShares\([^)]*basisOf\(c, \w+, r\.as_of\)/g) ?? []).length, 2);
  assert.doesNotMatch(src, /onShares\(\w+, (null|c\.splitRatio \? null)/);
});

test('unjudged.mjs: the stocks it lists as needing an average are unjudged ones with a period, and the private folder is read the same way', () => {
  const need = JSON.parse(execFileSync('node', ['scripts/shariah/unjudged.mjs', '--need'], { encoding: 'utf8' }));
  assert.ok(Array.isArray(need));
  for (const x of need) assert.ok(/^[A-Z.-]+$/.test(x.t) && x.start < x.end, JSON.stringify(x));
  // a made-up export: one stock with a share count and no average (needed), one with no share count (not needed)
  const dir = mkdtempSync(join(tmpdir(), 'unj-'));
  const row = (t, extra) => ({ t, in: { cik: '0000000001', sic: '3674', period: { start: '2026-07-01', end: '2026-09-30' }, revenue: 100, illicit: 0, debt: 0, ...extra } });
  for (let i = 0; i < 8; i++) writeFileSync(join(dir, `b${i}.json`), JSON.stringify({ rows: i ? {} : { AAA: row('AAA', { shares: 10 }), BBB: row('BBB', {}) } }));
  writeFileSync(join(dir, 'rules.json'), JSON.stringify({ data: { companies: {}, reads: {} } }));
  assert.deepEqual(JSON.parse(execFileSync('node', ['scripts/shariah/unjudged.mjs', '--need', dir], { encoding: 'utf8' })), [{ t: 'AAA', start: '2026-07-01', end: '2026-09-30' }]);
});
