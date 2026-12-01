// Shadow mode of compute.cjs (scripts/site/shadow.js): the SEC statements in place of TradingView's saves. Synthetic
// numbers worked by hand; the symbol is a household name.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FIELDS, TTM_FIELDS, secDocs, secTtm, overlayQuote, applyStatements } from '../scripts/site/shadow.js'

const v = (value, extra = {}) => ({ value, tag: 'X', accn: '0000000000-26-000001', ...extra })
// an SEC file in the shape of scripts/sec/statements.js: 6 quarters Q1 2025 .. Q2 2026, 4 years 2022 .. 2025
const SEC = {
  sym: 'NASDAQ:AAPL', at: '2026-11-30T21:24:16.054Z',
  fq: { labels: ['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026'], ends: ['2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30'],
    series: { revenue: [10, 11, 12, 13, 14, 15].map((x) => v(x)), gross_profit: [4, 4, 5, 5, 6, 6].map((x) => v(x)), net_income: [1, 1, 2, 2, 3, 3].map((x) => v(x)),
      eps: [0.1, 0.1, 0.2, 0.2, 0.3, 0.3].map((x) => v(x)), fcf: [1, 1, 1, null, 2, 2].map((x) => v(x)), ebitda: [2, 2, 2, 2, 2, 2].map((x) => v(x)),
      operating_income: [1, 1, 1, 1, 1, 1].map((x) => v(x)), total_debt: [50, 50, 50, 50, 40, 30].map((x) => v(x)), leases: [5, 5, 5, 5, 5, null].map((x) => v(x)), cash_sti: [9, 9, 9, 9, 9, 8].map((x) => v(x)) } },
  fin: { labels: ['2022', '2023', '2024', '2025'], ends: ['2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31'],
    series: { revenue: [40, 42, 44, 46].map((x) => v(x)), eps: [0.5, 0.6, null, 0.7].map((x) => v(x)), net_income: [5, 6, 7, 8].map((x) => v(x)), total_debt: [20, 20, null, 50].map((x) => v(x)), leases: [null, 3, 3, 5].map((x) => v(x)) } },
}
const TVQ = { sym: 'NASDAQ:AAPL', fetchedAt: 1, fqEnd: 0, fq: { labels: ['Q3 2025', 'Q4 2025', 'Q1 2026'], series: { eps: [{ value: 9 }, { value: 9 }, { value: 9 }] } } }
const TVC = { sym: 'NASDAQ:AAPL', px: { t: [1, 2], c: [3, 4] }, extra: { total_assets_fy_h: [1] }, fyEnd: 0, missing: false, fin: { labels: ['2023', '2024'], series: { eps: [{ value: 9 }, { value: 9 }] } } }

test('secDocs: SEC values only, over the years and quarters the TradingView save covered, debt with leases', () => {
  const { q, cache } = secDocs('NASDAQ:AAPL', TVQ, TVC, SEC)
  // the window starts at TradingView's first label: 2023 and Q3 2025, and runs to the SEC's newest
  assert.deepEqual(cache.fin.labels, ['2023', '2024', '2025'])
  assert.deepEqual(q.fq.labels, ['Q3 2025', 'Q4 2025', 'Q1 2026', 'Q2 2026'])
  assert.deepEqual(Object.keys(cache.fin.series), FIELDS)
  assert.deepEqual(cache.fin.series.eps.map((x) => x.value), [0.6, null, 0.7]) // no TradingView 9 survives
  assert.deepEqual(cache.fin.series.fcf.map((x) => x.value), [null, null, null]) // a field the SEC file lacks: null
  // 20 + 3; no borrowings tagged in a company whose latest 10-K tags them: not reported; 50 + 5
  assert.deepEqual(cache.fin.series.total_debt.map((x) => x.value), [23, null, 55])
  // a debt-free company (none in its latest 10-K): total assets alone is a balance sheet, so 0; nothing filed: null
  const bare = { ...SEC.fin, series: { ...SEC.fin.series, total_debt: [null, null, null, null].map((x) => v(x)), leases: [null, null, null, null].map((x) => v(x)), total_assets: [null, 9, null, null].map((x) => v(x)) } }
  const lean = secDocs('NASDAQ:AAPL', TVQ, TVC, { ...SEC, fin: bare })
  assert.deepEqual(lean.cache.fin.series.total_debt.map((x) => x.value), [0, null, null])
  assert.deepEqual(lean.q.fq.series.total_debt.map((x) => x.value), [55, 55, 45, 30]) // its quarters' own borrowings still count
  assert.deepEqual(q.fq.series.total_debt.map((x) => x.value), [55, 55, 45, 30]) // the last quarter has no lease figure: 30 + 0
  assert.deepEqual(q.fq.series.fcf.map((x) => x.value), [1, null, 2, 2])
  assert.equal(cache.fyEnd, Date.UTC(2025, 11, 31) / 1000); assert.equal(q.fqEnd, Date.UTC(2026, 5, 30) / 1000)
  assert.equal(q.fetchedAt, Date.parse(SEC.at)); assert.equal(cache.fetchedAt, Date.parse(SEC.at))
  // prices and everything else stay as saved
  assert.deepEqual(cache.px, TVC.px); assert.deepEqual(cache.extra, TVC.extra); assert.equal(cache.missing, false)
  // no TradingView save: the last 16 (here all), and a stock TradingView had no years for gets them
  const fresh = secDocs('NASDAQ:AAPL', undefined, { sym: 'NASDAQ:AAPL', missing: true }, SEC)
  assert.deepEqual(fresh.cache.fin.labels, SEC.fin.labels); assert.equal(fresh.cache.missing, false); assert.equal(fresh.q.fq.labels.length, 6)
})

