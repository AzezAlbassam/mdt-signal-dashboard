// Shariah inputs of foreign filers from their 6-K exhibits (scripts/sec/foreign-shariah.js): public fixtures slimmed from
// TSMC's, STMicro's, UMC's, SK hynix's and ASML's Q3 2026 6-Ks (sources at the top of each file), and the hand-read
// golden figures of test/fixtures/sec-foreign/golden-shariah.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extract, adsRatio } from '../scripts/sec/foreign.js';
import { bsKind, balanceSheets, readBalance, statedCcy, epsAdsRatio, fxRates, asUsGaapUsd, reportingCcy, foreignInputs } from '../scripts/sec/foreign-shariah.js';
import { onUsSecurity, newErrors } from '../scripts/shariah/sec-lib.js';
import { screenStock } from '../engine/shariah.js';

const fx = (f) => readFileSync(new URL(`./fixtures/sec-foreign/${f}`, import.meta.url), 'utf8');
const golden = JSON.parse(fx('golden-shariah.json')).companies;
const bal = (file, end) => { const b = balanceSheets(fx(file))[end]; assert.ok(b, `${file}: no balance sheet at ${end}`); return readBalance(b); };
const pick = (facts, c, months, end) => facts.find((x) => x.concept === c && x.months === months && x.end === end)?.value;

test('bsKind: borrowings, leases, surely-not-debt and the rest, on their side of the statement', () => {
  assert.equal(bsKind('Long-term liabilities - current portion (Notes 17, 18 and 29)'), 'debt');
  assert.equal(bsKind('Bonds payable (Notes 17 and 29)'), 'debt');
  assert.equal(bsKind('Short-term loans'), 'debt');
  assert.equal(bsKind('Convertible senior notes, net'), 'debt');
  assert.equal(bsKind('Borrowings'), 'debt');
  assert.equal(bsKind('Lease liabilities, noncurrent'), 'lease');
  assert.equal(bsKind('Operating lease long-term liabilities'), 'lease');
  assert.equal(bsKind('Accounts payable'), 'nondebt');
  assert.equal(bsKind('Contract liabilities, current'), 'nondebt');
  assert.equal(bsKind('Income tax payable (Note 4)'), 'nondebt');
  // not sure either way: in the high reading only
  assert.equal(bsKind('Other payables and accrued liabilities'), null);
  assert.equal(bsKind('Notes payable'), null);
  assert.equal(bsKind('Current liabilities'), null); // ASML's lump
  assert.equal(bsKind('Guarantee deposits'), null);
  // assets
  assert.equal(bsKind('Cash and cash equivalents (Note 6)', '', 'assets'), 'cash');
  assert.equal(bsKind('Financial assets at amortized cost (Note 9)', '', 'assets'), 'invest');
  assert.equal(bsKind('Short-term Financial Instruments', '', 'assets'), 'invest');
  assert.equal(bsKind('Investments accounted for using equity method (Note 13)', '', 'assets'), 'plain');
  assert.equal(bsKind('Loans receivable', '', 'assets'), 'plain');
  assert.equal(bsKind('Bonds', '', 'assets'), 'invest'); // a bond held is an investment, not a borrowing
  // totals
  assert.equal(bsKind('Total liabilities'), 'tl');
  assert.equal(bsKind("Total liabilities and shareholders' equity"), 'tle');
  assert.equal(bsKind('Equity attributable to shareholders of the parent'), 'eqp');
  assert.equal(bsKind("Total parent company stockholders' equity"), 'eqp');
  assert.equal(bsKind('Total equity'), 'eq');
  assert.equal(statedCcy('(In Thousands of New Taiwan Dollars)'), 'TWD');
  assert.equal(statedCcy('(Unit: in millions of Won)'), 'KRW');
  assert.equal(statedCcy('(Unaudited, €, in millions)'), 'EUR');
});

