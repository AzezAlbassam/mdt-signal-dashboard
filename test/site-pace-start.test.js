// Plan B7: a choice of starting month for the growth and risk lines. The page redraws them with pace.js's own pace(),
// copied into the template word for word; this checks the copy and what a later start gives, worked by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pace } from '../scripts/site/pace.js'

test("plan B7: the page's pace() is pace.js's own, word for word", () => {
  const page = fs.readFileSync('site/azizvalue.template.html', 'utf8')
  assert.ok(page.includes(pace.toString()), 'the template must carry pace.js pace() unchanged')
  assert.ok(page.includes('const r3 = (x) => +x.toFixed(3)'))
})

test('plan B7: a later start redraws both lines from that month (hand-worked)', () => {
  const ms = ['2020-01', '2020-02', '2020-03', '2020-04', '2020-05'], c = [100, 200, 50, 100, 150], cpi = { '2020-01': 100, '2020-02': 100, '2020-03': 100, '2020-04': 100, '2020-05': 100 }
  const all = pace(ms, c, cpi), late = pace(ms.slice(2), c.slice(2), cpi)
  assert.deepEqual(all.ret, [0, 1, -0.5, 0, 0.5]); assert.equal(all.longest, 2) // from Jan: 50 is 75% under the peak of 200, 100 is 50% under, 150 is 25% under
  assert.deepEqual(late.ret, [0, 1, 2]); assert.equal(late.from, '2020-03'); assert.equal(late.dd, 0); assert.equal(late.longest, 0)
  assert.deepEqual(late.floor, [-0.4, 0.2, 0.8]) // 60% of each month's peak (50, 100, 150) over 50, less 1
})