test('secTtm: the last four consecutive quarters with results, added; balance sheet at the last one', () => {
  const o = secTtm(SEC.fq)
  // Q3 2025 .. Q2 2026: revenue 12+13+14+15, EPS .2+.2+.3+.3, FCF has a gap in Q4 2025 so none
  assert.equal(o.total_revenue_ttm, 54); assert.ok(Math.abs(o.earnings_per_share_diluted_ttm - 1.0) < 1e-12); assert.equal(o.net_income_ttm, 10)
  assert.equal(o.free_cash_flow_ttm, null); assert.equal(o.oper_income_ttm, 4); assert.ok(Math.abs(o.gross_margin - (100 * 22) / 54) < 1e-12)
  assert.equal(o.total_debt_fq, 30); assert.equal(o.cash_n_short_term_invest_fq, 8); assert.equal(o.net_debt_fq, 22)
  assert.deepEqual(o.secTtm, { from: 'Q3 2025', to: 'Q2 2026', end: '2026-06-30' })
  // an empty newest quarter (listed, nothing reported) is skipped: the window ends a quarter earlier
  const free = { ...SEC.fq, series: { ...SEC.fq.series, total_debt: SEC.fq.series.total_debt.map(() => v(null)), total_assets: SEC.fq.labels.map(() => v(100)) } }
  assert.equal(secTtm(free, true).net_debt_fq, -8) // no borrowings ever, no lease figure at Q2 2026, a balance sheet: 0 - 8 cash
  assert.equal(secTtm(free, false).total_debt_fq, null)
  const late = { ...SEC.fq, labels: [...SEC.fq.labels, 'Q3 2026'], ends: [...SEC.fq.ends, '2026-09-30'], series: Object.fromEntries(Object.entries(SEC.fq.series).map(([k, a]) => [k, [...a, { value: null }]])) }
  assert.equal(secTtm(late).secTtm.to, 'Q2 2026')
  // a missing quarter in the window: no twelve months, every figure null (none kept from TradingView)
  const gap = { ...SEC.fq, labels: ['Q1 2025', 'Q2 2025', 'Q3 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'] }
  const none = secTtm(gap)
  assert.deepEqual(TTM_FIELDS.map((k) => none[k]), TTM_FIELDS.map(() => null)); assert.equal(none.secTtm, null)
})

test('overlayQuote: the ratios on the SEC twelve months at the quote close; the price and market value unchanged', () => {
  const q = { close: 100, market_cap_basic: 1000, price_earnings_ttm: 50, price_sales_current: 9, price_free_cash_flow_ttm: 9, earnings_per_share_diluted_ttm: 2, tv: { px: 90 } }
  const a = overlayQuote(q, { earnings_per_share_diluted_ttm: 4, total_revenue_ttm: 250, free_cash_flow_ttm: -5, net_income_ttm: 40 })
  assert.equal(a.price_earnings_ttm, 25); assert.equal(a.price_sales_current, 4); assert.equal(a.price_free_cash_flow_ttm, null)
  assert.equal(a.close, 100); assert.equal(a.market_cap_basic, 1000); assert.deepEqual(a.tv, q.tv); assert.equal(a.net_income_ttm, 40)
  assert.equal(overlayQuote(q, { earnings_per_share_diluted_ttm: -1 }).price_earnings_ttm, null) // a loss: no P/E
  // it runs inside the page from its source text, so it must not lean on anything outside itself
  const again = new Function(`return ${overlayQuote.toString()}`)()
  assert.deepEqual(again(q, { earnings_per_share_diluted_ttm: 4 }), overlayQuote(q, { earnings_per_share_diluted_ttm: 4 }))
})