test('TSMC Q3 2026: debt is the borrowing rows, the high reading total liabilities less leases and sure non-debt', () => {
  const g = golden.TSM, b = bal('tsm-2026q3-balance.htm', '2026-09-30');
  assert.equal(b.debt, g.debt.value); // current portion + bonds payable + long-term bank loans
  assert.equal(b.leases, g.leases.value);
  assert.equal(b.tl, g.totalLiabilities.value);
  assert.equal(b.bookEquity, g.bookEquity.value);
  assert.equal(b.cash, g.cash.value);
  assert.ok(b.debtHigh > b.debt && b.debtHigh < b.tl - b.leases);
  assert.deepEqual(b.checks, { liabilities: 'ok', debtWithin: 'ok' }); // (its grand total reads 'TOTAL': no balance check)
  // the interest income note sits beside the statements
  assert.equal(pick(extract(fx('tsm-2026q3-balance.htm'), { ccy: 'TWD' }).facts, 'interest_income', 3, '2026-09-30'), undefined); // (a note's total row has no label)
  assert.equal(pick(extract(fx('tsm-2026q3-statements.htm'), { ccy: 'TWD' }).facts, 'interest_income', 3, '2026-09-30'), g.interestIncome.value);
});

test('STMicro Q3 2026 release: the revenue total over its parts, interest income, equity on the table that continues the balance sheet', () => {
  const g = golden.STM, { facts } = extract(fx('stm-q3-2026-release.htm'), { ccy: 'USD' });
  assert.equal(pick(facts, 'revenue', 3, '2026-09-26'), g.revenue.value); // NET REVENUES 3,757, not Net sales 3,748
  assert.equal(pick(facts, 'interest_income', 3, '2026-09-26'), g.interestIncome.value);
  assert.equal(pick(facts, 'shares_diluted', 3, '2026-09-26'), 931.7e6);
  const b = bal('stm-q3-2026-release.htm', '2026-09-26');
  assert.equal(b.debt, g.debt.value); // short-term debt + long-term debt
  assert.equal(b.bookEquity, g.bookEquity.value); // from the next table, which has no header of its own
  assert.equal(b.tl, g.totalLiabilities.value);
  assert.equal(b.leases, 0); // STMicro does not show its leases apart: they are in the high reading
  assert.ok(b.debtHigh >= b.debt);
});

test('UMC Q3 2026: a title row across the table heads no column (three-month and nine-month figures kept apart)', () => {
  const g = golden.UMC, { facts } = extract(fx('umc-2026q3-statements.htm'), { ccy: 'TWD' });
  assert.equal(pick(facts, 'revenue', 3, '2026-09-30'), g.revenue.value);
  assert.equal(pick(facts, 'revenue', 9, '2026-09-30'), 204009681e3);
  assert.equal(pick(facts, 'interest_income', 3, '2026-09-30'), g.interestIncome.value);
  const b = bal('umc-2026q3-statements.htm', '2026-09-30');
  assert.equal(b.debt, g.debt.value);
  assert.equal(b.leases, g.leases.value);
  assert.equal(b.tl, g.totalLiabilities.value);
  // and the earlier dates of the same table stay on their own dates
  assert.equal(bal('umc-2026q3-statements.htm', '2025-12-31').tl, 199140569e3);
});

test('SK hynix Q3 2026: the detailed statement wins over a summary of lumps; KRW; interest from its note; one-tenth ADS', () => {
  const g = golden.SKHY, bs = balanceSheets(fx('skhy-2026q3-statements.htm'));
  assert.equal(bs['2026-09-30'].ccy, 'KRW');
  const b = readBalance(bs['2026-09-30']);
  assert.equal(b.debt, g.debt.value); // the two Borrowings rows
  assert.equal(b.leases, g.leases.value);
  assert.equal(b.tl, g.totalLiabilities.value);
  assert.equal(b.bookEquity, g.bookEquity.value);
  assert.equal(b.cash, g.cash.value); // the summary's cash row, behind a stray control character
  const { facts } = extract(fx('skhy-2026q3-statements.htm'), { ccy: 'KRW' });
  assert.equal(pick(facts, 'revenue', 3, '2026-09-30'), g.revenue.value);
  assert.equal(pick(facts, 'interest_income', 3, '2026-09-30'), g.interestIncome.value); // the note's date is in its title
  assert.equal(pick(facts, 'shares_basic', 3, '2026-09-30'), 721785638); // 'except for shares': units
  assert.equal(adsRatio('American Depositary Shares, each representing one-tenth of a common share'), 0.1);
});

