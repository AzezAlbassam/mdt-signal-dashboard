// The earnings watcher (scripts/watch, progress/EARNINGS-WATCH.md): SEC's daily form index and Latest Filings feed read,
// the watched companies picked, 8-K item 2.02, the state between runs, the due dates, and the merge that leaves every
// other company as it was. Synthetic filings, household names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFormIndex, parseCurrentFeed, isResults, itemsOf, watchSet, candidates, fromSubmissions, resultsSince, loadState, prune,
  addPending, settle, nextDates, dueReport, MAX_TRIES, siteAdd, siteCheck } from '../scripts/watch/new-filings.js';
import { canon, mergeCompany, settleFilings, secxChanges, readSecx, pageInFor } from '../scripts/watch/refresh.js';
import { secxDocs } from '../scripts/shariah/sec-lib.js';

const AAPL = '0000320193', MSFT = '0000789019', KO = '0000021344', TM = '0001094517', XOM = '0000034088';

const IDX = `Description:           Daily Index of EDGAR Dissemination Feed by Form Type
Last Data Received:    Nov 30, 2026
Comments:              webmaster@sec.gov
Anonymous FTP:         ftp://ftp.sec.gov/edgar/

Form Type   Company Name                                                  CIK
      Date Filed  File Name
---------------------------------------------------------------------------------------------------------------------------------------------
1-A POS          Example Vault 6, LLC                                          2074702     20261130    edgar/data/2074702/0001493152-26-054699.txt
10-Q             Apple Inc.                                                    320193      20261130    edgar/data/320193/0000320193-26-000101.txt
4                Microsoft Corp                                                789019      20261130    edgar/data/789019/0001062993-26-000001.txt
6-K              TOYOTA MOTOR CORP/                                            1094517     20261127    edgar/data/1094517/0001193125-26-300001.txt
8-K              COCA COLA CO                                                  21344       20261130    edgar/data/21344/0000021344-26-000077.txt
8-K              Microsoft Corp                                                789019      20261130    edgar/data/789019/0000789019-26-000055.txt
`;

const FEED = `<?xml version="1.0" encoding="ISO-8859-1" ?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>Latest Filings</title>
<entry>
<title>8-K - MICROSOFT CORP (0000789019) (Filer)</title>
<link rel="alternate" type="text/html" href="https://www.sec.gov/Archives/edgar/data/789019/000078901926000055/0000789019-26-000055-index.htm"/>
<summary type="html">
 &lt;b&gt;Filed:&lt;/b&gt; 2026-11-30 &lt;b&gt;AccNo:&lt;/b&gt; 0000789019-26-000055 &lt;b&gt;Size:&lt;/b&gt; 1 MB
&lt;br&gt;Item 2.02: Results of Operations and Financial Condition
&lt;br&gt;Item 9.01: Financial Statements and Exhibits
</summary>
<updated>2026-11-30T16:05:10-05:00</updated>
<category scheme="https://www.sec.gov/" label="form type" term="8-K"/>
<id>urn:tag:sec.gov,2008:accession-number=0000789019-26-000055</id>
</entry><entry>
<title>8-K - Procter &amp; Gamble Co (0000080424) (Filer)</title>
<summary type="html">
 &lt;b&gt;Filed:&lt;/b&gt; 2026-11-30 &lt;b&gt;AccNo:&lt;/b&gt; 0000080424-26-000009 &lt;b&gt;Size:&lt;/b&gt; 2.02 MB
&lt;br&gt;Item 8.01: Other Events
</summary>
<updated>2026-11-30T09:00:00-05:00</updated>
<category scheme="https://www.sec.gov/" label="form type" term="8-K"/>
<id>urn:tag:sec.gov,2008:accession-number=0000080424-26-000009</id>
</entry>
</feed>`;

test('daily form index: every filing row read from the right, the header skipped, CIK padded, accession from the file name', () => {
  const r = parseFormIndex(IDX);
  assert.equal(r.length, 6);
  assert.deepEqual(r[0], { form: '1-A POS', name: 'Example Vault 6, LLC', cik: '0002074702', date: '2026-11-30', acc: '0001493152-26-054699', src: 'index' });
  assert.deepEqual(r[1], { form: '10-Q', name: 'Apple Inc.', cik: AAPL, date: '2026-11-30', acc: '0000320193-26-000101', src: 'index' });
  assert.equal(r[3].date, '2026-11-27');   // a filing dated before the index day keeps its own date
});