test('applyStatements: only the stocks with an SEC file change; compute.cjs loads it with --statements <dir>, never with --statements none', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shadow-'))
  fs.mkdirSync(path.join(dir, 'stocks')); fs.writeFileSync(path.join(dir, 'stocks', 'NASDAQ_AAPL.json'), JSON.stringify(SEC))
  const other = { sym: 'NYSE:KO', fin: { labels: ['2025'], series: { eps: [{ value: 3 }] } } }
  const store = { 'q/NASDAQ:AAPL': TVQ, 'cache/NASDAQ:AAPL': TVC, 'cache/NYSE:KO': other, 'lists/us': { symbols: ['NASDAQ:AAPL', 'NYSE:KO'] } }
  const r = applyStatements(store, dir)
  fs.rmSync(dir, { recursive: true })
  assert.deepEqual(r.syms, ['NASDAQ:AAPL']); assert.equal(r.ttm['NASDAQ:AAPL'].total_revenue_ttm, 54); assert.deepEqual(Object.keys(r.info), ['NASDAQ:AAPL'])
  assert.equal(store['cache/NASDAQ:AAPL'].statements, 'sec'); assert.equal(store['cache/NYSE:KO'], other); assert.deepEqual(store['lists/us'].symbols, ['NASDAQ:AAPL', 'NYSE:KO'])
  const src = fs.readFileSync(new URL('../scripts/site/compute.cjs', import.meta.url), 'utf8')
  assert.deepEqual(src.split('\n').filter((l) => l.includes("require('./shadow.js')")).map((l) => /STATEMENTS && STATEMENTS !== 'none' \?|SHADOW \?/.test(l)), [true, true])
  // a build says its statements: without --statements it stops
  assert.match(src, /!CHECK && !STATEMENTS/)
})

test('secInfo: the newest filing read, the EBITDA definition, and per line the SEC reason of its first empty cell (newest first)', async () => {
  const { secInfo, emptyWhy, cell } = await import('../scripts/site/shadow.js')
  const fq = { ...SEC.fq, series: { ...SEC.fq.series,
    net_income: SEC.fq.series.net_income.map((x, i) => (i === 5 ? v(3, { form: '10-Q', filed: '2026-08-01', accn: 'A2' }) : x)),
    eps: SEC.fq.series.eps.map((x, i) => (i === 3 ? { value: null, refused: 'Q4 diluted shares derived as 7 (4 x FY - Q1 - Q2 - Q3): below the 9 shares outstanding' } : x)),
    cfo: SEC.fq.series.revenue, capex: SEC.fq.series.revenue.map(() => null) } }
  const o = secInfo({ ...SEC, fq, meta: { ebitda: { definition: 'EBITDA = operating income + D&A, from the SEC filings' } } })
  assert.deepEqual(o.latest, { form: '10-Q', end: '2026-06-30', filed: '2026-08-01', accn: 'A2' })
  assert.equal(o.ebitda, 'EBITDA = operating income + D&A, from the SEC filings'); assert.equal(o.at, SEC.at)
  assert.equal(o.why.eps, 'In its SEC filings, diluted EPS for the quarter ended 31 Dec 2025 is left empty: Q4 diluted shares derived as 7 (4 x FY - Q1 - Q2 - Q3): below the 9 shares outstanding')
  // the loader gave no reason: it is worked out from the period (cash from operations is there, no capex line)
  assert.equal(o.why.fcf, 'In its SEC filings, free cash flow for the quarter ended 31 Dec 2025 is left empty: no capital expenditure line is read, so no free cash flow')
  assert.equal(o.why.revenue, undefined); assert.equal(o.why.ttm, undefined); assert.equal(o.why.fin, undefined)
  // the history the usual multiples read: the newest empty fiscal year (2024's EPS)
  assert.equal(o.hist.eps, 'In its SEC filings, diluted EPS for the fiscal year ended 31 Dec 2024 is left empty: no diluted EPS and no diluted share count are tagged'); assert.equal(o.hist.revenue, undefined)
  assert.equal(emptyWhy('gross_profit', { revenue: [v(5)], cost_of_revenue: [null] }, 0), 'no cost of revenue is tagged, so no gross profit')
  assert.equal(emptyWhy('ebitda', { operating_income: [v(5)], da: [null] }, 0), 'no depreciation and amortisation is tagged, so no EBITDA')
  assert.equal(cell('revenue', { revenue: [null] }, 0).why, "no revenue is tagged that the loader reads (none under the standard revenue elements, none mapped from the filing's own)")
  // no 10-K, no four quarters
  const bare = secInfo({ ...SEC, fin: { labels: [], ends: [], series: {} }, fq: { ...SEC.fq, labels: ['Q1 2025', 'Q3 2025'], ends: ['2025-03-31', '2025-09-30'] } })
  // a bank: no free cash flow by the loader's rule, said as such
  assert.match(secInfo({ ...SEC, kind: 'bank', fq }).why.fcf, /^No free cash flow is worked out for a bank/)
  assert.match(bare.why.fin, /no annual report \(10-K\) yet/); assert.equal(bare.why.ttm, 'the last twelve months cannot be added up: no four consecutive quarters with results up to the quarter ended 30 Sep 2025')
})
