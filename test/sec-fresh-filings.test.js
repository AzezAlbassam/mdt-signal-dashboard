// POST-HOC 2026-12-02 (Job A): new results filings reach the site's SEC statements.
// Before: scripts/sec/fetch.js kept every answer for ever, so load-statements.js and foreign-statements.js read each
// company's submissions and company facts as they were on the first run (30 Nov) and never saw a 10-Q, 10-K or 6-K filed
// after it; and the earnings watcher rebuilt the site only when the Shariah inputs changed. Synthetic filings only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cacheKey, secGet } from '../scripts/sec/fetch.js';
import { recentResults, factsFor, SUB_MAX_AGE_MS } from '../scripts/sec/load-statements.js';
import { siteAdd, siteHeld, siteCheck, SITE_DAYS } from '../scripts/watch/new-filings.js';

const SUB = 'https://data.sec.gov/submissions/CIK0000320193.json', CF = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
const subOf = (rows) => ({ filings: { recent: { form: rows.map((r) => r[0]), accessionNumber: rows.map((r) => r[1]), filingDate: rows.map((r) => r[2]), isXBRL: rows.map((r) => r[3] ?? 1) } } });
const cfOf = (accns) => ({ cik: 320193, facts: { 'us-gaap': { Revenues: { units: { USD: accns.map((a, i) => ({ end: `2026-0${i + 1}-30`, val: i, accn: a })) } } } } });

test('fetch: a cached answer older than maxAgeMs, or only in another cache, is read again from SEC', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fresh-')), other = mkdtempSync(join(tmpdir(), 'fresh-'));
  const a = 'https://data.sec.gov/a.json', b = 'https://data.sec.gov/b.json';
  writeFileSync(join(dir, cacheKey(a)), '{"x":1}');
  writeFileSync(join(other, cacheKey(b)), '{"y":2}');
  const ua = process.env.SEC_USER_AGENT;
  delete process.env.SEC_USER_AGENT;                     // a read from SEC then throws: it shows a fetch was tried
  try {
    const get = secGet(dir, [other]);
    assert.deepEqual(get(a, true, { maxAgeMs: 36e5 }), { x: 1 });   // an hour old at most: from the cache
    assert.deepEqual(get(b), { y: 2 });                               // no age asked: the other cache as before
    const old = (Date.now() - 2 * 36e5) / 1000;
    utimesSync(join(dir, cacheKey(a)), old, old);
    assert.deepEqual(get(a), { x: 1 });
    assert.throws(() => get(a, true, { maxAgeMs: 36e5 }), /SEC_USER_AGENT is not set/);
    assert.throws(() => get(b, true, { maxAgeMs: 36e5 }), /SEC_USER_AGENT is not set/);   // the other cache's age is unknown
    assert.throws(() => get(a, true, { maxAgeMs: 0 }), /SEC_USER_AGENT is not set/);
  } finally { if (ua != null) process.env.SEC_USER_AGENT = ua; }
  assert.ok(SUB_MAX_AGE_MS > 0 && SUB_MAX_AGE_MS <= 6 * 36e5);         // the watcher runs every 6 hours
});

test('recentResults: results forms filed on or after a date, with their XBRL flag', () => {
  const sub = subOf([['8-K', 'k1', '2026-12-01'], ['10-Q', 'q3', '2026-12-01'], ['6-K', 's1', '2026-11-28', 0], ['10-Q/A', 'qa', '2026-11-25'], ['10-Q', 'q2', '2026-09-01']]);
  assert.deepEqual(recentResults(sub, '2026-11-20'), [
    { form: '10-Q', accn: 'q3', filed: '2026-12-01', xbrl: true }, { form: '6-K', accn: 's1', filed: '2026-11-28', xbrl: false }, { form: '10-Q/A', accn: 'qa', filed: '2026-11-25', xbrl: true }]);
});