test('ASML Q3 2026: the balance sheet from the slides\' text layer, the lump of current liabilities in the high reading only', () => {
  const g = golden.ASML, b = bal('asml-q3-2026-statements.htm', '2026-09-27');
  assert.equal(b.debt, g.debt.value);
  assert.equal(b.debtHigh, g.debtHigh.value); // total liabilities less contract liabilities (no lease row)
  assert.equal(b.cash, g.cash.value);
  assert.equal(b.bookEquity, g.bookEquity.value);
  assert.equal(b.tl, g.totalLiabilities.value);
});

test('the ADS ratio from EPS printed per share and per ADS, only near a whole number', () => {
  const t = 'diluted earnings per share of NT$29.43 (US$4.60 per ADR unit) for the third quarter';
  assert.equal(epsAdsRatio(t, 29.43, 1 / 32.0), 5);
  assert.equal(epsAdsRatio(t, 29.43, 1 / 27.0), null); // 4.22: no whole number
  assert.equal(epsAdsRatio('no such sentence', 29.43, 1 / 32), null);
  // ASE prints basic and diluted, each with its ADS figure: the pair printed together is used, not the diluted EPS
  assert.equal(epsAdsRatio('Basic earnings per share for the quarter were NT$6.13 (or US$0.384 per ADS), compared to NT$2.50', 5.84, 0.031256), 2);
});

test('fxRates: dollars per unit for both H.10 quotings, closing and average; a series that does not load stops the run', () => {
  const csv = { DEXTAUS: 'observation_date,DEXTAUS\n2026-09-29,32.00\n2026-09-30,31.00\n', DEXUSEU: 'observation_date,DEXUSEU\n2026-09-30,1.10\n2026-10-01,.\n' };
  const f = fxRates((u) => csv[new URL(u).searchParams.get('id')] ?? '');
  assert.equal(f.close('TWD', '2026-09-30'), 1 / 31);
  assert.equal(f.close('TWD', '2026-10-05'), 1 / 31); // the last rate within a week
  assert.equal(f.close('TWD', '2026-10-09'), null);
  assert.equal(f.close('EUR', '2026-10-01'), 1.1);
  assert.equal(f.close('USD', '2026-10-01'), 1);
  assert.equal(f.avg('TWD', '2026-09-01', '2026-09-30'), null); // fewer than 20 rates
  assert.equal(f.close('XYZ', '2026-09-30'), null);
  assert.throws(() => f.rate('KRW', '2026-09-30'), /did not load/);
});

test('asUsGaapUsd: 6-K and 20-F facts under 10-Q and 10-K names, the reporting currency in dollars at IAS 21 rates', () => {
  const cf = { facts: { 'us-gaap': {
    Revenues: { units: { EUR: [{ start: '2026-07-01', end: '2026-09-30', val: 100, form: '6-K' }], USD: [{ start: '2026-07-01', end: '2026-09-30', val: 999, form: '6-K' }] } },
    LongTermDebt: { units: { EUR: [{ end: '2026-09-30', val: 50, form: '20-F' }] } } } } };
  const r = { close: () => 1.2, avg: () => 1.1 };
  const u = asUsGaapUsd(cf, 'EUR', r);
  assert.deepEqual(u.facts['us-gaap'].Revenues.units.USD.map((x) => [x.form, +x.val.toFixed(6)]), [['10-Q', 110]]); // (the convenience USD fact dropped)
  assert.deepEqual(u.facts['us-gaap'].LongTermDebt.units.USD.map((x) => [x.form, x.val]), [['10-K', 60]]);
  assert.equal(reportingCcy({ facts: { 'ifrs-full': { Revenue: { units: { TWD: [{ form: '20-F', filed: '2026-04-16' }, { form: '20-F', filed: '2026-04-16' }], USD: [{ form: '20-F', filed: '2026-04-16' }] } } } } }), 'TWD');
  // the latest annual report decides (Nebius: roubles until it moved to dollars)
  assert.equal(reportingCcy({ facts: { 'us-gaap': { Revenues: { units: { RUB: [1, 2, 3].map(() => ({ form: '20-F', filed: '2023-04-01' })), USD: [{ form: '20-F', filed: '2026-04-01' }] } } } } }), 'USD');
  assert.equal(reportingCcy({ facts: { dei: { X: { units: { USD: [{ form: '6-K' }] } } } } }), null); // (no annual report yet)
});

