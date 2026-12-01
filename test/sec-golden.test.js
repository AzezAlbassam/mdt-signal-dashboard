import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStatements, mergePredecessor } from '../scripts/sec/statements.js';
import { checkGolden } from '../scripts/sec/validate.js';

const golden = JSON.parse(readFileSync(new URL('./fixtures/sec-golden.json', import.meta.url))).companies;
const facts = JSON.parse(readFileSync(new URL('./fixtures/sec-golden-facts.json', import.meta.url))).companies;

test('golden fixture: 15 companies, a 10-K and a 10-Q each, every value with its filing URL and fcf = cfo - capex', () => {
  assert.equal(Object.keys(golden).length, 15);
  for (const [t, g] of Object.entries(golden)) {
    assert.deepEqual(g.filings.map((f) => f.form).sort(), ['10-K', '10-Q'], t);
    for (const f of g.filings) {
      for (const k of ['cfo', 'capex', 'fcf', 'debt', 'cash']) assert.match(f[k].url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\//, `${t} ${k}`);
      assert.equal(f.fcf.value, f.cfo.value - f.capex.value, t);
      assert.ok(f.start < f.end, t);
    }
  }
});

// POST-HOC (2026-12-01, fifth round): the borrowings and the cash too, within 1% (validate.js checkGolden), on the facts
// and the latest 10-K's balance-sheet debt lines (`face`) the loader reads
for (const t of Object.keys(golden)) {
  test(`golden ${t}: CFO, capex and FCF to the dollar, debt and cash within 1%, of the latest 10-K and 10-Q as printed`, () => {
    const f = facts[t], cf = f.predecessor ? mergePredecessor(f, f.predecessor) : f;
    const rs = checkGolden(buildStatements(cf, { face: f.face }), golden[t]);
    assert.equal(rs.length, 10);
    assert.deepEqual(rs.filter((r) => !r.ok).map((r) => `${r.period} ${r.field}: SEC ${r.sec} vs printed ${r.other}`), []);
  });
}