test('factsFor: company facts are read again when they lack a recent XBRL results filing; src says what they hold', () => {
  const sub = subOf([['10-Q', 'q3', '2026-12-01'], ['10-Q/A', 'qa', '2026-11-25'], ['6-K', 's1', '2026-11-28', 0], ['10-Q', 'q2', '2026-09-01']]);
  const calls = [];
  const fake = (store) => (url, json, opts = {}) => { calls.push([url, opts.maxAgeMs]); return opts.maxAgeMs === 0 ? store.fresh : store.cached; };
  // the cached facts end at the August 10-Q; SEC's now carry the December one
  let r = factsFor('0000320193', sub, fake({ cached: cfOf(['q2']), fresh: cfOf(['q2', 'q3']) }), '2026-12-02');
  assert.deepEqual(calls, [[CF, undefined], [CF, 0]]);
  assert.deepEqual(r.cf, cfOf(['q2', 'q3']));
  assert.deepEqual(r.src.filings, [{ form: '10-Q', accn: 'q3', filed: '2026-12-01', facts: true }, { form: '10-Q/A', accn: 'qa', filed: '2026-11-25' },
    { form: '6-K', accn: 's1', filed: '2026-11-28' }, { form: '10-Q', accn: 'q2', filed: '2026-09-01', facts: true }]);
  // SEC's company facts lag the filing: read again, and src says they do not hold it yet
  calls.length = 0;
  r = factsFor('0000320193', sub, fake({ cached: cfOf(['q2']), fresh: cfOf(['q2']) }), '2026-12-02');
  assert.equal(calls.length, 2);
  assert.equal(r.src.filings[0].facts, false);
  // up to date: one read from the cache, an amendment never forces a read
  calls.length = 0;
  r = factsFor('0000320193', sub, fake({ cached: cfOf(['q2', 'q3']) }), '2026-12-02');
  assert.deepEqual(calls, [[CF, undefined]]);
  assert.deepEqual(r.src.filings.map((f) => f.facts), [true, undefined, undefined, true]);
  // filings older than the window are not listed
  assert.deepEqual(factsFor('0000320193', sub, fake({ cached: cfOf(['q2', 'q3']) }), '2027-06-15').src.filings.map((f) => f.accn), []);
  assert.equal(SUB.length > 0, true);
});

test('watcher: a site stock\'s results filing waits for the site until its statements hold it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  for (const d of ['stocks', 'foreign']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ 'NASDAQ:AAPL': { cik: '0000320193', type: 'domestic' }, 'NYSE:TM': { cik: '0001094517', type: 'foreign' }, 'NYSE:XX': { type: 'no CIK' } }));
  const state = { site: {} };
  const pending = { q3: { cik: '0000320193', form: '10-Q', date: '2026-12-01' }, k8: { cik: '0000320193', form: '8-K', date: '2026-12-01', items: ['2.02'] },
    s1: { cik: '0001094517', form: '6-K', date: '2026-11-28' }, ko: { cik: '0000021344', form: '10-Q', date: '2026-12-01' } };
  siteAdd(state, pending, { '0000320193': ['NASDAQ:AAPL'], '0001094517': ['NYSE:TM'] });
  assert.deepEqual(Object.keys(state.site).sort(), ['q3', 's1']);            // not the 8-K, not a company off the site
  assert.deepEqual(state.site.q3, { cik: '0000320193', form: '10-Q', date: '2026-12-01', syms: ['NASDAQ:AAPL'] });
  siteAdd(state, pending, { '0000320193': ['NASDAQ:AAPL'], '0001094517': ['NYSE:TM'] });
  assert.equal(Object.keys(state.site).length, 2);                           // the same filings found again: no change

  // no statements file yet, or one built before the filing: waiting
  assert.equal(siteHeld(dir, state.site.q3, 'q3'), false);
  writeFileSync(join(dir, 'stocks', 'NASDAQ_AAPL.json'), JSON.stringify({ src: { filings: [{ form: '10-Q', accn: 'q3', filed: '2026-12-01', facts: false }] } }));
  assert.equal(siteHeld(dir, state.site.q3, 'q3'), false);                   // read, but company facts lack it
  writeFileSync(join(dir, 'stocks', 'NASDAQ_AAPL.json'), JSON.stringify({ src: { filings: [{ form: '10-Q', accn: 'q3', filed: '2026-12-01', facts: true }] } }));
  assert.equal(siteHeld(dir, state.site.q3, 'q3'), true);
  // a foreign filer: its foreign/ file (written whether or not it is on the site) has read the 6-K
  writeFileSync(join(dir, 'foreign', 'NYSE_TM.json'), JSON.stringify({ src: { filings: [{ form: '6-K', accn: 's1', filed: '2026-11-28' }] } }));
  assert.equal(siteHeld(dir, state.site.s1, 's1'), true);
  // a symbol the SEC loaders do not read (no CIK): nothing to wait for
  assert.equal(siteHeld(dir, { cik: null, form: '10-Q', date: '2026-12-01', syms: ['NYSE:XX'] }, 'x'), true);

  state.site.old = { cik: '0000320193', form: '10-Q', date: '2026-11-01', syms: ['NASDAQ:AAPL'] };
  state.site.new = { cik: '0000320193', form: '10-K', date: '2026-12-01', syms: ['NASDAQ:AAPL'] };
  const r = siteCheck(state, dir, '2026-12-02');
  assert.deepEqual(r.held.sort(), ['q3', 's1']);
  assert.deepEqual(r.gaveUp, ['old']);                                        // older than SITE_DAYS: reported, dropped
  assert.deepEqual(r.waiting, ['new']);
  assert.deepEqual(Object.keys(state.site), ['new']);
  assert.ok(SITE_DAYS >= 3 && SITE_DAYS <= 14);
});