test('Latest Filings feed: form, company, CIK, accession, acceptance time and 8-K items ("Size: 2.02 MB" is no item)', () => {
  const [ms, pg] = parseCurrentFeed(FEED);
  assert.deepEqual(ms, { form: '8-K', name: 'MICROSOFT CORP', cik: MSFT, acc: '0000789019-26-000055', date: '2026-11-30', time: '2026-11-30T16:05:10-05:00', items: ['2.02', '9.01'], src: 'feed' });
  assert.equal(pg.name, 'Procter & Gamble Co');
  assert.deepEqual(pg.items, ['8.01']);
});

test('results filings: the periodic reports with their amendments, 6-K, and an 8-K only with item 2.02', () => {
  for (const f of ['10-Q', '10-K', '10-Q/A', '10-K/A', '10-KT', '20-F', '20-F/A', '40-F', '6-K', '6-K/A']) assert.ok(isResults(f), f);
  assert.ok(isResults('8-K', ['2.02', '9.01']));
  assert.ok(isResults('8-K/A', itemsOf('2.02')));
  assert.ok(!isResults('8-K', itemsOf('5.02,9.01')));
  assert.ok(!isResults('8-K', itemsOf('2.03')));          // not "2.0" or "12.02"-like partial matches
  assert.ok(!isResults('8-K12B', ['2.02']));
  for (const f of ['4', 'S-1', 'SC 13G', 'DEF 14A', '1-A POS', '424B2']) assert.ok(!isResults(f), f);
});

test('8-K items and acceptance time from the submissions JSON; the newest results filing since a date', () => {
  const sub = { filings: { recent: { accessionNumber: ['0000021344-26-000077', '0000021344-26-000070', '0000021344-26-000060'], form: ['8-K', '8-K', '10-Q'],
    items: ['2.02,9.01', '5.02', ''], filingDate: ['2026-11-30', '2026-11-20', '2026-10-28'], acceptanceDateTime: ['2026-11-30T06:55:12.000Z', '2026-11-20T21:00:00.000Z', '2026-10-28T20:10:00.000Z'] } } };
  assert.deepEqual(fromSubmissions(sub, '0000021344-26-000077'), { items: ['2.02', '9.01'], time: '2026-11-30T06:55:12.000Z', date: '2026-11-30', form: '8-K' });
  assert.equal(fromSubmissions(sub, 'nope'), null);
  assert.equal(resultsSince(sub, '2026-11-01').acc, '0000021344-26-000077');
  assert.equal(resultsSince(sub, '2026-10-01').acc, '0000021344-26-000077');   // newest first
  assert.equal(resultsSince({ filings: { recent: { ...sub.filings.recent, items: ['5.02', '5.02', ''] } } }, '2026-11-01'), null);   // 8-Ks without 2.02 only
});

test('CIK filtering: the three watched groups, unwatched and non-results filings dropped, seen and pending skipped, the feed merged over the index', () => {
  const watch = watchSet({ dash: { AAPL: { cik: AAPL }, MSFT: { cik: MSFT }, NOCIK: { error: 'no CIK' } }, own: ['KO', 'BRK.B'], fundCos: { [TM]: {} },
    cikOf: { KO, 'BRK-B': '0001067983' } });
  assert.deepEqual([...watch.keys()].sort(), [KO, AAPL, MSFT, '0001067983', TM].sort());
  assert.deepEqual(watch.get(KO), { cik: KO, dash: [], own: ['KO'], fund: false });
  assert.deepEqual(watch.get('0001067983').own, ['BRK.B']);   // a class share under SEC's dash
  assert.equal(watch.get(TM).fund, true);
  const state = { seen: { '0000320193-26-000101': { date: '2026-11-30' } }, pending: {} };
  const c = candidates([...parseFormIndex(IDX), ...parseCurrentFeed(FEED)], watch, state);
  // Apple's 10-Q already seen; Microsoft's Form 4 is no results form; the 1-A and P&G are not watched
  assert.deepEqual(c.map((x) => `${x.form} ${x.cik}`).sort(), [`6-K ${TM}`, `8-K ${KO}`, `8-K ${MSFT}`].sort());
  const ms = c.find((x) => x.cik === MSFT);
  assert.equal(ms.src, 'feed');
  assert.deepEqual(ms.items, ['2.02', '9.01']);
  assert.equal(ms.time, '2026-11-30T16:05:10-05:00');
  assert.equal(c.find((x) => x.cik === KO).items, undefined);   // index only: its items are read from the submissions
});

