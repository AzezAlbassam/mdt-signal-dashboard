// Capex, one rule for the US and the foreign filers (POST-HOC 2026-12-06): purchases of intangible assets are capex beside PP&E and
// software on both sides, each its own line; not where the line is a business acquisition or digital assets. Each case from the
// filings quoted in scripts/sec/statements.js's header.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatements, intangiblesWhyNot } from '../scripts/sec/statements.js';

const y = (val, o = {}) => ({ start: '2025-01-01', end: '2025-12-31', val, form: '10-K', fy: 2025, fp: 'FY', accn: '0000000001-26-000001', filed: '2026-02-01', ...o });
const cfOf = (tags) => ({ cik: 1, facts: { 'us-gaap': Object.fromEntries(Object.entries(tags).map(([t, v]) => [t, { units: { USD: [y(v)] } }])) } });
const fy = (s, f) => s.fin.series[f][s.fin.ends.indexOf('2025-12-31')];

test('a US filer: purchases of intangible assets join its capex (Comcast\'s \'Cash paid for intangible assets\' (2,658), FY2025)', () => {
  // 10-K 0001628280-26-004994: 'Net cash provided by operating activities 33,643', 'Capital expenditures ( 11,750 )', 'Cash paid for
  // intangible assets ( 2,658 )' (millions); the same 10-K: '... decreased cash paid for intangible assets related to software development'
  const s = buildStatements(cfOf({ NetCashProvidedByUsedInOperatingActivities: 33643e6, PaymentsToAcquirePropertyPlantAndEquipment: 11750e6, PaymentsToAcquireIntangibleAssets: 2658e6 }));
  assert.equal(fy(s, 'capex').value, 14408e6);
  assert.equal(fy(s, 'capex_intangible').value, 2658e6);
  assert.equal(fy(s, 'fcf').value, 19235e6); // (was 21,893 without them)
});

test('software and other intangibles are two lines, both counted (the foreign reader took the first of them before)', () => {
  const s = buildStatements(cfOf({ NetCashProvidedByUsedInOperatingActivities: 500, PaymentsToAcquirePropertyPlantAndEquipment: 100, PaymentsToDevelopSoftware: 20, PaymentsToAcquireIntangibleAssets: 30 }));
  assert.equal(fy(s, 'capex').value, 150);
});

test('beside PaymentsToAcquireProductiveAssets nothing is added: that element already holds software and other intangible assets', () => {
  // its taxonomy definition: 'The cash outflow for purchases of and capital improvements on property, plant and equipment (capital
  // expenditures), software, and other intangible assets.'
  const s = buildStatements(cfOf({ NetCashProvidedByUsedInOperatingActivities: 500, PaymentsToAcquireProductiveAssets: 100, PaymentsToAcquireIntangibleAssets: 30 }));
  assert.equal(fy(s, 'capex').value, 100);
});

test('a company that holds crypto assets: its intangible purchases are digital assets, not capex (a bitcoin treasury\'s 22,072,759,000 for 2024)', () => {
  const cf = cfOf({ NetCashProvidedByUsedInOperatingActivities: -53e6, PaymentsToAcquirePropertyPlantAndEquipment: 2978e3, PaymentsToAcquireIntangibleAssets: 22072759e3 });
  cf.facts['us-gaap'].CryptoAssetFairValue = { units: { USD: [{ end: '2025-12-31', val: 1, form: '10-K', accn: '0000000001-26-000001', filed: '2026-02-01' }] } };
  const s = buildStatements(cf);
  assert.equal(fy(s, 'capex').value, 2978e3);
  assert.ok(s.notes.some((n) => /crypto/i.test(n)));
});

test('the company\'s own label decides: a business acquisition tagged as intangible assets is not capex', () => {
  // a chip-design software company's 10-K 0000883241-25-000028 labels PaymentsToAcquireIntangibleAssets 'Acquisitions, net of cash
  // acquired' (16,681,257 thousand, FY2025); an egg producer's 'Acquisition of Van's'
  assert.match(intangiblesWhyNot(['Payments to Acquire Intangible Assets', 'Acquisitions, net of cash acquired']), /business/);
  assert.match(intangiblesWhyNot(['Payments To Acquire Intangible Assets', "Acquisition of Van's"]), /business/);
  assert.equal(intangiblesWhyNot(['Payments to Acquire Intangible Assets', 'Capitalized internal-use software']), null); // (a CDN's software: capex)
  assert.equal(intangiblesWhyNot(['Purchase of spectrum licenses', 'Purchases of spectrum licenses and other intangible assets, including deposits']), null);
  assert.equal(intangiblesWhyNot(['Acquisition of IPR&D assets']), null);
  assert.equal(intangiblesWhyNot(null), null);
  // a power producer's 'Purchases of environmental allowances' (10-K 2025, 1,189 million): allowances surrendered each year for its
  // emissions are used up in operating, as fuel is, not a long-lived asset
  assert.match(intangiblesWhyNot(['Payments to Acquire Intangible Assets', 'Purchases of environmental allowances']), /used up/);
  const s = buildStatements(cfOf({ NetCashProvidedByUsedInOperatingActivities: 1e9, PaymentsToAcquirePropertyPlantAndEquipment: 169454e3, PaymentsToAcquireIntangibleAssets: 16681257e3 }), { intangibles: false });
  assert.equal(fy(s, 'capex').value, 169454e3);
});