// One company end to end from a fake SEC: its submissions, one 6-K with the STMicro release, no XBRL; a 20-F cover naming
// plain shares, so one share per US security.
function fakeSec(docs, { cover = 'Title of 12(b) Security Common shares Trading Symbol X', eightA = null } = {}) {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const sub = { sic: '3674', sicDescription: 'Semiconductors', fiscalYearEnd: '1231', name: 'Test NV', filings: { recent: {
    form: ['6-K', '20-F', ...(eightA ? ['8-A12B'] : [])], filingDate: ['2026-10-29', '2026-02-26', '2026-01-05'], reportDate: ['', '2025-12-31', ''],
    accessionNumber: ['0000000001-26-000001', '0000000001-26-000002', '0000000001-26-000003'], size: [900000, 900000, 9000], primaryDocument: ['a.htm', 'b.htm', 'c.htm'] } } };
  const files = { [`${base}000000000126000001/index.json`]: JSON.stringify({ directory: { item: Object.keys(docs).map((name) => ({ name, size: 1000 })) } }),
    [`${base}000000000126000002/R1.htm`]: `<p>${cover}</p>`, [`${base}000000000126000002/b.htm`]: '<p>Annual report</p>', // (C1, POST-HOC 2026-12-08: a listed document that does not load is an error now)
    ...(eightA ? { [`${base}000000000126000003/c.htm`]: `<p>${eightA}</p>` } : {}) };
  for (const [n, h] of Object.entries(docs)) files[`${base}000000000126000001/${n}`] = h;
  return { sub, get: (u, json = true) => (files[u] == null ? null : json ? JSON.parse(files[u]) : files[u]) };
}
const usdOnly = { close: (c) => (c === 'USD' ? 1 : null), avg: (c) => (c === 'USD' ? 1 : null), rate: () => null };