test('state: a first run starts 3 days back, pending settles or is retried and given up, old accessions are pruned', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ew-'));
  const s = loadState(join(dir, 'none.json'), '2026-12-01');
  assert.equal(s.lastIndexDay, '2026-11-27');
  assert.equal(loadState(join(dir, 'none.json'), '2026-12-01', '2026-11-20').lastIndexDay, '2026-11-19');
  addPending(s, { cik: AAPL, form: '10-Q', acc: 'A1', date: '2026-11-30', src: 'feed' });
  addPending(s, { cik: KO, form: '8-K', acc: 'K1', date: '2026-11-30', items: ['2.02'], src: 'index' });
  addPending(s, { cik: KO, form: '8-K', acc: 'K0', date: '2026-11-02', items: ['2.02'], src: 'index' });
  assert.equal(s.last[KO].acc, 'K1');   // the newest stays the company's last
  assert.deepEqual(settle(s, { settled: ['K1', 'K0'], retry: ['A1'] }), []);
  assert.deepEqual(Object.keys(s.pending), ['A1']);
  assert.equal(s.pending.A1.tries, 1);
  assert.ok(s.seen.K1);
  let gave = [];
  for (let i = 1; i < MAX_TRIES; i++) gave = settle(s, { retry: ['A1'] });
  assert.equal(gave.length, 1);
  assert.equal(gave[0].acc, 'A1');
  assert.equal(s.seen.A1.gaveUp, true);
  assert.deepEqual(s.pending, {});
  s.seen.OLD = { date: '2026-09-01' };
  prune(s, '2026-12-01');
  assert.ok(!s.seen.OLD && s.seen.K1);
  // a saved state is read back as it was
  writeFileSync(join(dir, 's.json'), JSON.stringify({ ...s, lastIndexDay: '2026-11-30' }));
  const r = loadState(join(dir, 's.json'), '2026-12-01');
  assert.equal(r.lastIndexDay, '2026-11-30');
  assert.ok(r.seen.K1 && r.last[KO]);
});

test('next results dates: the newest saved quote wins (qsnap rows and azq documents); due and overdue', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ew-'));
  mkdirSync(join(dir, 'qsnap')); mkdirSync(join(dir, 'azq'));
  const sec = (d) => Date.parse(`${d}T21:00:00Z`) / 1000;
  writeFileSync(join(dir, 'qsnap', 'b00.json'), JSON.stringify({ rows: { NASDAQ_AAPL: { sym: 'NASDAQ:AAPL', at: 100, row: { earnings_release_next_date: sec('2026-10-30') } },
    NYSE_KO: { sym: 'NYSE:KO', at: 100, row: { earnings_release_next_date: null } } } }));
  writeFileSync(join(dir, 'azq', '2026-11-29-01.json'), JSON.stringify({ at: 200, rows: { 'NASDAQ:AAPL': { close: 1, earnings_release_next_date: sec('2027-01-28') }, 'NYSE:KO': { close: 1, earnings_release_next_date: sec('2026-12-01') } } }));
  const d = nextDates(dir);
  assert.equal(d['NASDAQ:AAPL'].d, sec('2027-01-28'));
  assert.equal(d['NYSE:KO'].d, sec('2026-12-01'));
  const now = Date.parse('2026-12-01T12:00:00Z');
  const next = { [AAPL]: { t: 'AAPL', d: sec('2027-01-28') }, [KO]: { t: 'KO', d: sec('2026-12-01') }, [MSFT]: { t: 'MSFT', d: sec('2026-11-20') },
    [XOM]: { t: 'XOM', d: sec('2026-11-21') }, [TM]: { t: 'TM', d: sec('2026-08-01') } };
  const r = dueReport(next, { [XOM]: { date: '2026-11-21' } }, now);
  assert.deepEqual(r.due.map((x) => x.t), ['KO']);
  assert.deepEqual(r.overdue.map((x) => [x.t, x.daysLate]), [['MSFT', 11]]);   // XOM filed; TM's date is a stale quote
});

