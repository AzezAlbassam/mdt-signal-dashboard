// The foreign filers' reader, second round of POST-HOC fixes (2026-12-01/02), after the run that put 27 of the 105 on the
// site: each test is built from lines quoted from the filings named (public companies' SEC filings) or from synthetic data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { adsRatio, adsFromAnnual } from '../scripts/sec/foreign.js';
import { adsFor } from '../scripts/sec/foreign-shariah.js';

test('ADS ratio: the wordings of the 20-F covers that were missed (Daqo, Himax, Vista, SK Telecom, Petrobras, Vale)', () => {
  assert.equal(adsRatio('American depositary shares, each representing5 ordinary shares Ordinary shares, par value'), 5); // Daqo 20-F 2025, 12(b)
  assert.equal(adsRatio('“ADSs” refers to our American depositary shares, each of which represents two ordinary shares;'), 2); // Himax 20-F 2025
  assert.equal(adsRatio('American Depositary Shares, each representing 1 series A share, with no par value'), 1); // Vista 20-F 2025
  assert.equal(adsRatio('American Depositary Shares , each representing five-ninths of one share of Common Stock'), 5 / 9); // SK Telecom 20-F 2025
  assert.equal(adsRatio('Petrobras American Depositary Shares, or ADSs (evidenced by American Depositary Receipts, or ADRs), each representing two Common Shares'), 2);
  assert.equal(adsRatio('American Depositary Shares (evidenced by American Depositary Receipts), each representing one common share of Vale'), 1);
  assert.equal(adsRatio('104,078,642 ADSs, representing 208,157,284 common shares, were held of record by Cede & Co'), null); // a holding, not a ratio
  assert.equal(adsRatio('Earnings per ADS (4 ordinary shares equals 1 ADS)'), 4); // (unchanged)
});

test('adsFromAnnual: the 12(b) table first, else present-tense statements that all agree; changes of ratio are not read', () => {
  const himax = 'Unless otherwise indicated, “ADSs” refers to our American depositary shares, each of which represents two ordinary shares; “ADRs” refers to the receipts. '
    + 'In connection with the above changes, we also changed our ADS ratio effective August 10, 2009 from one ADS representing one ordinary share to one ADS representing two ordinary shares. '
    + 'The fair value was based on the market price of ADS (one ADS represents two ordinary shares) underlying the RSUs.';
  assert.equal(adsFromAnnual(himax).k, 2);
  const bp = 'Section 12(b) of the Act: Title of each class American Depositary Shares Ordinary shares Section 12(g) of the Act: None. Each ADS represents six ordinary shares. '
    + 'a One ADS represents six 25 cent ordinary shares.';
  assert.equal(adsFromAnnual(bp).k, 6);
  const dq = 'Section 12(b) of the Act: Title of Each Class American depositary shares, each representing 5 ordinary shares Ordinary shares, par value US$0.0001 Section 12(g) of the Act: None. '
    + 'On December 21, 2012, we effected a change of the ADS to ordinary share ratio from one ADS representing five ordinary shares to one ADS representing 25 ordinary shares.';
  assert.deepEqual([adsFromAnnual(dq).k, /^20-F cover, Section 12\(b\)/.test(adsFromAnnual(dq).quote)], [5, true]);
  assert.equal(adsFromAnnual('Each ADS represents two ordinary shares. Our ADSs, each representing three ordinary shares, trade on the NYSE.'), null); // two that disagree
  assert.equal(adsFromAnnual('Our ADSs listed on the NYSE each represented 10 preferred shares.'), null); // the past
});

