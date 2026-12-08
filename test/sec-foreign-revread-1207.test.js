// POST-HOC 2026-12-07 (plan N3): a foreign filer whose 6-K revenue checks disagree (two documents print different
// figures for the quarter, or the cumulative columns do not add up) is settled by the quarter's revenue read by hand by
// two readers (data/shariah/filing-reads.json), but only when that read equals a figure the reader itself found; any
// other read leaves the error, so a misread document is never replaced by a number from nowhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foreignInputs } from '../scripts/sec/foreign-shariah.js';

// two results exhibits printing the quarter's revenue differently (5,000 vs 5,200), with the balance sheet
const doc = (rev) => `<p>CONDENSED CONSOLIDATED STATEMENT OF OPERATIONS Amounts expressed in thousands of US dollars ("$")</p>
<table><tr><td></td><td>Three Months ended September 30, 2025</td><td>Three Months ended September 30, 2026</td></tr>
<tr><td>Total revenue</td><td>4,000</td><td>${rev}</td></tr><tr><td>Interest income</td><td>10</td><td>20</td></tr><tr><td>Net income</td><td>300</td><td>400</td></tr></table>
<p>CONDENSED CONSOLIDATED BALANCE SHEETS Amounts expressed in thousands of US dollars ("$")</p>
<table><tr><td></td><td>As of December 31, 2025</td><td>As of September 30, 2026</td></tr>
<tr><td>Cash and cash equivalents</td><td>1,000</td><td>1,100</td></tr><tr><td>Total current assets</td><td>3,000</td><td>3,100</td></tr>
<tr><td>Total assets</td><td>9,000</td><td>9,500</td></tr><tr><td>Borrowings</td><td>500</td><td>600</td></tr><tr><td>Accounts payable</td><td>400</td><td>450</td></tr>
<tr><td>Total liabilities</td><td>2,000</td><td>2,100</td></tr><tr><td>Total shareholders' equity</td><td>7,000</td><td>7,400</td></tr>
<tr><td>Total liabilities and shareholders' equity</td><td>9,000</td><td>9,500</td></tr></table>`;
function fake() {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const sub = { sic: '7372', fiscalYearEnd: '1231', name: 'Test Ltd', filings: { recent: { form: ['6-K', '6-K', '20-F'], filingDate: ['2026-11-12', '2026-11-11', '2026-03-01'], reportDate: ['', '', '2025-12-31'],
    accessionNumber: ['0000000001-26-000003', '0000000001-26-000001', '0000000001-26-000002'], size: [900000, 900000, 900000], primaryDocument: ['c.htm', 'a.htm', 'b.htm'] } } };
  const files = {
    [`${base}000000000126000003/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99b.htm', size: 1000 }] } }), [`${base}000000000126000003/ex99b.htm`]: doc('5,200'),
    [`${base}000000000126000001/index.json`]: JSON.stringify({ directory: { item: [{ name: 'ex99.htm', size: 1000 }] } }), [`${base}000000000126000001/ex99.htm`]: doc('5,000'),
    [`${base}000000000126000002/R1.htm`]: '<p>Title of 12(b) Security Class A ordinary shares Trading Symbol X</p>',
    [`${base}000000000126000002/b.htm`]: '<p>Annual report</p>' }; // (C1, POST-HOC 2026-12-08: a listed document that does not load is an error now)
  return { sub, get: (u, json = true) => (files[u] == null ? null : json ? JSON.parse(files[u]) : files[u]) };
}
const usdOnly = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };
const opts = (read) => ({ get: fake().get, fx: usdOnly, avgYield: () => 4, today: '2026-12-01', read });
const rd = (v, end = '2026-09-30') => ({ end, revenue: { start: '2026-07-01', end, v, where: 'hand read, statement of operations' } });

test('without a read the disagreeing documents leave the quarter unread', () => {
  const r = foreignInputs('0000000001', fake().sub, null, opts(null));
  assert.equal(r.period, undefined);
  assert.match(r.foreignError, /revenue check failed/);
});

test('a hand read equal to one of the printed figures settles the quarter, on that figure', () => {
  for (const v of [5000e3, 5200e3]) {
    const r = foreignInputs('0000000001', fake().sub, null, opts(rd(v)));
    assert.equal(r.period?.end, '2026-09-30', String(v));
    assert.equal(r.revenue, v);
    assert.match(r.foreign.checks.revenueRead, /hand read/);
    assert.equal(r.illicit, 20e3);
  }
});

test('a read of another figure, or of another quarter, settles nothing', () => {
  assert.match(foreignInputs('0000000001', fake().sub, null, opts(rd(5100e3))).foreignError, /revenue check failed/);
  assert.match(foreignInputs('0000000001', fake().sub, null, opts(rd(5000e3, '2026-06-30'))).foreignError, /revenue check failed/);
});

// POST-HOC 2026-12-07 (plan N3): the share count read by hand (two readers) when SEC's data gives none the engine can use
// (every class of ordinary shares, on the basis of the US-listed security: ordinary shares / the ordinary shares one ADS
// represents), dated within 120 days after the quarter's end; a count the data gives is never replaced
test('a hand-read share count fills a missing count only, for the quarter read', async () => {
  const { withReads } = await import('../engine/sec-facts.js');
  const base = { period: { end: '2026-09-30' }, shares: null, sharesMV: null, sharesSource: null };
  const read = { end: '2026-09-30', shares: { v: 300e6, date: '2026-10-31', where: 'cover page' } };
  const r = withReads(base, read);
  assert.equal(r.shares, 300e6); assert.equal(r.sharesMV, 300e6); assert.equal(r.sharesSource, 'read'); assert.equal(r.sharesRead, 'cover page');
  assert.equal(withReads({ ...base, shares: 280e6, sharesMV: 280e6, sharesSource: 'cover' }, read).sharesMV, 280e6);
  assert.equal(withReads(base, { ...read, end: '2026-06-30' }).sharesMV, null);
  assert.equal(withReads(base, { ...read, shares: { ...read.shares, date: '2027-03-01' } }).sharesMV, null); // too late
});


test('a 6-K revenue read never makes a 10-Q-style quarter on the US path (it only settles the foreign reader\'s check)', async () => {
  const { inputsFor } = await import('../scripts/shariah/sec-lib.js');
  const cf = { entityName: 'X', facts: { 'us-gaap': { Assets: { units: { USD: [{ end: '2026-09-30', val: 1, form: '6-K', filed: '2026-11-09' }] } } } } };
  const sub = { sic: '1040', filings: { recent: { form: ['6-K'], filingDate: ['2026-11-09'], reportDate: [''] } } };
  const reads = { '0000000009': { end: '2026-09-30', revenue: { start: '2026-07-01', end: '2026-09-30', form: '6-K', filed: '2026-11-09', v: 5073e6, where: 'hand read' } } };
  const old = process.env.SEC_CACHE; delete process.env.SEC_CACHE;
  try {
    assert.equal(inputsFor('0000000009', (u) => (u.includes('companyfacts') ? cf : sub), () => 5, null, reads).period ?? null, null);
    const us = { '0000000009': { ...reads['0000000009'], revenue: { ...reads['0000000009'].revenue, form: '10-Q' } } };
    assert.equal(inputsFor('0000000009', (u) => (u.includes('companyfacts') ? cf : sub), () => 5, null, us).period?.end, '2026-09-30');
  } finally { if (old != null) process.env.SEC_CACHE = old; }
});

// POST-HOC 2026-12-07 (plan N3): a pre-revenue foreign filer (Adamas One, BTQ) prints revenue 0. The reader refuses a 0 on
// its own (a missed line can read as 0); two readers' hand read of 0 for that quarter lets it be screened on revenue 0,
// as the US path does (any interest income then fails R3)
test('a revenue of 0 is used only when a hand read says 0 for that quarter', () => {
  const zero = () => { const f = fake(); const g = f.get; return { sub: f.sub, get: (u, j) => { const x = g(u, j); return typeof x === 'string' ? x.replace(/5,[02]00/, '0') : x; } }; };
  const o = (read) => ({ ...opts(read), get: zero().get });
  assert.match(foreignInputs('0000000001', zero().sub, null, o(null)).foreignError, /reads 0/);
  assert.match(foreignInputs('0000000001', zero().sub, null, o(rd(5000e3))).foreignError, /reads 0/);
  assert.match(foreignInputs('0000000001', zero().sub, null, o(rd(0, '2026-06-30'))).foreignError, /reads 0/);
  const r = foreignInputs('0000000001', zero().sub, null, o(rd(0)));
  assert.equal(r.period?.end, '2026-09-30');
  assert.equal(r.revenue, 0);
  assert.equal(r.illicit, 20e3);
});

// POST-HOC 2026-12-07 (plan N3): a pre-revenue foreign filer whose statement of operations has no revenue line at all
// (NexGen, Vizsla, Critical Metals) had no quarter. The same two readers' hand read of 0 for a quarter whose balance sheet
// the 6-K prints gives it that quarter on revenue 0; without the read, or for a quarter the 6-K does not print, nothing
test('a 6-K with no revenue line gets its quarter only from a hand read of 0 for a quarter it prints', () => {
  const noLine = () => { const f = fake(); const g = f.get; return { sub: f.sub, get: (u, j) => { const x = g(u, j); return typeof x === 'string' ? x.replace(/<tr><td>Total revenue<\/td>.*?<\/tr>/, '') : x; } }; };
  const o = (read) => ({ ...opts(read), get: noLine().get });
  assert.match(foreignInputs('0000000001', noLine().sub, null, o(null)).foreignError, /no quarterly or half-year revenue/);
  assert.match(foreignInputs('0000000001', noLine().sub, null, o(rd(0, '2026-06-30'))).foreignError, /no quarterly or half-year revenue/);
  assert.match(foreignInputs('0000000001', noLine().sub, null, o(rd(-5e3))).foreignError, /no quarterly or half-year revenue/);
  const r = foreignInputs('0000000001', noLine().sub, null, o(rd(0)));
  assert.equal(r.period?.end, '2026-09-30');
  assert.equal(r.revenue, 0);
  assert.equal(r.illicit, 20e3);
  assert.match(r.foreign.checks.revenueSources, /^no revenue line printed: two readers' hand read of 0$/);
});

// POST-HOC 2026-12-07 (plan N3): the shareholders' equity read by hand (two readers) at the quarter's end, where SEC's data
// gives none (the debt ratio's denominator is the larger of market value and book equity); a figure the data gives stays
test('a hand-read book equity fills a missing one only, for the quarter read', async () => {
  const { withReads } = await import('../engine/sec-facts.js');
  const base = { period: { end: '2026-09-30' }, bookEquity: null };
  const read = { end: '2026-09-30', bookEquity: { v: 1.5e9, where: 'balance sheet' } };
  assert.equal(withReads(base, read).bookEquity, 1.5e9);
  assert.equal(withReads(base, read).bookEquityRead, 'balance sheet');
  assert.equal(withReads({ ...base, bookEquity: 1.2e9 }, read).bookEquity, 1.2e9);
  assert.equal(withReads(base, { ...read, end: '2026-06-30' }).bookEquity, null);
  assert.equal(withReads(base, { ...read, bookEquity: { v: -3e8, where: 'deficit' } }).bookEquity, -3e8); // a deficit is a figure too
});

// POST-HOC 2026-12-07 (the owner's decision, plan N3): a statement with revenue lines but no total line (an exchange's IFRS
// statement: 'Digital assets sales' and 'Other revenues') is judged on its total revenue, the sum of its revenue lines,
// read by two readers for a quarter whose balance sheet the 6-K prints; not for another quarter
test('a 6-K with no total revenue line gets its quarter from a hand read of the total for a quarter it prints', () => {
  const noLine = () => { const f = fake(); const g = f.get; return { sub: f.sub, get: (u, j) => { const x = g(u, j); return typeof x === 'string' ? x.replace(/<tr><td>Total revenue<\/td>.*?<\/tr>/, '') : x; } }; };
  const o = (read) => ({ ...opts(read), get: noLine().get });
  const r = foreignInputs('0000000001', noLine().sub, null, o(rd(5000e3)));
  assert.equal(r.period?.end, '2026-09-30');
  assert.equal(r.revenue, 5000e3);
  assert.equal(r.illicit, 20e3);
  assert.equal(r.foreign.checks.revenueSources, "no total revenue line printed: two readers' hand read of 5000000");
  assert.match(foreignInputs('0000000001', noLine().sub, null, o(rd(5000e3, '2026-06-30'))).foreignError, /no quarterly or half-year revenue/);
  // the period is the filing the readers read, not a later 6-K printing a balance sheet at the same date
  const a = foreignInputs('0000000001', noLine().sub, null, o({ ...rd(5000e3), acc: '0000000001-26-000001' }));
  assert.deepEqual([a.period?.accession, a.period?.filed], ['0000000001-26-000001', '2026-11-11']);
});
