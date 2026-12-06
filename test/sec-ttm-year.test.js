import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatements } from '../scripts/sec/statements.js';

// C1 (2026-12-06): a 12-month figure that a 10-Q files at a quarter's end is a trailing-twelve-month figure, not a fiscal year.
// An online retailer's 10-Qs tag its trailing-twelve-month net income and cash flows (NetIncomeLoss 2008-04-01..2009-03-31,
// form 10-Q, accession 0001193125-10-090367); the loader read each as a fiscal year, so its fiscal years held 71 columns
// (one per quarter) and its last fiscal year ended on the latest quarter's end.
const f = (start, end, val, form, fp) => ({ start, end, val, form, fp, fy: +end.slice(0, 4), accn: `0000000000-00-${end.replace(/-/g, '')}${form.length}`, filed: end.replace(/-\d\d$/, '-28') });
const cf = { cik: 1, entityName: 'Test Co', facts: { 'us-gaap': {
  Revenues: { units: { USD: [f('2024-01-01', '2024-12-31', 400, '10-K', 'FY'), f('2025-01-01', '2025-03-31', 110, '10-Q', 'Q1')] } },
  NetIncomeLoss: { units: { USD: [
    f('2024-01-01', '2024-12-31', 40, '10-K', 'FY'), f('2025-01-01', '2025-03-31', 12, '10-Q', 'Q1'),
    f('2024-04-01', '2025-03-31', 45, '10-Q', 'Q1'), // trailing twelve months, in the 10-Q
  ] } },
} } };

test('a trailing-twelve-month figure filed in a 10-Q is not a fiscal year', () => {
  const s = buildStatements(cf);
  assert.deepEqual(s.fin.ends, ['2024-12-31']);
  assert.equal(s.fin.series.net_income[0].value, 40);
  assert.deepEqual(s.fq.ends, ['2025-03-31']);
});