test('foreignInputs: STMicro\'s quarter in the shape inputsFor returns, every figure with its source, and the screen judges it', () => {
  const { sub, get } = fakeSec({ 'release.htm': fx('stm-q3-2026-release.htm') });
  const r = foreignInputs('0000000001', sub, null, { get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' });
  assert.deepEqual(r.period, { start: '2026-06-28', end: '2026-09-26', form: '6-K', filed: '2026-10-29', derived: false, months: 3, accession: '0000000001-26-000001' });
  assert.equal(r.revenue, 3757e6); assert.equal(r.illicit, 51e6); assert.equal(r.illicitEstimated, false);
  assert.equal(r.debt, 3206e6); assert.equal(r.bookEquity, 17877e6); assert.equal(r.sharesMV, 931.7e6);
  assert.deepEqual(r.fx, { path: '6-K', ccy: 'USD', ads: 1 });
  assert.match(r.foreign.sources.revenue, /release\.htm \| table \d+ \| NET REVENUES \| Three months ended September 26, 2026/);
  assert.equal(r.foreign.sources.debt.length, 2);
  assert.equal(r.foreign.checks.revenueVsCumulative, 'no cumulative pair'); // (the slimmed release keeps the quarter's table only)
  const v = screenStock({ ...r, sic: '3674' }, 40e9, { fail: [], review: [], companies: {} });
  assert.equal(v.state, 'مختلط جائز'); // 3,206 to 5,836 of debt on 40B; interest 1.4% of revenue
});

test('foreignInputs: an ADS the cover names without a ratio gets its ratio from the 8-A12B, else no share count at all', () => {
  const doc = { 'release.htm': fx('stm-q3-2026-release.htm') };
  const ads = 'Title of 12(b) Security American Depositary Shares Trading Symbol X';
  const k = fakeSec(doc, { cover: ads, eightA: 'American Depositary Shares, each representing five common shares' });
  const r = foreignInputs('0000000001', k.sub, null, { get: k.get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' });
  assert.equal(r.fx.ads, 5); assert.equal(r.foreign.adsSource, 'latest 8-A12B'); assert.equal(r.sharesMV, 931.7e6 / 5);
  const n = fakeSec(doc, { cover: ads });
  const s = foreignInputs('0000000001', n.sub, null, { get: n.get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' });
  assert.equal(s.fx.ads, null); assert.equal(s.sharesMV, null); // the page and the funds then lack the market value: unjudged
});

test('foreignInputs: no quarter in the 6-Ks says why; no rate for the currency refuses rather than guess', () => {
  const none = fakeSec({ 'x.htm': '<p>Notice of meeting</p>' });
  assert.match(foreignInputs('0000000001', none.sub, null, { get: none.get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' }).foreignError, /no 6-K results exhibit/);
  const twd = fakeSec({ 'fs.htm': fx('umc-2026q3-statements.htm') });
  assert.match(foreignInputs('0000000001', twd.sub, null, { get: twd.get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' }).foreignError, /no TWD rate/);
});

test('onUsSecurity: a home-market share is 1/k of an ADS; with k unknown no price; one-for-one untouched', () => {
  const c = (ads) => ({ fx: { ads } });
  assert.equal(onUsSecurity(75.81, { isin: 'TW0002330008' }, c(5), 'TSM'), 75.81 * 5);
  assert.equal(onUsSecurity(456.19, { isin: 'US8740391003' }, c(5), 'TSM'), 456.19);
  assert.equal(onUsSecurity(456.19, { ticker: 'TSM' }, c(5), 'TSM'), 456.19);
  assert.equal(onUsSecurity(1223.15, { isin: 'KR7000660001' }, c(0.1), 'SKHY'), 1223.15 * 0.1);
  assert.equal(onUsSecurity(10, { isin: 'KYG017191142' }, c(null), 'BABA'), null);
  assert.equal(onUsSecurity(1650, { isin: 'NL0010273215' }, c(1), 'ASML'), 1650);
  assert.equal(onUsSecurity(50, { isin: 'US0000000000' }, {}, 'X'), 50); // a US filer
});

test('newErrors: a foreign filer that had a 6-K quarter and has none now counts as a fetch failure', () => {
  const prev = { A: { sic: '1', period: {}, fx: { ccy: 'EUR' } }, B: { sic: '1', period: {} } };
  assert.deepEqual(newErrors(prev, { A: { sic: '1', foreignError: 'x' }, B: { sic: '1' } }), ['A (no 6-K quarter: x)']);
});

test('a balance sheet in "€m" columns (Nomad Foods\' layout) and an 8-A12B older than three years gives no ratio', () => {
  const nomad = `<table><tr><td></td><td>As at September 30, 2026</td><td>As at December 31, 2025</td></tr><tr><td></td><td>€m</td><td>€m</td></tr>
<tr><td>Current liabilities</td></tr><tr><td>Trade and other payables</td><td>855.2</td><td>794.9</td></tr><tr><td>Loans and borrowings</td><td>33.9</td><td>32.6</td></tr>
<tr><td>Total current liabilities</td><td>889.1</td><td>827.5</td></tr><tr><td>Non-current liabilities</td></tr><tr><td>Loans and borrowings</td><td>2,279.2</td><td>2,258.6</td></tr>
<tr><td>Employee benefits</td><td>126.0</td><td>138.4</td></tr><tr><td>Total liabilities</td><td>3,294.4</td><td>3,224.5</td></tr><tr><td>Total equity</td><td>2,590.6</td><td>2,496.8</td></tr></table>`;
  const b = readBalance(balanceSheets(nomad)['2026-09-30']);
  assert.equal(b.debt, 2313.1e6); assert.equal(b.bookEquity, 2590.6e6); assert.equal(b.debtHigh, 3294.4e6 - 126.0e6); // ('Trade and other payables' may hold anything: high reading)
  const doc = { 'release.htm': fx('stm-q3-2026-release.htm') };
  const k = fakeSec(doc, { cover: 'Title of 12(b) Security American Depositary Shares', eightA: 'American Depositary Shares, each representing six ordinary shares' });
  k.sub.filings.recent.filingDate[2] = '2010-10-01';
  assert.equal(foreignInputs('0000000001', k.sub, null, { get: k.get, fx: usdOnly, avgYield: () => 5, today: '2026-12-01' }).fx.ads, null);
});

// POST-HOC 2026-12-07: a balance sheet that calls its cash 'Cash at bank' had no cash line, so no interest estimate and
// no verdict (a Danish drug maker's quarterly report)
test('balance sheet: "Cash at bank" is the cash line', () => {
  assert.equal(bsKind('Cash at bank', '', 'assets'), 'cash');
  assert.equal(bsKind('Cash at banks and on hand', '', 'assets'), 'cash');
  assert.equal(bsKind('Cash and cash equivalents', '', 'assets'), 'cash');
  assert.notEqual(bsKind('Bank overdrafts', '', 'assets'), 'cash');
});