test('htmlDocs: each quarter\'s own release is read three years back (the site\'s window), not two', async () => {
  // POST-HOC 2026-12-02 (Job A): a carmaker's Q3 2026 6-K, newly read, moved the newest quarter on: the reading stopped
  // after eight quarters of their own releases, so its 2024 releases (their balance sheets, the 2023 quarters in their
  // year-earlier columns) were no longer read
  const { htmlDocs } = await import('../scripts/sec/foreign-statements.js');
  const M = ['March 31', 'June 30', 'September 30', 'December 31'], q = [];
  for (let y = 2023, k = 2; q.length < 13; k = (k + 1) % 4, y += k === 0 ? 1 : 0) q.push([y, k]);   // Q3 2023 … Q3 2026
  const rel = (y, k, v) => `<p>(in thousands of U.S. dollars)</p><table><tr><td></td><td>Three months ended ${M[k]}, ${y}</td><td>Three months ended ${M[k]}, ${y - 1}</td></tr><tr><td>Total revenue</td><td>${v}</td><td>${v - 1}</td></tr><tr><td>Net income</td><td>5</td><td>4</td></tr></table>`;
  const files = {}, base = 'https://www.sec.gov/Archives/edgar/data/1/', recent = { form: [], filingDate: [], accessionNumber: [], size: [] };
  q.reverse().forEach(([y, k], i) => {
    const accn = `0000000001-26-${String(i + 1).padStart(6, '0')}`, dir = `${base}${accn.replace(/-/g, '')}/`;
    const end = new Date(Date.UTC(y, 3 * k + 3, 0)), filed = new Date(+end + 40 * 864e5).toISOString().slice(0, 10);
    recent.form.push('6-K'); recent.filingDate.push(filed); recent.accessionNumber.push(accn); recent.size.push(90000);
    files[`${dir}index.json`] = { directory: { item: [{ name: 'ex99.htm', size: 90000 }] } };
    files[`${dir}ex99.htm`] = rel(y, k, 100 + i);
  });
  const docs = htmlDocs('1', { filings: { recent } }, (u) => files[u] ?? null, { ccy: 'USD', since: '2023-06-01' });
  assert.equal(docs.length, 12);                                                     // Q4 2023 … Q3 2026 (eight before)
  assert.ok(docs.some((d) => d.facts.some((f) => f.months === 3 && f.end === '2024-03-31' && d.filed < '2024-06-01')));
});