function fake({ cover, annualDoc = null, eightA = null, annual = true }) {
  const base = 'https://www.sec.gov/Archives/edgar/data/1/';
  const sub = { filings: { recent: { form: [...(annual ? ['20-F'] : []), ...(eightA ? ['8-A12B'] : [])], filingDate: [...(annual ? ['2026-03-01'] : []), ...(eightA ? ['2026-07-01'] : [])],
    accessionNumber: [...(annual ? ['0000000001-26-000002'] : []), ...(eightA ? ['0000000001-26-000003'] : [])], primaryDocument: [...(annual ? ['b.htm'] : []), ...(eightA ? ['c.htm'] : [])], reportDate: ['2025-12-31', ''] } } };
  const files = { [`${base}000000000126000002/R1.htm`]: cover, ...(annualDoc ? { [`${base}000000000126000002/b.htm`]: annualDoc } : {}), ...(eightA ? { [`${base}000000000126000003/c.htm`]: eightA } : {}) };
  return [sub, (u) => files[u] ?? null];
}

test('adsFor: the 20-F document where the cover names the ADS without a ratio; an IPO with ordinary shares only is 1', () => {
  const [sub, get] = fake({ cover: '<p>Title of 12(b) Security American Depositary Shares Trading Symbol BP</p>', annualDoc: '<p>Each ADS represents six ordinary shares.</p>' });
  const r = adsFor('0000000001', sub, get, '2026-12-01')();
  assert.equal(r.k, 6); assert.match(r.src, /^20-F: Each ADS represents six ordinary shares/);
  const [s2, g2] = fake({ cover: '<p>Title of 12(b) Security American Depositary Shares</p>' });
  assert.equal(adsFor('0000000001', s2, g2, '2026-12-01')().k, null); // nothing states it: no figures
  const ipo = '<p>Securities to be registered pursuant to Section 12(b) of the Act: Title of each class to be so registered Name of each exchange on which each class is to be registered Ordinary shares, no par value The Nasdaq Stock Market LLC</p>';
  const [s3, g3] = fake({ cover: '', annual: false, eightA: ipo }); // Bending Spoons' 8-A12B of 1 July 2026
  assert.deepEqual(adsFor('0000000001', s3, g3, '2026-12-01')(), { k: 1, src: 'latest 8-A12B: ordinary shares registered, no depositary share named (no annual report yet)' });
  const [s4, g4] = fake({ cover: '', annual: false, eightA: ipo.replace('Ordinary shares, no par value', 'American Depositary Shares') });
  assert.equal(adsFor('0000000001', s4, g4, '2026-12-01')().k, null);
});

// POST-HOC 2026-12-08 (C1): a document adsFor asks for and does not get is an error, never a reading. The cover and the
// annual report's document both failing read as 'cover: shares, no ADS named', ratio 1, the answer of a cover that
// really names no ADS
test('adsFor: a document that did not load is an error, never a ratio of 1', () => {
  const plain = '<p>Title of each class: Common Shares, no par value. Name of each exchange: New York Stock Exchange</p>';
  const says1 = { k: 1, src: 'cover: shares, no ADS named' };
  // (every document loads: the cover names plain shares and the annual report's document states no ratio)
  const [s0, g0] = fake({ cover: plain, annualDoc: '<p>Our common shares trade in New York.</p>' });
  assert.deepEqual(adsFor('0000000001', s0, g0, '2026-12-01')(), says1);
  const failed = (r, what) => { assert.equal(r.k, null, what); assert.match(r.error ?? '', /did not load/, what); };
  // neither loads
  const [s1, g1] = fake({ cover: null });
  failed(adsFor('0000000001', s1, g1, '2026-12-01')(), 'cover and document');
  // the cover loads and names plain shares, the annual report's document (listed in the submissions) does not load
  const [s2, g2] = fake({ cover: plain });
  failed(adsFor('0000000001', s2, g2, '2026-12-01')(), 'document');
  // the document loads and states no ratio, the cover does not load: nothing read says "no ADS"
  const [s3, g3] = fake({ cover: null, annualDoc: '<p>Our common shares trade in New York.</p>' });
  failed(adsFor('0000000001', s3, g3, '2026-12-01')(), 'cover');
  // ...unless the filing has no such page: its index loads and lists no R1.htm (a report without rendered XBRL pages)
  const idx = 'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/index.json', withIdx = (names) => (u) => (u === idx ? { directory: { item: names.map((name) => ({ name })) } } : g3(u));
  assert.deepEqual(adsFor('0000000001', s3, withIdx(['b.htm']), '2026-12-01')(), says1);
  failed(adsFor('0000000001', s3, withIdx(['b.htm', 'R1.htm']), '2026-12-01')(), 'cover listed in the index');
  // a listed 8-A12B that does not load, with no annual report yet
  const [s4, g4] = fake({ cover: null, annual: false, eightA: 'x' });
  failed(adsFor('0000000001', s4, () => null, '2026-12-01')(), '8-A12B');
  // a ratio read from a document that did load stands: the 6-K's own text, and the annual document under a lost cover
  assert.deepEqual(adsFor('0000000001', s1, g1, '2026-12-01')([[4, '6-K text']]), { k: 4, src: '6-K text' });
  const [s5, g5] = fake({ cover: null, annualDoc: '<p>Each ADS represents six ordinary shares.</p>' });
  assert.equal(adsFor('0000000001', s5, g5, '2026-12-01')().k, 6);
});

