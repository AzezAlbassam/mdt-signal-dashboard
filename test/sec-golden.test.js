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
      for (const k of ['cfo', 'capex', 'fcf']) assert.match(f[k].url, /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\//, `${t} ${k}`);
      assert.equal(f.fcf.value, f.cfo.value - f.capex.value, t);
      assert.ok(f.start < f.end, t);
    }
  }
});

for (const t of Object.keys(golden)) {
  test(`golden ${t}: CFO, capex and FCF of the latest 10-K and 10-Q match the printed statement to the dollar`, () => {
    const f = facts[t], cf = f.predecessor ? mergePredecessor(f, f.predecessor) : f;
    const rs = checkGolden(buildStatements(cf), golden[t]);
    assert.equal(rs.length, 6);
    assert.deepEqual(rs.filter((r) => !r.ok).map((r) => `${r.period} ${r.field}: SEC ${r.sec} vs printed ${r.other}`), []);
  });
}