test('merge: only the refreshed company changes; key order alone is no change; a company newly without numbers keeps its entry', () => {
  const old = { cik: AAPL, sic: '3571', period: { start: '2026-06-28', end: '2026-09-26', filed: '2026-11-03' }, revenue: 100, debt: 50 };
  const fresh = { cik: AAPL, sic: '3571', period: { start: '2026-09-27', end: '2026-12-26', filed: '2027-01-30' }, revenue: 120, debt: 55 };
  const ko = { cik: KO, sic: '2080', period: { end: '2026-09-30', filed: '2026-10-25' }, revenue: 10 };
  const stocks = { AAPL: old, KO: ko };
  const pageIn = (t, f) => ({ in: { cik: f.cik, period: f.period, revenue: f.revenue }, avg: null });
  const secxRows = new Map([['TM', { t: 'TM', in: { cik: TM, revenue: 1 } }]]);
  const fundCos = { [XOM]: { cik: XOM, revenue: 7 } };
  const c = { cik: AAPL, ticker: 'AAPL', dash: ['AAPL'], own: [], fund: false, filings: [] };
  const m = mergeCompany(c, fresh, { stocks, fundCos, secxRows }, pageIn);
  assert.deepEqual(m.changed, { dash: ['AAPL'], own: [], fund: false });
  assert.equal(stocks.AAPL, fresh);
  assert.equal(stocks.KO, ko);                        // the other company untouched
  assert.equal(secxRows.get('TM').in.revenue, 1);
  // the same numbers with the keys in another order: unchanged
  const again = mergeCompany(c, JSON.parse(canon(fresh)), { stocks, fundCos, secxRows }, pageIn);
  assert.deepEqual(again.changed.dash, []);
  // a refused fetch reads as no numbers: the old entry stays, the filing is retried
  const bad = mergeCompany(c, { cik: AAPL, error: 'no XBRL facts', sic: null }, { stocks, fundCos, secxRows }, pageIn);
  assert.match(bad.kept, /AAPL/);
  assert.equal(stocks.AAPL, fresh);
  // his list and a fund's held company
  const own = mergeCompany({ cik: TM, ticker: 'TM', dash: [], own: ['TM'], fund: false }, { cik: TM, revenue: 2 }, { stocks, fundCos, secxRows }, pageIn);
  assert.deepEqual(own.changed.own, ['TM']);
  assert.equal(secxRows.get('TM').in.revenue, 2);
  const fund = mergeCompany({ cik: XOM, ticker: 'XOM', dash: [], own: [], fund: true }, { cik: XOM, revenue: 8 }, { stocks, fundCos, secxRows }, pageIn);
  assert.equal(fund.changed.fund, true);
  assert.equal(fundCos[XOM].revenue, 8);
});

test('settling: a 10-Q waits until the quarter in use was filed on or after it; an 8-K 2.02 settles at once; a kept company retries', () => {
  const c = { filings: [{ form: '10-Q', acc: 'Q', date: '2026-11-30' }, { form: '8-K', acc: 'E', date: '2026-11-30' }, { form: '6-K', acc: 'S', date: '2026-11-30' }] };
  assert.deepEqual(settleFilings(c, { period: { filed: '2026-10-30' } }, false), { settled: ['E', 'S'], retry: ['Q'] });
  assert.deepEqual(settleFilings(c, { period: { filed: '2026-11-30' } }, false), { settled: ['Q', 'E', 'S'], retry: [] });
  assert.deepEqual(settleFilings(c, { period: { filed: '2026-11-30' } }, true), { settled: [], retry: ['Q', 'E', 'S'] });
});

