import test from 'node:test';
import assert from 'node:assert/strict';
import { fredGetter } from '../scripts/sec/foreign-statements.js';

// C4 (2026-12-02): one FRED timeout dropped a quarterly filer from the site as a "reader error"
const url = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DEXJPUS';
const failing = (n) => { let calls = 0; const f = () => { if (++calls <= n) throw new Error(`Command failed: curl -s --fail --max-time 60 ${url}`); return 'DATE,DEXJPUS\n'; }; f.calls = () => calls; return f; };

test('fredGetter: a fetch that fails once is retried after a pause, then read once', () => {
  const fetch = failing(1), waits = [], get = fredGetter(fetch, (ms) => waits.push(ms));
  assert.equal(get(url), 'DATE,DEXJPUS\n');
  assert.equal(get(url), 'DATE,DEXJPUS\n');
  assert.equal(fetch.calls(), 2);
  assert.deepEqual(waits, [5000]);
});

test('fredGetter: three failures stop the run with "FRED series" (main rethrows it, never a reader error)', () => {
  const fetch = failing(3), get = fredGetter(fetch, () => {});
  assert.throws(() => get(url), /^Error: FRED series .* did not answer after 3 tries: Command failed: curl/);
  assert.equal(fetch.calls(), 3);
});
