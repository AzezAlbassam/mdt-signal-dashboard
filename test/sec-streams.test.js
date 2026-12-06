// Streaming and royalty companies (POST-HOC 2026-12-06, rule in scripts/sec/statements.js's header): the cash they pay for
// stream and royalty interests is capex. Each test is built from lines quoted from the filings named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { concept, extract, merge } from '../scripts/sec/foreign.js';
import { htmlExtracts } from '../scripts/sec/foreign-statements.js';
import { buildStatements } from '../scripts/sec/statements.js';

const td = (c) => (Array.isArray(c) ? `<td colspan="${c[1]}">${c[0]}</td>` : `<td>${c}</td>`);
const tbl = (pre, rows) => `<p>${pre}</p><table>${rows.map((r) => `<tr>${r.map(td).join('')}</tr>`).join('')}</table>`;
const y = (end, accn, form = '10-K') => ({ start: `${end.slice(0, 4)}-01-01`, end, form, accn, filed: `${+end.slice(0, 4) + 1}-03-01`, fy: +end.slice(0, 4), fp: 'FY' });
const usd = (rows) => ({ units: { USD: rows } });
const fy = (s, field, end) => s.fin.series[field][s.fin.ends.indexOf(end)]?.value;

test('the investing section\'s stream and royalty lines are capex_stream; the balance sheet\'s asset and the disposals are not', () => {
  // Wheaton 40-F 2025 (0001193125-26-134908, exhibit 99.3) and 6-K Q3 2026 (0001193125-26-450320): 'Investing activities' /
  // 'Mineral stream interests (1,341,369)', 'Early deposit mineral stream interests', 'Mineral royalty interests (26,981)',
  // 'Net proceeds on disposal of mineral stream interests 101,730', 'Repayment of mineral stream interests deposit 13,250'
  for (const l of ['Mineral stream interests', 'Early deposit mineral stream interests', 'Mineral royalty interests']) assert.equal(concept('Investing activities', l), 'capex_stream');
  // Franco-Nevada 40-F 2025 (0001104659-26-032133): 'Cash flows used in investing activities' / 'Acquisition of royalty, stream and
  // working interests (2,191.6)'; Royal Gold 10-K 2025: 'Acquisition of stream and royalty interests (1,164,753)'
  assert.equal(concept('Cash flows used in investing activities', 'Acquisition of royalty, stream and working interests'), 'capex_stream');
  assert.equal(concept('Cash flows from investing activities:', 'Acquisition of stream and royalty interests'), 'capex_stream');
  assert.equal(concept('Investing activities', 'Net proceeds on disposal of mineral stream interests'), null);
  assert.equal(concept('Investing activities', 'Repayment of mineral stream interests deposit'), null);
  assert.equal(concept('Non-current assets', 'Mineral stream interests'), null);
});

test('Wheaton Q3 2026: the three lines of its cash flow summed, a positive PaymentsToAcquireRoyaltyInterestsInMiningProperties', () => {
  // 6-K 0001193125-26-450320 exhibit 99.1, condensed interim cash flows (US dollars in thousands - unaudited):
  // 'Mineral stream interests | (86,667) | (250,630) | (4,621,850) | (694,321)', 'Early deposit mineral stream interests | - | - |
  // (3) | -', 'Mineral royalty interests | (194) | - | (27,268) | -'
  const html = tbl('Condensed Interim Consolidated Statements of Cash Flows (US dollars in thousands - unaudited)', [
    ['', ['Three Months Ended September 30', 2], ['Nine Months Ended September 30', 2]], ['', '2026', '2025', '2026', '2025'],
    ['Cash generated from operating activities', '644,856', '382,953', '2,060,197', '1,158,705'], ['Investing activities'],
    ['Mineral stream interests', '(86,667)', '(250,630)', '(4,621,850)', '(694,321)'], ['Early deposit mineral stream interests', '-', '-', '(3)', '-'],
    ['Mineral royalty interests', '(194)', '-', '(27,268)', '-'], ['Net proceeds on disposal of mineral stream interests', '-', '101,730', '-', '101,730']]);
  const { facts } = extract(html, { ccy: 'USD' });
  const st = Object.fromEntries(facts.filter((f) => f.concept === 'capex_stream').map((f) => [`${f.months}|${f.end}`, f.value]));
  assert.deepEqual(st, { '3|2026-09-30': -86861e3, '3|2025-09-30': -250630e3, '9|2026-09-30': -4649121e3, '9|2025-09-30': -694321e3 });
  const ex = htmlExtracts(merge([{ doc: 'https://www.sec.gov/Archives/edgar/data/1323404/000119312526450320/d152875dex991.htm', filed: '2026-11-06', facts }]));
  const q3 = ex.flatMap((e) => e.facts).find((f) => f.tag === 'PaymentsToAcquireRoyaltyInterestsInMiningProperties' && f.end === '2026-09-30' && f.start === '2026-07-01');
  assert.equal(q3.val, 86861e3);
});

test('a streamer with no PP&E purchases: capex is its stream payments, FCF = cash from operations less them (Wheaton FY2025)', () => {
  // 40-F 2025: 'Cash generated from operating activities 1,904,981', stream and royalty payments 1,341,369 (thousands)
  const accn = '0001193125-26-134908', p = y('2025-12-31', accn, '10-K');
  const cf = { cik: 1323404, facts: { 'us-gaap': { NetCashProvidedByUsedInOperatingActivities: usd([{ ...p, val: 1904981e3 }]), PaymentsToAcquireRoyaltyInterestsInMiningProperties: usd([{ ...p, val: 1341369e3 }]) } } };
  const s = buildStatements(cf);
  assert.equal(fy(s, 'capex', '2025-12-31'), 1341369e3);
  assert.equal(fy(s, 'fcf', '2025-12-31'), 563612e3);
  // the same lines at a company not on the list (a miner's royalty payments to a streamer are an obligation): no capex, no FCF
  const miner = buildStatements({ ...cf, cik: 215466 });
  assert.equal(fy(miner, 'capex', '2025-12-31'), null);
  assert.equal(fy(miner, 'fcf', '2025-12-31'), null);
});

test('a royalty company with PP&E purchases: both are capex (Texas Pacific Land FY2022: 18,967 + 1,662)', () => {
  // 10-K 2022 (0001811074-23-000014): PaymentsToAcquirePropertyPlantAndEquipment 18,967, PaymentsToAcquireRoyaltyInterestsInMiningProperties
  // 1,662, net cash provided by operating activities 447,149 (thousands)
  const p = y('2022-12-31', '0001811074-23-000014');
  const s = buildStatements({ cik: 1811074, facts: { 'us-gaap': { NetCashProvidedByUsedInOperatingActivities: usd([{ ...p, val: 447149e3 }]),
    PaymentsToAcquirePropertyPlantAndEquipment: usd([{ ...p, val: 18967e3 }]), PaymentsToAcquireRoyaltyInterestsInMiningProperties: usd([{ ...p, val: 1662e3 }]) } } });
  assert.equal(fy(s, 'capex', '2022-12-31'), 20629e3);
  assert.equal(fy(s, 'fcf', '2022-12-31'), 426520e3);
});