// ---- table reader (foreign.js extract), each from the quoted rows of the filing named ----
import { extract, period, concept } from '../scripts/sec/foreign.js';
import { epsCorroborated, epsChecks } from '../scripts/sec/foreign-statements.js';
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map((c) => (/^@\d:/.test(c) ? `<td colspan="${c[1]}">${c.slice(3)}</td>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</table>`; // ('@3:text': a cell over 3 columns)
const one = (facts, c, m, end) => facts.filter((x) => x.concept === c && x.months === m && x.end === end).map((x) => x.value);

test('a loss printed as a positive amount under a "Net loss" label is negative; the statement in thousands replaces the summary in billions (an electric-car maker Q3 2026 6-K)', () => {
  const summary = tbl('Key Financial Results (in RMB billions, except for percentages)', [['', 'For the Three Months Ended', '', ''], ['', 'September 30, 2026', 'June 30, 2026', '% Change'],
    ['Total revenues', '24.28', '19.74', '23.0'], ['Net loss', '0.87', '1.34', '-35.1'], ['Net loss attributable to ordinary shareholders', '0.87', '1.34', '-35.1']]);
  const statement = tbl('UNAUDITED CONDENSED CONSOLIDATED STATEMENTS OF COMPREHENSIVE LOSS (All amounts in thousands, except for ADS/ordinary share and per ADS/ordinary share data)',
    [['', 'Three Months Ended', ''], ['', 'September 30, 2026', 'June 30, 2026'], ['Total revenues', '24,276,048', '19,743,593'], ['Net loss attributable to ordinary shareholders of Example Inc.', '(867,975)', '(1,337,064)']]);
  const { facts } = extract(summary + statement, { ccy: 'CNY' });
  assert.deepEqual(one(facts, 'revenue', 3, '2026-09-30'), [24276048e3]);
  assert.deepEqual(one(facts, 'net_income', 3, '2026-09-30'), [-0.87e9]); // ('Net loss' alone: only the summary prints it)
  assert.deepEqual(one(facts, 'net_income_common', 3, '2026-06-30'), [-1337064e3]);
  const bracketed = extract(tbl('(in thousands)', [['', 'Three months ended September 30, 2026'], ['Net loss', '(5,800)']]), { ccy: 'USD' }).facts;
  assert.deepEqual(one(bracketed, 'net_income', 3, '2026-09-30'), [-5.8e6]); // (the usual style keeps its sign)
});

test('a "For the nine months ended" row inside a table heads the rows below it (a retailer Q3 2026 revenue table)', () => {
  const rt = tbl('The tables below set forth the revenue information:', [['', '@3:For the three months ended'], ['', 'September 30, 2025', 'September 30, 2026', 'September 30, 2026'], ['', 'RMB', 'RMB', 'US$'],
    ['', '(In millions, except percentage data)', '', ''], ['Net product revenues', '226,092', '233,175', '34,779'], ['Total net revenues', '299,059', '309,593', '46,177'],
    ['@4:For the nine months ended'], ['', 'September 30, 2025', 'September 30, 2026', 'September 30, 2026'], ['Total net revenues', '956,801', '971,688', '144,931']]);
  const { facts } = extract(rt, { ccy: 'CNY' });
  assert.deepEqual(one(facts, 'revenue', 3, '2026-09-30'), [309593e6]); // (it was 971,688: the nine months, a larger "total")
  assert.deepEqual(one(facts, 'revenue', 9, '2026-09-30'), []);
});

test('row names: operating loss per share is not EPS; the dilutive shares added are not the diluted count; ADS counts; "Attributable to:" under a profit line', () => {
  assert.equal(concept('', 'Operating loss per share — diluted'), null); // a drone maker Q3 2026 6-K
  assert.equal(concept('Weighted average number of shares (in thousands)', 'Add: Dilutive impact of common shares related to the RSU plan, PSU plan and LTIP'), null); // a gold miner
  assert.equal(concept('', 'Diluted ADS equivalents'), 'shares_diluted_ads'); // a chip designer Q3 2026 6-K
  assert.equal(concept('', 'Weighted avg. ADS equivalents'), 'shares_basic_ads');
  assert.equal(concept('', 'Weighted average number of ordinary shares used in computing net income per ADS, diluted'), 'shares_diluted');
  const nokiaLike = tbl('(EUR million)', [['', 'Q3\'26'], ['Profit for the period', '156'], ['Attributable to:', ''], ['Equity holders of the parent', '152'], ['Non-controlling interests', '4']]);
  assert.deepEqual(one(extract(nokiaLike, { ccy: 'EUR' }).facts, 'net_income_parent', 3, '2026-09-30'), [152e6]);
});

test('a span of months in the header ("2025 Oct-Dec") is that quarter, not the year of the title (a tanker owner\'s Q4 2025 release)', () => {
  assert.deepEqual(period('2025 Oct-Dec'), { months: 3, end: '2025-12-31', ccy: null });
  assert.deepEqual(period('Jan-Sep 2026'), { months: 9, end: '2026-09-30', ccy: null });
  const fro = tbl('CONDENSED CONSOLIDATED INCOME STATEMENT (in thousands of $) year ended December 31', [['', '2025 Oct-Dec', '2025 Jan-Dec'], ['Profit for the period', '227,932', '379,081'], ['Basic and diluted earnings per share', '1.02', '1.70']]);
  const { facts } = extract(fro, { ccy: 'USD' });
  assert.deepEqual([one(facts, 'eps_diluted', 3, '2025-12-31'), one(facts, 'eps_diluted', 12, '2025-12-31')], [[1.02], [1.7]]);
});

test('a printed EPS off net income / diluted shares stands only when a second print confirms it and no misread explains the gap (a search company Q3 2026)', () => {
  // a search company 6-K of 2026-11 (ex99.1, condensed statements of income): 'Net income attributable to a search company 1,395', 'per ADS -Diluted 4.35',
  // 'per share -Diluted 0.54', 'Weighted average ... -Diluted 2,743' (millions): 1,395 / 2,743 = 0.5086; its 20-F tags the adjusted numerator
  const m = [{ concept: 'eps_diluted', months: 3, end: '2026-09-30', value: 0.54, doc: 'a', agree: 0 }, { concept: 'eps_diluted_ads', months: 3, end: '2026-09-30', value: 4.35, doc: 'a', agree: 0 }];
  assert.match(epsCorroborated({ value: 0.54, end: '2026-09-30' }, 0.5086, m, 8), /per share \(0.54\) and per ADS \(4.35 = 8 x\)/);
  assert.equal(epsCorroborated({ value: 0.54, end: '2026-09-30' }, 0.5086, m.slice(0, 1), 8), null); // one print, nothing confirms it
  assert.equal(epsCorroborated({ value: 0.54, end: '2026-09-30' }, 0.0675, m, 8), null); // 8 times NI / shares: a per-ADS misread
  assert.equal(epsCorroborated({ value: -0.005, end: '2026-09-30' }, 0.017, [{ ...m[0], value: -0.005, agree: 0 }], 1), null); // opposite sign, printed once (POST-HOC 2026-12-02, third round: printed alike in two documents, a near-zero one now stands: test/sec-foreign-round3.test.js)
  const nine = [{ ...m[0], value: 1.62, agree: 1 }, { concept: 'eps_diluted', months: 9, end: '2026-09-30', value: 1.62, doc: 'a', agree: 0 }];
  assert.equal(epsCorroborated({ value: 1.62, end: '2026-09-30' }, 1.4, nine, 1), null); // the nine months' EPS read as the quarter
  const st = { fq: { ends: ['2026-09-30'], series: { eps: [{ value: 0.54, unrounded: 0.5086, end: '2026-09-30', element: '6-K x' }], net_income_common: [{}] } }, fin: { ends: [], series: { eps: [], net_income_common: [] } } };
  const out = epsChecks(st, m, 8).fq.series.eps[0];
  assert.equal(out.value, 0.54); assert.equal(out.unrounded, undefined); assert.match(out.numerator, /kept/);
});

import { checkForeign, arbitrate } from '../scripts/sec/foreign-statements.js';
test('a year with no revenue in the 6-K and none in the 20-F agrees (a biotech: 0 against 0 was refused as NaN times)', () => {
  const st = { fin: { ends: ['2022-12-31'], series: { revenue: [{ value: 0, end: '2022-12-31', start: '2022-01-01' }], net_income: [{ value: null }] } }, fq: { ends: [], series: { revenue: [] } } };
  assert.equal(checkForeign(st, [{ concept: 'revenue', months: 12, end: '2022-12-31', value: 0, doc: 'x' }]).refuse, null);
});

test('arbitrate: of two printed quarters the one equal to nine months less six wins (a payments company Q3 2026: 398,049 against a column-off 755,700)', () => {
  const m = [{ concept: 'revenue', months: 3, end: '2026-09-30', value: 755.7e6, scale: 1e3, doc: 'statements', disagree: [{ value: 398.049e6, doc: 'release', scale: 1e3 }] },
    { concept: 'revenue', months: 9, end: '2026-09-30', value: 1133.575e6, scale: 1e3, doc: 'release', disagree: [] },
    { concept: 'revenue', months: 6, end: '2026-06-30', value: 735.526e6, scale: 1e3, doc: 'q2', disagree: [] }];
  const q = arbitrate(m)[0];
  assert.equal(q.value, 398.049e6); assert.equal(q.doc, 'release'); assert.match(q.arbitrated, /755700000 \(statements\) set aside/);
  const tie = [{ ...m[0], disagree: [{ value: 400e6, doc: 'other', scale: 1e3 }] }, m[1], m[2]];
  assert.equal(arbitrate(tie)[0].value, 755.7e6); // (no candidate passes: unchanged)
});

// ---- half years (synthetic) ----
import { halfGap } from '../scripts/sec/foreign-statements.js';
import { halfTtm, secDocs, secInfo, isHalf } from '../scripts/site/shadow.js';
const halves = (rows) => ({ labels: rows.map((r) => r[0]), ends: rows.map((r) => r[1]), series: {
  revenue: rows.map((r) => ({ value: r[2] })), net_income: rows.map((r) => ({ value: r[3] })), eps: rows.map((r) => ({ value: r[4] })),
  fcf: rows.map((r) => ({ value: r[5] ?? null })), gross_profit: rows.map(() => ({ value: null })), operating_income: rows.map(() => ({ value: null })) } });
const fin = { labels: ['2025'], ends: ['2025-12-31'], series: { revenue: [{ value: 200 }], net_income: [{ value: 20 }], eps: [{ value: 0.2 }], total_debt: [{ value: 50 }], leases: [{ value: 5 }], cash_sti: [{ value: 30 }] } };

test('halfGap: two consecutive halves with net income, EPS and revenue, the newer within 300 days, no split between them', () => {
  const ok = halves([['H1 2025', '2025-06-30', 90, 9, 0.09], ['H2 2025', '2025-12-31', 110, 11, 0.11], ['H1 2026', '2026-06-30', 120, 12, 0.12]]);
  assert.equal(halfGap(ok, fin, '2026-12-01'), null);
  assert.match(halfGap(halves([['H1 2025', '2025-06-30', 90, 9, 0.09], ['H1 2026', '2026-06-30', 120, 12, 0.12]]), fin, '2026-12-01'), /no two consecutive half years up to H1 2026/);
  assert.match(halfGap(halves([['H2 2025', '2025-12-31', 110, 11, null], ['H1 2026', '2026-06-30', 120, 12, 0.12]]), fin, '2026-12-01'), /eps H2 2025/);
  assert.match(halfGap(halves([['H2 2025', '2025-12-31', 110, 11, 0.11], ['H1 2026', '2026-06-30', 120, 12, 2.4]]), fin, '2026-12-01'), /split or a consolidation/); // (100 shares, then 5)
  assert.match(halfGap(ok, fin, '2027-06-01'), /over 300 days ago/);
});

test('shadow.js: a half-year reporter has no quarters on the page; its twelve months are its last two halves, labelled', () => {
  const sec = { sym: 'X', foreign: { freq: 'half-year' }, fh: halves([['H2 2025', '2025-12-31', 110, 11, 0.11, 7], ['H1 2026', '2026-06-30', 120, 12, 0.12, 8]]), fin, fq: { labels: [], ends: [], series: {} } };
  assert.equal(isHalf(sec), true);
  const t = halfTtm(sec);
  assert.deepEqual([t.total_revenue_ttm, t.net_income_ttm, +t.earnings_per_share_diluted_ttm.toFixed(4), t.free_cash_flow_ttm], [230, 23, 0.23, 15]);
  assert.deepEqual(t.secTtm, { from: 'H2 2025', to: 'H1 2026', end: '2026-06-30', halves: true, balanceAt: '2025-12-31' });
  assert.deepEqual([t.total_debt_fq, t.cash_n_short_term_invest_fq, t.net_debt_fq], [55, 30, 25]); // (the fiscal year's balance sheet, the latest before 30 June 2026)
  const { q } = secDocs('X', null, null, sec);
  assert.equal(q.fq, null); // (never quarters made up from halves)
  assert.match(secInfo(sec).why.halves, /half years H2 2025 and H1 2026 added up/);
  const gap = { ...sec, fh: halves([['H1 2025', '2025-06-30', 90, 9, 0.09], ['H1 2026', '2026-06-30', 120, 12, 0.12]]) };
  assert.equal(halfTtm(gap).secTtm, null); assert.match(secInfo(gap).why.ttm, /no two consecutive half years/);
});

import { htmlExtracts } from '../scripts/sec/foreign-statements.js';
test('one EPS printed "basic and diluted": the basic count stands for the diluted one, in that period only', () => {
  const f = (concept, end, value, label) => ({ concept, months: 3, end, value, label, header: 'h', table: 1, doc: 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/a.htm', filed: '2026-11-01', disagree: [] });
  const ex = htmlExtracts([f('eps_diluted', '2026-09-30', 1.02, 'Basic and diluted earnings per share'), f('shares_basic', '2026-09-30', 222.6e6, 'Weighted average number of ordinary shares'),
    f('eps_diluted', '2026-06-30', 0.9, 'Diluted earnings per share'), f('shares_basic', '2026-06-30', 220e6, 'Weighted average number of ordinary shares')]);
  const dil = ex.flatMap((e) => e.facts).filter((x) => x.tag === 'WeightedAverageNumberOfDilutedSharesOutstanding');
  assert.deepEqual(dil.map((x) => [x.end, x.val]), [['2026-09-30', 222.6e6]]);
});
