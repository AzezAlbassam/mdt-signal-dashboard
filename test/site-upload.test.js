import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentsOf, LIMIT } from '../scripts/site/upload.js'

// POST-HOC 2026-12-08: the list document may pass 900 KB (902,481 bytes refused that day) but stays under Firestore's 1 MiB
test('upload: the list document is allowed up to 1e6 bytes, under Firestore\'s 1 MiB, and refused above', () => {
  assert.ok(LIMIT >= 950e3 && LIMIT <= 1048576 - 4096)
  const snap = (n) => ({ v: 2, builtAt: 'x', stocks: [{ sym: 'NASDAQ:AAA', pad: 'a'.repeat(n) }], details: { b00: {} } })
  assert.equal(documentsOf(snap(950e3)).length, 2)
  assert.throws(() => documentsOf(snap(LIMIT)), /site\/snapshot is over/)
})