test('secx documents: only the bucket of the changed stock is rewritten, a new stock joins its bucket, the others are byte for byte the same', () => {
  const stocks = { AAPL: { cik: AAPL, revenue: 1 }, KO: { cik: KO, revenue: 2 }, TM: { cik: TM, revenue: 3 }, 'BRK.B': { cik: '0001067983', revenue: 4 } };
  const docs = secxDocs(stocks, { KO: { a: 60 } }, 1);
  const dir = mkdtempSync(join(tmpdir(), 'ew-'));
  mkdirSync(join(dir, 'secx'));
  docs.forEach((d, i) => writeFileSync(join(dir, 'secx', `b${i}.json`), canon(d)));   // as the export writes them: keys sorted
  const { docs: old, rows } = readSecx(dir);
  assert.equal(rows.size, 4);
  assert.deepEqual(rows.get('KO').avg, { a: 60 });
  assert.deepEqual(secxChanges(old, rows, 2).changed, []);   // nothing changed: nothing written
  rows.set('KO', { t: 'KO', in: { cik: KO, revenue: 9 }, avg: { a: 60 } });
  const r = secxChanges(old, rows, 2);
  const bucketOf = (t) => r.docs.findIndex((d) => Object.values(d.rows).some((x) => x.t === t));
  assert.deepEqual(r.changed, [bucketOf('KO')]);
  for (const t of ['AAPL', 'TM', 'BRK.B']) if (bucketOf(t) !== bucketOf('KO')) assert.equal(canon(r.docs[bucketOf(t)].rows), canon(old[bucketOf(t)].rows));
  rows.set('MSFT', { t: 'MSFT', in: { cik: MSFT, revenue: 5 } });
  const r2 = secxChanges(old, rows, 3);
  assert.ok(r2.changed.includes(r2.docs.findIndex((d) => Object.values(d.rows).some((x) => x.t === 'MSFT'))));
  assert.equal(r2.docs.reduce((n, d) => n + Object.keys(d.rows).length, 0), 5);   // no stock lost
});

test('a filing the site already holds is not queued for the site again while it waits in pending', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-')), acc = '0000320193-26-000001';
  mkdirSync(`${dir}/stocks`);
  writeFileSync(`${dir}/index.json`, JSON.stringify({ 'NASDAQ:AAPL': { type: 'domestic' } }));
  writeFileSync(`${dir}/stocks/NASDAQ_AAPL.json`, JSON.stringify({ src: { filings: [{ accn: acc }] } }));
  const state = loadState(join(dir, 'none.json'), '2026-12-06'), syms = { 320193: ['NASDAQ:AAPL'] };
  state.pending[acc] = { cik: 320193, form: '10-Q', date: '2026-12-01' };
  siteAdd(state, state.pending, syms);
  assert.ok(state.site[acc]);
  assert.deepEqual(siteCheck(state, dir, '2026-12-06').held, [acc]);
  siteAdd(state, state.pending, syms);   // the next run: still pending (company facts lag), already on the site
  assert.equal(state.site[acc], undefined);
});

test('watch (POST-HOC 2026-12-07): a refreshed stock of the private list keeps its quarter average from secx/qp (the watch read only the public file and dropped it)', () => {
  const d = mkdtempSync(join(tmpdir(), 'wqp-'));
  mkdirSync(join(d, 'secx'), { recursive: true });
  const period = { start: '2026-07-01', end: '2026-09-30' };
  writeFileSync(join(d, 'secx/qp.json'), JSON.stringify({ data: { prices: { ZZQP: { ...period, avg: 7, n: 64 } } } }));
  const p = pageInFor(d)('ZZQP', { cik: '0000000001', period, revenue: 5 });
  assert.deepEqual(p.avg, { a: 7, n: 64, s: period.start, e: period.end });
  assert.equal(p.in.revenue, 5);
  assert.equal(pageInFor(d)('ZZQP', { cik: '0000000001', period: { start: '2026-10-01', end: '2026-12-31' } }).avg, null);   // another quarter: no average
});
