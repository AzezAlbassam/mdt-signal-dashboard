// Manual browser check of the hosted AzizValue page (not part of npm test):
//   NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs
// Builds the page, serves it to Chromium with a fake Firebase (the reserved /__/firebase/ URLs) holding a snapshot
// made by the real builder, and walks a visit: signed out; the owner signs in, uses both pages and a stock's page and
// saves its card as an image; another account is refused; no data yet.
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const root = path.join(__dirname, '../../')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'azizvalue-'))
execFileSync('node', ['scripts/site/build.js', out], { cwd: root })

// 30 computed stocks, as scripts/site/compute.cjs writes them: profitable ones, loss-makers, a bank, one with no sales,
// one after a split (not ranked), Saudi ones with no saved price; three with heavy debt (net debt over 3 times EBITDA):
// one with the figures it filed at the SEC (a row as scripts/site/debt.js writes it), one with a reason, one never read.
const filed = (v, end, form = '10-K', filedOn = '2026-02-20', tag = 'Tag') => ({ v, end, form, filed: filedOn, tag, accn: '0000000000-26-000001' })
const debtFacts = { cik: '0000000001', name: 'Test Debt Corp', at: '2026-11-30',
  fy: [[2021, 2.0e8, 0.5e8], [2022, 2.5e8, 1.0e8], [2023, 3.0e8, 1.5e8], [2024, 3.5e8, 4.0e8], [2025, 4.0e8, 6.0e8]].map(([y, cfo, capex]) => ({ y, end: `${y}-12-31`, cfo: filed(cfo, `${y}-12-31`), capex: filed(capex, `${y}-12-31`), ...(y === 2025 ? { int: filed(5e7, '2025-12-31'), oi: filed(2e8, '2025-12-31') } : {}) })),
  bal: { end: '2026-09-30', cash: { v: 2e8, parts: [filed(2e8, '2026-09-30', '10-Q', '2026-11-05')] }, debt: { v: 3.2e9, how: 'debt due after a year plus debt due within a year', parts: [filed(3.2e9, '2026-09-30', '10-Q', '2026-11-05')] }, opl: { v: 3e8, parts: [filed(3e8, '2026-09-30', '10-Q', '2026-11-05')] }, finl: null } }
// The Shariah result of a stock, as compute.cjs reads it off the stocks page's own block: compliant with purification,
// not compliant (debt), cannot be judged (an open interest reading, so its amount is a minimum), pure, and no block at all.
const shRows = (marks, vals, floor) => ['act', 'debt', 'int', 'pur'].map((id, i) => ({ id, k: ['النشاط', 'الديون الربوية ÷ القيمة السوقية', 'إيراد الفوائد ÷ الإيرادات', 'التطهير عن الربع لكل سهم'][i], lim: id === 'debt' ? 'الحد 30٪' : id === 'int' ? 'الحد 5٪' : null, mark: marks[i], cls: null, v: vals[i], x: `${marks[i] ?? ''} ${vals[i] ?? ''}${id === 'pur' && floor ? ' على الأقل' : ''}`.trim(), det: ['حسب تصنيف نشاطها في SEC: Testing', 'ديون بفائدة $1.20 مليار · إيجارات $84.2 مليون ما تنحسب', '$12.4 مليون من $309.0 مليون', '0.029% من سعر السهم'][i] }))
const shBase = (state, why, rows, calc, judge) => ({ state, why, chip: '✓', rows, calc, sell: state === 'غير جائز' ? 'الراجحي: إذا تغيّر حال سهم عندك، يُباع في أقرب وقت وبحد أقصى 90 يوم من العلم.' : null, dates: 'متوسط السعر في الربع $209.13 (62 يوم تداول). القوائم: الربع المنتهي 26 يوليو 2026 (10-Q، نُشرت 26 أغسطس 2026).', notes: ['الطريقة من ضوابط الراجحي المالية.', 'يلزم التطهير من يملك السهم وقت صدور القوائم.'],
  period: { start: '2026-04-27', end: '2026-07-26', form: '10-Q', filed: '2026-08-26', derived: false }, newerFiling: null, activityName: 'Testing', judge: { failed: [], missing: [], activity: 'ok', numbers: {}, debtRange: null, bound: null, band: null, avgClose: 209.13, days: 62, avgSrc: 'bars', debtUpper: false, ...judge } })
const SHARIAH = [
  shBase('مختلط جائز', 'جائز، ويلزمك التطهير.', shRows(['✓', '✓', '✓', null], [null, '12.3%', '1.09%', '$0.0434']), { pps: 0.04343712, floor: false }, {}),
  shBase('غير جائز', 'ما يجوز: الديون فوق 30٪.', shRows(['✓', '✕', '✓', null], [null, '98.2%', '0.77%', '$0.0372']), { pps: 0.0371655, floor: false }, { failed: ['R2'] }),
  shBase('ما ينحكم', 'ما نقدر نحكم: ناقصنا إيراد الفوائد الكامل (المؤكد تحت 5٪).', shRows(['✓', '؟', '—', null], [null, '0.5% إلى 5.6%', '—', '$0.1060'], true), { pps: 0.10600049, floor: true }, { missing: ['illicitRange'], avgClose: null, days: null, avgSrc: null, band: [139.57, 432.32] }),
  shBase('حلال (نقي)', 'ما عليها ديون ربوية ولا إيراد محرم في القوائم.', shRows(['✓', '✓', '✓', null], [null, '0.0%', '0.00%', '$0.0000']), { pps: 0, floor: false }, {}),
  null,
]
const SH_SAUDI_R = { state: 'متوافق (قائمة الراجحي)', why: 'متوافقة في قائمة الراجحي المالية للشركات السعودية عن الربع الثالث 2026. الراجحي ما تنشر نسبة التطهير لكل سهم، فمبلغ التطهير ما ينحسب هنا.', chip: '✓', rows: [], calc: null, sell: null, dates: null, notes: [], period: null, list: 'Q3 2026', newerFiling: null, activityName: null, judge: null } // plan N2
const SH_SAUDI = { state: 'ما ينحكم', why: 'للحين ما عندنا مصدر لقوائم الشركات السعودية يعطي إيراد الفوائد والديون.', chip: null, rows: [], calc: null, sell: null, dates: null, notes: [], period: null, newerFiling: null, activityName: null, judge: null }
// Three funds as the stocks page's cards show them (compliant, not compliant, cannot be judged) and one the method does not apply to
const hold = (t, n, w, s, why) => ({ t, n, why, w, s })
const fundOf = (sym, state, why, over = {}) => ({ sym, state, old: false, as_of: '2026-09-30', filed: '2026-11-25', n: 3, badWeight: 0.007, unknownWeight: 0.01, wd: 1, collateralWeight: 0, purificationPct: 0.00047786, purificationCoveredWeight: 0.9946, head: { weights: 'غير جائز 0.7٪ · ما ينحكم 1.0٪', pur: 'التطهير عن الربع على الأقل 0.048٪ من مبلغك', date: 'المكونات بتاريخ 30 سبتمبر 2026' }, why, calc: { p: 0.00047786, floor: true }, notes: ['المصدر: تقرير N-PORT المقدم لـSEC بتاريخ 25 نوفمبر 2026.'],
  bad: [hold('HPE', 'Hewlett Packard Enterprise Co', '0.48٪', 'غير جائز', 'الديون فوق 30٪')], unknown: { n: 1, title: 'ما ينحكم (1)' }, top: [hold('NVDA', 'NVIDIA Corp', '15.47٪', 'مختلط جائز', 'بمتوسط سعر الربع'), hold('PLTR', 'Palantir Technologies Inc', '2.44٪', 'ما ينحكم', 'النشاط يحتاج مراجعة'), hold('HPE', 'Hewlett Packard Enterprise Co', '0.48٪', 'غير جائز', 'الديون فوق 30٪')], ...over })
const FUNDS = { built: '2026-11-27T22:38:35.565Z', maxAgeDays: 150000, intro: 'حكم الصندوق بقاعدتك أنت.', notes: ['المكونات من تقرير الصندوق الربعي لـSEC.'], none: [{ sym: 'GLD', why: 'ذهب فعلي، ما فيه شركات' }],
  list: [fundOf('GOOD', 'مختلط جائز', 'جائز بقاعدتك: غير الجائز 0.7٪ والمجهول 1.0٪، أقل من 5٪. يلزمك التطهير.'), fundOf('BADF', 'غير جائز', 'الأسهم والأدوات غير الجائزة 13.8٪ من الصندوق، وقاعدتك تسمح بأقل من 5٪.', { badWeight: 0.138 }), fundOf('UNKF', 'ما ينحكم', 'ما نقدر نحكم: غير الجائز 0.7٪ والمجهول 20.0٪، ومجموعهم يوصل 5٪ أو أكثر.', { unknownWeight: 0.2, calc: null, purificationCoveredWeight: 0.16 })] }
// plan N4: BADF's past verdicts, newest first: not compliant in its latest two reports, compliant in the two before
FUNDS.list[1].hist = [
  { as_of: '2026-09-30', filed: '2026-11-25', live: true, state: 'غير جائز', badWeight: 0.19, unknownWeight: 0.012, purificationPct: 0.0005, purificationCoveredWeight: 0.6 },
  { as_of: '2026-06-30', filed: '2026-08-25', state: 'غير جائز', badWeight: 0.061, unknownWeight: 0.01, purificationPct: 0.0006, purificationCoveredWeight: 0.97, bad: [] },
  { as_of: '2026-03-31', filed: '2026-05-28', state: 'مختلط جائز', badWeight: 0.02, unknownWeight: 0.01, purificationPct: 0.00123, purificationCoveredWeight: 0.999, bad: [] },
  { as_of: '2025-12-31', filed: '2026-02-25', state: 'مختلط جائز', badWeight: 0.015, unknownWeight: 0.004, purificationPct: 0.0011, purificationCoveredWeight: 0.3, bad: [] }]
const tangRow = (i, close, cap) => {
  const sh = cap / close, at = (lines) => ({ at: '2026-11-30', cik: '0000000009', name: `Test ${i} Corp`, sic: i === 22 ? 6021 : 3571, ns: 'us-gaap', end: '2026-09-30', form: '10-Q', filed: '2026-11-06', accn: 'x',
    lines: Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, { v, tag: { assets: 'Assets', cur: 'AssetsCurrent', liab: 'Liabilities', equity: 'StockholdersEquity', temp: 'TemporaryEquityCarryingAmountAttributableToParent', goodwill: 'Goodwill', intang: 'IntangibleAssetsNetExcludingGoodwill', cash: 'CashAndCashEquivalentsAtCarryingValue', rec: 'AccountsReceivableNetCurrent', inv: 'InventoryNet' }[k] }])),
    shares: { v: sh, asOf: '2026-10-31', how: 'the cover page' } })
  if (i === 10) return at({ assets: 8e9, cur: 3e9, liab: 7.5e9, equity: -2.5e9, temp: 3e9, cash: 1e9, rec: 2e8, inv: 1.2e9 }) // 500M shares: book −$5.00
  if (i === 22) return at({ assets: 1e11, liab: 9e10, equity: 1e10, goodwill: 2e9 })
  if (i === 14) return { at: '2026-11-30', none: 'It reports in EUR, not US dollars; this panel does not convert currencies' }
  if (i === 16) return null
  const k = sh / 125e6 // the same figures a share for every sound stock: tangible book $22.40, net current assets $4.00, liquidation value $2.76
  return at(Object.fromEntries(Object.entries({ assets: 5e9, cur: 2e9, liab: 1.5e9, equity: 3.5e9, goodwill: 5e8, intang: 2e8, cash: 8e8, rec: 4e8, inv: 3e8 }).map(([key, v]) => [key, v * k])))
}
const mk = (i) => {
  const close = 40 + i * 7, kind = i % 10
  const base = { sym: `${i % 2 ? 'NYSE' : 'NASDAQ'}:T${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i * 7) % 26))}`, fav: i % 3 === 0, market: 'us', quoteAt: Date.UTC(2026, 10, 27), hasFin: true, noFin: false, months: 60, peNow: 18 + i, score: 5 + (i % 5), shariah: SHARIAH[(i % 26) % 5], // (two fixture stocks can share a ticker: they share the verdict too)
    q: { description: `Test ${i} Corp`, close, change: i % 2 ? 1.2 : -0.8, currency: 'USD', sector: ['Tech', 'Health', 'Energy'][i % 3], industry: 'Testing', market_cap_basic: 5e9 * (i + 1), price_book_fq: 3, return_on_equity: 18, net_debt_fq: -2e8, net_income_ttm: 4e8, total_revenue_ttm: 3e9, earnings_per_share_diluted_ttm: 4, free_cash_flow_ttm: 3e8, earnings_per_share_forecast_next_fy: 3 + (i % 7), gross_margin: 55, price_52_week_high: close * 1.3, price_52_week_low: close * 0.7, dividends_yield: i % 4 ? 0 : 1.5, price_target_1y: i % 5 ? close * 1.2 : null },
    fyEnd: Date.UTC(2025, 11, 31) / 1000, hist: [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => ({ y, rev: 1.5e9 + k * 2.5e8, ni: 2e8 + k * 3e7, eps: 2 + k * 0.3, fcf: 2e8, shares: 1e8 })),
    px: { t: Array.from({ length: 60 }, (_, k) => Date.UTC(2021, 10 + k, 1) / 1000), c: Array.from({ length: 60 }, (_, k) => (i % 2 ? close * (0.6 + 0.5 * Math.abs(Math.sin(k / 7)) + k / 150) : close * (0.45 + k / 118 + 0.04 * Math.sin(k))) ) }, // odd ones wander, even ones climb to today's price
    in: { eps: 4, rev: 3e9, ebitda: 9e8, fcf: 3e8, epsNorm: 3.5, g: 0.15 }, years: [2022, 2023, 2024, 2025].map((y, k) => ({ y, rev: 2e9 + k * 4e8, ni: k === 1 ? -1e8 : 2e8 + k * 1e8, eps: 3, fcf: 2e8 })),
    fair: { profile: 'Growth / tech', blend: close * 1.05, capped: [], reit: false, values: { pe: close * (0.7 + i * 0.03), pen: close * 1.1, peg: close * 0.9, dcf: close * 1.2, graham: close * 0.25, ev: close * 1.15, ps: close, pbj: close * 0.95, cash: 2 } },
    tangFacts: tangRow(i, close, 5e9 * (i + 1)),
    // POST-HOC 2026-12-06 (the stock card's chart, card.js K3): 23 SEC quarters, Q1 2021 to Q3 2026, Q3 2024 not filed
    qall: { labels: Array.from({ length: 23 }, (_, k) => `Q${(k % 4) + 1} ${2021 + Math.floor(k / 4)}`), ends: Array.from({ length: 23 }, () => '2026-09-30'), rev: Array.from({ length: 23 }, (_, k) => (k === 14 ? null : 4e8 + k * 2e7 + i * 1e6)), eps: Array.from({ length: 23 }, (_, k) => (k === 14 ? null : +(0.5 + k * 0.03 - (k === 22 && i % 2 ? 0.9 : 0)).toFixed(2))) } }
  if (kind === 3) return { ...base, q: { ...base.q, net_debt_fq: 3e9 }, ...(i === 3 ? { debtFacts } : i === 13 ? { debtFacts: { at: '2026-11-30', none: 'It files under IFRS; these tags are not read yet' } } : {}) } // 3.3 times its EBITDA of 900 million
  if (kind === 4) return { ...base, q: { ...base.q, earnings_per_share_diluted_ttm: -2, net_income_ttm: -3e8 }, peNow: null, in: { eps: -2, rev: 1e9, ebitda: -2e8, fcf: -3e8, epsNorm: -2, g: 0.4 }, fair: { profile: 'Unprofitable growth', blend: close * 1.3, capped: [], values: { ps: close * 1.3 } } }
  if (kind === 7) return { ...base, in: { eps: -1, rev: 0, ebitda: -1e8, fcf: -1e8, epsNorm: -1, g: null }, fair: { profile: 'Pre-revenue', blend: 2, capped: [], values: { cash: 2 } } }
  if (kind === 8) return { ...base, q: { ...base.q, close: close / 12 } } // a split the statements have not caught up with
  if (kind === 9) return { ...base, sym: `TADAWUL:${1000 + i}`, market: 'sa', fav: false, shariah: i === 9 ? SH_SAUDI_R : SH_SAUDI, q: null, fair: null, in: null, quoteAt: null, years: [] }
  return base
}
;(async () => {
  const { buildSnapshot, bucketOf } = await import(root + 'scripts/site/snapshot.js')
  const { pace } = await import(root + 'scripts/site/pace.js')
  const { documentsOf } = await import(root + 'scripts/site/upload.js')
  // consumer prices rising 3% a year, and two made-up indexes: one climbing, one that fell by half and stayed down
  const ymOf = (k) => `${2000 + Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`
  const market = { fetched: '2026-11-28', cpiSrc: 'test CPI', cpi: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), 100 * 1.03 ** (k / 12)])),
    ytd: { spx: { name: 'S&P 500', src: 'test', d: Array.from({ length: 200 }, (_, k) => [new Date(Date.UTC(2025, 11, 31) + k * 864e5).toISOString().slice(0, 10), 5000 + 3 * k]) }, btc: { name: 'Bitcoin', src: 'test', d: Array.from({ length: 200 }, (_, k) => [new Date(Date.UTC(2025, 11, 31) + k * 864e5).toISOString().slice(0, 10), 90000 - 150 * k]) } },
    idx: { up: { name: 'Test Index Up', src: 'test', c: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), 1000 * 1.13 ** (k / 12)])) }, down: { name: 'Test Index Down', src: 'test', c: Object.fromEntries(Array.from({ length: 323 }, (_, k) => [ymOf(k), k < 24 ? 1000 + 10 * k : 500 + k])) } } }
  market.breadth = { src: 'test counts', fetched: '2026-11-28', days: Object.fromEntries(Array.from({ length: 60 }, (_, k) => [new Date(Date.UTC(2026, 8, 1) + k * 864e5).toISOString().slice(0, 10), [10 + (k % 30), 40 + (k % 17)]])) }
  // rules H, P and T (scripts/site/change.js): a stock cut at a change of business, two AI-infrastructure stocks (a GPU
  // cloud and a landlord) and a bitcoin-treasury company, as compute.cjs attaches the rows of azchange/rows
  const q10 = { form: '10-Q', end: '2026-09-30', filed: '2026-11-12', acc: '0000000000-26-000002' }
  const aiRow = (kind, said, nd, capex, cfo, rev) => ({ kind, by: 'a', share: 0.9, q: q10, quote: 'AI cloud services and colocation', said: said ? { v: said, src: '8-K filed 10 Nov 2026', what: 'revenue backlog' } : null, rpo: { v: 3.9e10, end: '2026-09-30', form: '10-Q', filed: '2026-11-12' }, lease: null,
    nd: { v: nd, debt: nd + 1e9, finl: 0, cash: 1e9, end: '2026-09-30', form: '10-Q', filed: '2026-11-12', accn: 'x' }, capex12: { capex, cfo, end: '2026-09-30', form: '10-Q', filed: '2026-11-12', how: 'its fiscal year to 2025-12-31 plus 9 months to 2026-09-30 less the same months a year earlier' }, rev12: { v: rev } })
  const extra = [
    { ...mk(0), sym: 'NASDAQ:CUTZ', fav: false, q: { ...mk(0).q, description: 'Cutz Group N.V.' }, change: { kind: 'c', from: '2024-10', until: '2024-07', was: 'Oldco N.V.', src: 'a test 6-K' } },
    { ...mk(1), sym: 'NASDAQ:GPUZ', fav: false, q: { ...mk(1).q, description: 'Gpuz Cloud Inc', market_cap_basic: 3e10, revenue_forecast_next_fy: 6e9 }, ai: aiRow('cloud', 4e10, 2e9, 8e9, 2e9, 5e9), change: { kind: 'd', from: '2025-07', share: 0.6 } },
    { ...mk(2), sym: 'NYSE:DCLZ', fav: false, q: { ...mk(2).q, description: 'Dclz Data Centers Inc', market_cap_basic: 1e10, revenue_forecast_next_fy: null }, ai: aiRow('landlord', null, 3e9, 3e9, -1e8, 4e8), change: { kind: 'd', from: null, share: 0.22, end: '2026-09-30' } },
    { ...mk(5), sym: 'NASDAQ:BTCZ', fav: false, q: { ...mk(5).q, description: 'Btcz Treasury Inc', close: 120 }, change: { kind: 'e', from: '2025-07', coin: 'Bitcoin' },
      treasury: { coin: 'btc', coinName: 'Bitcoin', end: '2026-09-30', form: '10-Q', filed: '2026-11-03', accn: 'y', policy: { d: '2025-06-02', acc: 'z' }, units: { v: 1e6, tag: 'CryptoAssetNumberOfUnits' }, fair: { v: 9.5e10 }, cash: { v: 2e9, tag: 'CashAndCashEquivalentsAtCarryingValue' }, debt: { v: 8e9, tag: 'LongTermDebt' }, pref: { v: 6e9, quote: 'liquidation preference' }, shares: { v: 4e8, tag: 'WeightedAverageNumberOfDilutedSharesOutstanding' } } }]
  // rules B and E (scripts/site/sector.js), as snapshot.js attaches the rows of azsector/rows: a drug developer valued on
  // its cash and runway, and an oil producer valued on its three through-cycle models with its reserve value shown
  const f10q = (v, more = {}) => ({ v, end: '2026-09-30', form: '10-Q', filed: '2026-11-06', accn: 'q', ...more })
  extra.push({ ...mk(4), sym: 'NASDAQ:BIOZ', fav: false, q: { ...mk(4).q, description: 'Bioz Therapeutics Inc' },
    sector: { rule: 'B', sic: 2836, sicd: 'Biological Products', how: 'net losses in fiscal 2024 and 2025 and operating cash flow negative over 12 months', src: 'sec',
      cash: f10q(1.2e9, { tag: 'CashAndCashEquivalentsAtCarryingValue + ShortTermInvestments' }), debt: f10q(2e8, { how: 'debt due after a year plus debt due within a year' }), shares: f10q(1e8, { end: '2026-10-31', tag: 'EntityCommonStockSharesOutstanding' }),
      cfo12: f10q(-6e8, { how: 'its fiscal year to 2025-12-31 plus 9 months to 2026-09-30 less the same months a year earlier' }), rd12: f10q(5e8, { how: 'its fiscal year to 2025-12-31 plus 9 months to 2026-09-30 less the same months a year earlier' }) } })
  extra.push({ ...mk(6), sym: 'NYSE:OILZ', fav: false, q: { ...mk(6).q, description: 'Oilz Energy Corp' },
    sector: { rule: 'E', sic: 1311, sicd: 'Crude Petroleum & Natural Gas', how: 'SIC 1311', sm: { v: 1e10, nd: 2e9, sh: 1e8, rep: '2025-12-31', filed: '2026-02-20', how: 'no dimension' } } })
  // the switch to SEC statements (compute.cjs --statements; shadow.js secInfo is `sec`): a stock whose fiscal Q4 EPS was
  // refused, so it has no twelve-month EPS and its earnings models say the SEC's reason; the source line names its filings
  const SEC_EPS = 'In its SEC filings, diluted EPS for Q4 2025 is left empty: Q4 diluted shares derived as 41,200,000 (4 x FY - Q1 - Q2 - Q3): below the 52,900,000 shares outstanding at the quarter\'s start or end'
  extra.push({ ...mk(11), sym: 'NASDAQ:SECZ', fav: false, statements: 'sec', peNow: null, bp: { at: '2026-12-02', filing: { form: '10-Q', accn: '0000000011-26-000020', filed: '2026-11-05', period: '2026-09-30', url: 'https://www.sec.gov/Archives/edgar/data/11/000000001126000020/secz-20260930.htm' }, rem: null, prog: null, none: 'Its 10-Q for the period ended 2026-09-30 (filed 2026-11-05) states no amount remaining for repurchases, and no authorised programme is found in it or in its 8-K press releases of the last five years' }, q: { ...mk(11).q, description: 'Secz Mining Inc', earnings_per_share_diluted_ttm: null, price_earnings_ttm: null },
    fair: { ...mk(11).fair, values: { ...mk(11).fair.values, pe: null, peg: null, graham: null } },
    sec: { at: '2026-12-01T10:13:25.280Z', latest: { form: '10-Q', end: '2026-09-30', filed: '2026-11-05', accn: 'x' }, ebitda: 'EBITDA = operating income + depreciation and amortisation + impairment charges, from the SEC filings', why: { eps: SEC_EPS } } })
  // plan B10: a foreign filer on SEC statements (its latest report a 6-K), for the stock file
  extra.push({ ...mk(15), sym: 'NYSE:FRNZ', fav: false, statements: 'sec', sec: { at: '2026-12-01T10:13:25.280Z', latest: { form: '6-K', end: '2026-09-30', filed: '2026-11-17', accn: 'x' } } })
  // plan B4 (scripts/site/dividend.js): a stock on SEC statements with 7 fiscal years of dividends (2019-2025) and its
  // quarters from 2025, so it gets the dividend-yield panel; every other fixture stock has no SEC dividends
  const dvYears = Object.fromEntries([2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => [y, { end: `${y}-12-31`, dps: { v: +(2 + 0.2 * k).toFixed(1) } }]))
  const dvQ = [['2025-03-31', 0.8], ['2025-06-30', 0.8], ['2025-09-30', 0.8], ['2025-12-31', 0.8], ['2026-03-31', 0.85], ['2026-06-30', 0.85], ['2026-09-30', 0.85]]
  extra.push({ ...mk(12), sym: 'NYSE:DIVZ', fav: false, statements: 'sec', q: { ...mk(12).q, description: 'Divz Utilities Inc' }, vf: { years: dvYears, dq: dvQ, dps: { v: 3.35, how: 'the four quarters to 30 Sep 2026', form: '10-Q', filed: '2026-11-05', tag: 'CommonStockDividendsPerShareDeclared' } },
    // plan B5 (scripts/sec/programmes.js): its programme from an 8-K press release, what remains from its 10-Q's table;
    // its share count falls 2% in fiscal 2025, so the third tile reads the bars
    hist: mk(12).hist.map((h) => ({ ...h, shares: h.y === 2025 ? 0.98e8 : 1e8 })),
    bp: { at: '2026-12-02', filing: { form: '10-Q', accn: '0000000012-26-000031', filed: '2026-11-05', period: '2026-09-30', url: 'https://www.sec.gov/Archives/edgar/data/12/000000001226000031/divz-20260930.htm' },
      rem: { usd: 3.25e9, unit: 'usd', from: 'table', quote: 'Approximate Dollar Value of Shares That May Yet Be Purchased (in millions) … September 1-30, 2026 120,000 $41.50 120,000 $3,250', xbrl: 3.25e9 },
      prog: { usd: 5e9, date: '2026-02-12', quote: 'On February 12, 2026, the Board of Directors authorized a new share repurchase program of up to $5 billion.', expiry: { date: '2028-02', quote: 'The program runs through February 2028.' },
        src: { form: '8-K', accn: '0000000012-26-000007', filed: '2026-02-12', url: 'https://www.sec.gov/Archives/edgar/data/12/000000001226000007/ex991.htm', exhibit: 'EX-99.1' } } } })
  // rule S (scripts/site/sector.js): a chip maker valued on gross profit against its own history alone
  extra.push({ ...mk(12), sym: 'NASDAQ:CHPZ', fav: false, q: { ...mk(12).q, description: 'Chpz Semiconductor Inc', total_shares_outstanding: 1e8, market_cap_basic: mk(12).q.close * 1e8 }, hist: mk(12).hist.map((h) => ({ ...h, gp: h.rev / 2 })),
    sector: { rule: 'S', sic: 3674, sicd: 'Semiconductors & Related Devices', how: "SIC 3674, semiconductors and electronic components (the backtest's SEMI group, 3670-3679)" } })
  // plan D4 (scripts/site/views.js): the inputs compute.cjs attaches as `vf` for the views beside Aziz Value: a bank (the
  // talk's justified price to tangible book, goodwill from its company facts), a medical-device maker (the talk's P/E and
  // EV/EBITDA, and the second option EV/gross profit) and the chip maker above (the second option, 10-year margin)
  const f10 = (v, tag, more = {}) => ({ v, form: '10-Q', end: '2026-09-30', filed: '2026-11-05', tag, ...more })
  const vfOf = (sic, more = {}) => ({ sic, cik: '0000000077', years: Object.fromEntries([2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => [y, { end: `${y}-12-31`, ni: null, da: null, dps: null, debt: { v: 5e8, form: '10-K', end: `${y}-12-31`, filed: `${y + 1}-02-20`, tag: 'LongTermDebt' }, gp: null }])),
    nic: f10(2e8, 'NetIncomeLoss', { how: 'the four quarters to 30 Sep 2026' }), dps: null, gp: null, eq: f10(1.5e9, 'StockholdersEquity'), debt: f10(5e8, 'LongTermDebt'), cf: null, cfRead: true, ...more })
  extra.push({ ...mk(21), sym: 'NYSE:BNKZ', fav: false, q: { ...mk(21).q, description: 'Bnkz Bancorp', total_shares_outstanding: 1e8, market_cap_basic: mk(21).q.close * 1e8 }, fair: { ...mk(21).fair, profile: 'Financial' },
    vf: vfOf(6021, { cf: { facts: { 'us-gaap': { Goodwill: { units: { USD: [{ end: '2026-09-30', val: 3e8, filed: '2026-11-05', form: '10-Q', accn: 'g' }] } } } } } }) })
  extra.push({ ...mk(25), sym: 'NASDAQ:MEDZ', fav: false, q: { ...mk(25).q, description: 'Medz Surgical Inc', total_shares_outstanding: 1e8 }, hist: mk(25).hist.map((h) => ({ ...h, gp: h.rev * 0.6 })),
    vf: vfOf(3845, { gp: f10(1.8e9, 'GrossProfit', { how: 'the four quarters to 30 Sep 2026' }) }) })
  extra.find((o) => o.sym === 'NASDAQ:CHPZ').vf = vfOf(3674)
  // plan B5: a table whose unit could not be read, and no programme found (the page's real-data run threw on this shape)
  extra.find((o) => o.sym === 'NASDAQ:CHPZ').bp = { at: '2026-12-02', filing: { form: '10-K', accn: '0000000013-26-000002', filed: '2026-11-20', period: '2026-09-30', url: 'https://www.sec.gov/Archives/edgar/data/13/000000001326000002/chpz-20260930.htm' }, rem: { bad: 'its table gives 7.2 shares with no unit', quote: 'Maximum number of shares that may yet be purchased … September 7.2' }, prog: null }
  // rule L (scripts/site/young.js): a company listed recently, with two segments and a peer list from the fixture's own
  // stocks, and one with no peer list; rows built by the rule's own functions, as sector.js builds them
  const { youngRow, youngFacts } = await import(root + 'scripts/site/young.js')
  const yEnds = ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30']
  const ySec = { fin: { labels: [] }, notes: [], fq: { labels: ['Q4 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026'], ends: yEnds, series: { revenue: [1e9, 1.2e9, 1.5e9, 2e9].map((value, i) => ({ value, end: yEnds[i], form: '10-Q', accn: `000000000-26-00000${i}`, filed: '2026-11-05' })) } } }
  const yPeers = (k) => Array.from({ length: 6 }, (_, i) => ({ sym: mk(i + k).sym, why: `a test peer ${i + 1}` }))
  const yHand = { listed: '2026-06-12', ipoPrice: 40, prospectus: '424B4 test', disclosure: 'Disclosure: a test line about who makes the assistant.', segments: [{ k: 'a', name: 'Launch', ttm: 2e9, q: 0.5e9 }, { k: 'b', name: 'Network', ttm: 3.7e9, q: 1.5e9 }], segmentsSrc: '10-Q test, Note 18', peers: { a: yPeers(0), b: yPeers(10) } }
  const yRows = (list) => list.map((p, i) => ({ sym: p.sym, why: p.why, at: Date.UTC(2026, 10, 27), evs: i === 5 ? null : 2 + i, evsOut: i === 5 ? 140 : undefined, fevs: 1.5 + i }))
  const yBal = { cash: { v: 3e9, end: '2026-09-30', form: '10-Q', tag: 'CashAndCashEquivalentsAtCarryingValue' }, debt: { v: 1e9, how: 'debt due after a year' } }
  const yShares = { v: 1e9, end: '2026-10-15', src: 'the cover page, 2 share classes added, of its 10-Q for 2026-09-30' }
  const yStock = (sym, name, row) => ({ sym, market: 'us', fav: false, quoteAt: Date.UTC(2026, 10, 30), hasFin: false, noFin: true, months: 0, q: { description: name, close: 50, change: 2, currency: 'USD' }, fair: null, hist: [], years: [], px: null, in: null, shariah: null, statements: 'sec', sector: row })
  extra.push(yStock('NASDAQ:NEWZ', 'Newz Space Corp', youngRow({ s: {}, young: youngFacts(ySec), hand: yHand, sic: 7370, sicd: 'Services-Computer Programming', peersOf: yRows, bal: yBal, shares: yShares })))
  extra.push(yStock('NASDAQ:NOPZ', 'Nopz Inc', youngRow({ s: {}, young: youngFacts(ySec), hand: null, sic: 7372 })))
  // delisted, acquired and renamed companies (scripts/site/delisted.js rows, as compute.cjs attaches them): a stock still
  // on the list that was taken over, and one already swapped out of the list for its successor (a stock of the fixture)
  const dlRow = (kind, by, line, short, successor) => ({ kind, date: '2026-11-06', by, line, short, successor, cik: '9', name: 'Tgtz Inc', forms: [{ form: '25-NSE', d: '2026-11-06' }], terms: { cash: 12.5, ratio: null, quote: 'q' }, src: { form: '8-K', filed: '2026-11-06', items: '2.01,3.01,5.01', acc: 'a', url: 'https://www.sec.gov/Archives/edgar/data/9/000000000126000001/x8k.htm' } })
  const DL_IN = dlRow('acquired', 'Testbuyer Corporation', 'Acquired by Testbuyer Corporation on 6 Nov 2026 ($12.50 in cash for each TGTZ share); its shares no longer trade. Source: 8-K filed 6 Nov 2026.', 'No longer trades: acquired by Testbuyer Corporation on 6 Nov 2026', null)
  extra.push({ ...mk(15), sym: 'NASDAQ:TGTZ', fav: false, q: { ...mk(15).q, description: 'Tgtz Inc' }, delist: DL_IN })
  const DL_SUCC = mk(20).sym, DL_GONE = { sym: 'NYSE:OLDZ', ...dlRow('renamed', 'Mergeco Holdings, Inc.', `Merged with Mergeco Holdings, Inc. on 6 Nov 2026 (each Mergeco share became 1.25 shares of this company) and renamed Newz, Inc.; the company now trades as $${DL_SUCC.split(':')[1]}. Source: 8-K filed 6 Nov 2026.`, `No longer trades as $OLDZ: merged with Mergeco Holdings, Inc., now $${DL_SUCC.split(':')[1]}`, DL_SUCC), name: 'Oldz Inc' }
  market.coins = { btc: { name: 'Bitcoin', src: 'test', d: [['2026-09-30', 95000], ['2026-11-26', 90000]] } }
  // plan A4: gold in "This year so far" (4000 down to 3602: -10%), as market.js --gold writes it
  market.ytd.gold = { name: 'Gold', src: 'test gold', d: Array.from({ length: 200 }, (_, k) => [new Date(Date.UTC(2025, 11, 31) + k * 864e5).toISOString().slice(0, 10), 4000 - 2 * k]) }
  // plan B1: three made-up indexes, 1960 to Nov 2026, each a 0.7%-a-month climb with an 8-year boom and bust of its own phase,
  // and consumer prices from 1947 rising 0.3% a month (scripts/site/data/indexes.json's shape)
  { const ymI = (i) => `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`, i0 = 1960 * 12, n = (2026 - 1960) * 12 + 11, from = 1947 * 12
    market.indexes = { fetched: '2026-12-02', cpiSrc: 'test CPI from 1947', cpi: Object.fromEntries(Array.from({ length: n + i0 - from }, (_, k) => [ymI(from + k), 20 * 1.003 ** k])),
      idx: Object.fromEntries([['spx', 'S&P 500', 0], ['ndx', 'Nasdaq-100', 2], ['comp', 'Nasdaq Composite', 4]].map(([k, name, ph]) => [k, { name, src: `test ${name} closes`, c: Object.fromEntries(Array.from({ length: n }, (_, j) => [ymI(i0 + j), +(100 * Math.exp(0.007 * j + 0.4 * Math.sin(2 * Math.PI * j / 96 + ph) + 0.03 * Math.sin(j * 1.7))).toFixed(2)])) }])) } }
  // R10 (scripts/site/delisted.js): a stock that moved its listing between exchanges, kept under its old symbol and
  // attached by compute.cjs to the new one (s.moved); it keeps its value and signals
  const MOVE = { kind: 'moved', from: 'NYSE:MOVZ', to: 'NASDAQ:MOVZ', date: '2026-11-17', cik: '7', name: 'Movz Motors Co', forms: [{ form: '25', d: '2026-11-16' }], at: '2026-12-01', src: { form: '8-K', filed: '2026-10-27', acc: 'b', items: '3.01,9.01', url: 'https://www.sec.gov/Archives/edgar/data/7/000000000126000002/m8k.htm' }, line: 'Moved its listing from the NYSE to Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026).', short: 'Moved from the NYSE to Nasdaq on 17 Nov 2026' }
  extra.push({ ...mk(11), sym: 'NASDAQ:MOVZ', fav: false, q: { ...mk(11).q, description: 'Movz Motors Co' }, moved: MOVE })
  // StockCharts' Pring Bottom Fisher as compute.cjs passes it from the azpring documents: a made-up wave with a dip to -24
  // on 1 Apr 2026 and a strong bottom (-33) on 1 Oct 2025, the older days from the ten-year chart, the last day read from
  // the header (scripts/site/pring.js)
  const { tradingDays } = await import(root + 'scripts/site/pring.js')
  const prDays = tradingDays('2025-06-02', '2026-11-27'), prRows = Object.fromEntries(prDays.map((d, i) => [d, { v: d === '2026-04-01' ? -24 : +(15 * Math.sin(i / 12) - 2).toFixed(2), s: i < 120 ? 'd10' : 'd1' }]))
  prRows['2026-11-27'] = { v: -8.5, s: 'h', ma50: -1.33, ma200: -1.3, macd: -3.6, signal: -2.7, hist: -0.9, rsi: 23 }
  prRows['2025-10-01'] = { v: -33, s: 'd10' }
  const computed = { stocks: [...Array.from({ length: 30 }, (_, i) => mk(i)), ...extra], gone: [DL_GONE], funds: FUNDS, shariahBuilt: '2026-11-27T22:17:56.714Z', pring: { rows: prRows, meta: { d10err: { n: 239, median: 0.75, p90: 3.16, max: 7.35 } } } }
  // a finished study's key figures (scripts/site/data/studies.json, as snapshot.js attaches it) on one sound stock: six
  // quarters, the last three spending above operating cash ($9.5B against $6.5B; $1B of it prepaid), three tiles
  const qt = (q, cfo, capex, pre) => ({ q, end: '2026-01-01', cfo, capex, ...(pre ? { pre } : {}) })
  computed.stocks[5].study = { title: 'Test study of its debt', read: '2026-12-01', study: 'test item', cause: 'Test cause line.',
    src: { a: { short: 'Form A', long: 'Form A of the test company' }, b: { short: 'Quote B', long: 'Quote B of the test company' } },
    chart: { quarters: [qt('Q1 FY25', 2e9, 1e9), qt('Q2 FY25', 2e9, 1.5e9), qt('Q3 FY25', 2e9, 1.9e9), qt('Q4 FY25', 2e9, 2.5e9), qt('Q1 FY26', 2e9, 3e9), qt('Q2 FY26', 2.5e9, 4e9, 1e9)], src: ['a'] },
    tiles: [{ v: 5e9, f: 'usd', head: 'Borrowings', text: 'test borrowings', src: 'a', at: '2026-09-30' }, { v: 4.25, f: 'x', head: 'Interest cover', text: 'test cover', src: 'a', at: '2026-09-30', also: 'b' }, { v: 250, f: 'bp', head: 'Bond spread', text: 'test spread', src: 'b', at: '2026-11-27' }],
    cds: 'Test: no CDS source is reachable; the bond spread is a related but different measure.' }
  // plan B3: SPY's members as scripts/site/data/spx-members.json holds them (five of the fixture's stocks and one not on the
  // lists, 15% of the weight) and the newest US session as compute.cjs passes it. By hand: +8, -2, +1.5, 0 and +2 points,
  // 9.5 in all against SPY's +10%, so Test Co 1 alone makes half of the rise; 85% of the weight is covered
  { const dec = (x) => x.px?.c?.[x.px.t.findIndex((t) => new Date(t * 1000).toISOString().startsWith('2025-12'))], tk = (x) => x.sym.split(':')[1]
    const pick = computed.stocks.filter((x, _, a) => x.market === 'us' && dec(x) > 0 && a.filter((y) => tk(y) === tk(x)).length === 1).slice(0, 5)
    const spec = [[1, 0.4, 0.2], [2, 0.2, -0.1], [3, 0.15, 0.1], [4, 0.05, 0], [5, 0.05, 0.4]].map(([k, w, r]) => [k, w, r, pick[k - 1]])
    market.spx = { nport: { fund: 'Test S&P 500 fund (SPY)', form: 'NPORT-P', accession: '0000000000-26-000001', filed: '2026-02-26', asOf: '2025-12-31', url: 'https://www.sec.gov/test' }, spySrc: 'test SPY closes', spy: { c: { '2025-12-31': 100, '2026-11-30': 110 } },
      members: [...spec.map(([i, w, , x]) => ({ n: `Test Co ${i}`, t: tk(x), w, p: +dec(x).toFixed(4) })), { n: 'Not Listed Inc', t: 'ZZZZ', w: 0.15, p: 10 }, { n: 'Round Co', t: 'RR-B', w: 0.001, p: 10 }],
      tv: { date: '2026-11-30', src: 'test round closes of 2026-11-30', rows: { 'RR.B': [10, 9, 12] } } } // C8: priced from the N-PORT and the round, flat
    computed.usClose = { date: '2026-11-30', rows: Object.fromEntries(spec.map(([, , r, x]) => [x.sym, dec(x) * (1 + r)])) } }
  // the Sectors page: each US stock without a SEC record of its own gets the SIC sector.js reads (s.sic), one SIC group per
  // TradingView sector of the fixture (Tech: software, Health: medical devices, Energy: oil and gas), and the stocks
  // page's sector P/E series for two of those sectors (pages/sector-pe.json's shape)
  for (const x of computed.stocks) if (x.market === 'us' && !x.vf && !x.sector && x.q?.sector) x.sic = { Tech: 7372, Health: 3845, Energy: 1311 }[x.q.sector]
  market.sectorPe = { asOf: '2026-10', first: '2009-05', stocks: 99, sec: { cut: 2010, added: 40 }, groups: [{ kind: 'sector', key: 'Tech', pe: [20, 31.5], p10: 14, p50: 22, p90: 30, rank: 0.93, from: '2010-05', why: 'before it, fewer than 5 of its companies had both a monthly price and a profitable fiscal year on record (3); test' }, { kind: 'sector', key: 'Health', pe: [30, 18.2], p10: 16, p50: 24, p90: 33, rank: 0.21, from: '2009-05', why: "the SEC's structured statements start with fiscal 2008, counted from May 2009; no earlier year is read" }] }
  // plan E7, the Indicators tab: the public FRED/TradingView file (scripts/site/data/indicators.json) and made-up StockCharts
  // runs as compute.cjs passes them from azbackfill: one $BPINFO dip to 6.2 and one Pring dip to -31.5, both in March 2020
  const indData = path.join(root, 'scripts/site/data/indicators.json')
  if (fs.existsSync(indData)) {
    market.indicators = JSON.parse(fs.readFileSync(indData, 'utf8'))
    const run = (from, to, vals) => ({ episodes: [{ rows: tradingDays(from, to).map((date, i) => ({ date, close: vals[i] ?? vals.at(-1) })) }] })
    computed.backfill = { 'bpinfo-2020': run('2020-03-02', '2020-03-12', [16, 14, 12, 11, 9, 6.2, 8, 9, 10]), 'prbfish-2020': run('2020-03-02', '2020-03-12', [-20, -25, -28, -29, -31.5, -33, -30, -27, -25]) }
  }
  const snap = buildSnapshot(computed, Date.UTC(2026, 10, 28), market)
  const docs = Object.fromEntries(documentsOf(snap))
  // the phone visit gets StockCharts' own $RHCOMPQ as compute.cjs passes it from the azrhcompq documents (scripts/site/pring.js
  // series=rhcompq), the last day read from the header; the desktop visit keeps TradingView's counts
  const rhRows = Object.fromEntries(tradingDays('2025-12-01', '2026-11-27').map((d, i) => [d, { v: +(35 + 25 * Math.sin(i / 9)).toFixed(2), s: i % 40 === 3 ? 'hv' : 'd1' }]))
  rhRows['2026-11-27'] = { v: 2.88, s: 'h', prev: 3.4, ema20: 14.2 }
  const docsSc = Object.fromEntries(documentsOf(buildSnapshot({ ...computed, rhcompq: { rows: rhRows } }, Date.UTC(2026, 10, 28), market)))
  const fake = (mode, d = docs) => `window.firebase = (() => {
    const DOCS = ${JSON.stringify(d)}
    let user = null, cb = () => {}
    window.__reads = []; window.__writes = []
    const auth = { onAuthStateChanged: (f) => { cb = f; setTimeout(() => f(user), 0) }, signInWithPopup: async () => { user = { email: 'owner@example.com' }; cb(user) }, signOut: async () => { user = null; window.__signedOut = true } }
    const f = () => auth; f.GoogleAuthProvider = function () {}
    return { auth: f, firestore: () => ({ doc: (p) => ({ get: async () => {
      window.__reads.push(p)
      if (${JSON.stringify(mode)} === 'denied') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
      return ${JSON.stringify(mode)} === 'empty' || !DOCS[p] ? { exists: false } : { exists: true, data: () => DOCS[p] }
    }, set: async (v) => { if (window.__failWrite) throw new Error('offline'); window.__writes.push([p, JSON.parse(JSON.stringify(v))]); DOCS[p] = v } }) }) }
  })()`
  const browser = await chromium.launch()
  let bad = 0
  const check = (name, ok, got) => { if (!ok) bad += 1; console.log(`CHECK ${name}: ${ok ? 'ok' : 'FAILED'}${ok ? '' : ` (got ${JSON.stringify(got)})`}`) }
  for (const [mode, vp] of [['owner', { width: 1280, height: 900 }], ['owner', { width: 390, height: 844 }], ['denied', { width: 390, height: 844 }], ['empty', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport: vp, acceptDownloads: true })
    const logs = []
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('willReadFrequently')) logs.push(m.text()) }) // that warning is about this check's own pixel reads
    page.on('pageerror', (e) => logs.push(`PAGEERROR: ${e.message}`))
    await page.route('http://az.test/**', (r) => {
      const u = new URL(r.request().url()).pathname
      if (u === '/') return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(out, 'index.html'), 'utf8') })
      if (u === '/__/firebase/init.js') return r.fulfill({ contentType: 'text/javascript', body: fake(mode, mode === 'owner' && vp.width < 700 ? docsSc : docs) })
      if (u.startsWith('/__/firebase/')) return r.fulfill({ contentType: 'text/javascript', body: '' })
      return r.fulfill({ status: 404, body: '' })
    })
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }))
    await page.goto('http://az.test/')
    await page.waitForTimeout(300)
    const tag = `${mode} ${vp.width}px`
    const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
    // the text a reader sees in one view: every claim (title) it shows, and whether any value leaked out unformatted
    const seen = (id) => page.evaluate((id) => { const el = document.getElementById(id); return { claims: [...el.querySelectorAll('.claim')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()), leak: (el.innerText.match(/undefined|NaN|\bnull\b|\[object/) ?? [null])[0] } }, id)
    const detailOf = (sym) => snap.details[bucketOf(sym)][sym]
    const gapOf = (o) => Math.abs(100 * (o.c / o.az - 1)).toFixed(0) // how far the price is from the Aziz Value, as the titles say it
    check(`${tag}: signed out shows the gate, hides the notebook`, await page.isVisible('#gate') && !(await page.isVisible('#app')) && !(await page.content()).includes('Test 3 Corp'))
    await page.click('#in')
    await page.waitForTimeout(1200)
    const msg = await page.textContent('#gmsg')
    if (mode === 'owner') {
      check(`${tag}: the owner sees the notebook`, await page.isVisible('#app') && !(await page.isVisible('#gate')))
      check(`${tag}: only the list and the owner's edits were read at first`, JSON.stringify(await page.evaluate(() => window.__reads)) === '["site/snapshot","site/edits"]', await page.evaluate(() => window.__reads))
      const us = snap.stocks.filter((o) => o.m === 'us')
      check(`${tag}: all US stocks are listed`, (await page.textContent('#rowsCap')).includes(`of ${us.length}.`), await page.textContent('#rowsCap'))
      const cardTitle = await page.textContent('#fv h2') // the fixture has tickers that two stocks share, so: the claim of one ranked stock, exactly
      check(`${tag}: a card is shown for a ranked stock, its title the claim with the stock's own numbers`, us.some((o) => o.az > 0 && o.c > 0 && !o.sus && cardTitle === `$${o.s} is priced ${gapOf(o)}% ${o.c < o.az ? 'below' : 'above'} its Aziz Value of $${o.az.toFixed(2)}`) && (await page.locator('#fv .gauge circle').count()) === 1 && (await page.locator('#fv .tile').count()) === 3 && /Price from Nov 27/.test(await page.textContent('#fv')), cardTitle)
      const how0 = await page.evaluate(() => { const e = document.getElementById('howTest'), d = e.closest('details'); return { open: d?.open, hid: !e.checkVisibility(), sum: d?.querySelector('summary')?.textContent } })
      check(`${tag}: "What is Aziz Value?" is closed at first, behind a summary that opens it`, how0.open === false && how0.hid && how0.sum === 'What is Aziz Value?', how0)
      await page.click('details.howp > summary')
      const how = await page.evaluate(() => { const e = document.getElementById('howTest'); return { vis: !!e.offsetParent, eye: e.closest('details').querySelector('summary').textContent, text: e.textContent, five: /17 models in 5 approaches/.test(e.closest('details').textContent) && !/famil/i.test(e.closest('details').textContent) } })
      await page.click('details.howp > summary')
      check(`${tag}: "What is Aziz Value?" opens, speaks of approaches, says no method beat today's price or ranked returns, and what Aziz Value is not`, how.vis && how.five && how.eye === 'What is Aziz Value?' && /none beat today's price as a guide to the price a year later, and none reliably ranked the next year's returns/.test(how.text) && /not where the price will go/.test(how.text), how)
      const ranked = us.filter((o) => o.az > 0 && o.c > 0 && !o.sus), under = ranked.filter((o) => o.az > o.c).length
      check(`${tag}: the wheel and the histogram state the reading, counted from the data`, (await page.textContent('#wheelTitle')) === `${under} of ${ranked.length} valued US stocks are priced below their Aziz Value` && (await page.textContent('#histTitle')) === `${under} of ${ranked.length} valued US stocks trade below their Aziz Value` && (await page.locator('#hist rect').count()) === 6 && (await page.locator('#histTiles .tile').count()) === 3 && (await page.locator('#stats .tile').count()) === 3 && (await page.textContent('#tableTitle')) === `${us.length} US stocks listed, ${ranked.length} of them with a ranked Aziz Value`, [await page.textContent('#wheelTitle'), await page.textContent('#histTitle'), await page.textContent('#tableTitle')])
      check(`${tag}: the wheel is drawn`, await page.evaluate(() => { const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false }))
      const rowsText = await page.textContent('#rows')
      check(`${tag}: a stock with no value says why, never a dash`, /no sales yet/.test(rowsText) && /times (under )?the price.*not ranked \(rule V1\)/.test(rowsText) && !/—|NaN|undefined|null/.test(rowsText), rowsText.slice(0, 200))
      await page.selectOption('#sort', 'ptb'); await page.waitForTimeout(200)
      const ptbRows = await page.locator('#rows .row').allTextContents(), ptbs = us.filter((o) => o.ptb != null).sort((a, b) => a.ptb - b.ptb)
      check(`${tag}: sorted by price to tangible book, the lowest first, each row says its multiple and the stocks without one come last`, ptbs.length > 5 && ptbRows[0].includes(`$${ptbs[0].s}`) && ptbRows[0].includes(`price ${ptbs[0].ptb.toFixed(2)}× tangible book`) && ptbRows.slice(0, ptbs.length).every((t) => /× tangible book/.test(t)) && ptbRows.slice(ptbs.length).every((t) => /no positive tangible book/.test(t)), [ptbRows[0], ptbs[0]?.ptb])
      await page.selectOption('#sort', 'gap'); await page.waitForTimeout(150)
      await page.fill('#search', 'Test 12'); await page.waitForTimeout(150)
      check(`${tag}: search narrows the list`, (await page.locator('#rows .row').count()) === 1, await page.locator('#rows .row').count())
      await page.fill('#search', ''); await page.click('#segKind button[data-v="n"]'); await page.waitForTimeout(150)
      check(`${tag}: "not yet profitable" filters`, (await page.locator('#rows .row').count()) === us.filter((o) => o.p === false).length, await page.locator('#rows .row').count())
      await page.click('#segKind button[data-v="all"]'); await page.click('#segMarket button[data-v="sa"]'); await page.waitForTimeout(300)
      check(`${tag}: Saudi stocks say they have no saved price`, /No saved price/.test(await page.textContent('#rows')) && /No Saudi stock has a saved price/.test(await page.textContent('#fv')), (await page.textContent('#fv')).slice(0, 120))
      await page.click('#tabFav'); await page.waitForTimeout(400)
      const favs = snap.stocks.filter((o) => o.fav)
      check(`${tag}: the favourites page lists only favourites`, (await page.textContent('#rowsCap')).includes(`of ${favs.length}.`) && !(await page.isVisible('#segMarket')), await page.textContent('#rowsCap'))
      check(`${tag}: no sideways scroll on the list`, await noScroll())
      check(`${tag}: nothing unformatted on the list`, (await seen('listView')).leak === null && (await seen('listView')).claims.every((t) => t.length > 10), await seen('listView'))
      // the indexes
      await page.click('#tabIdx'); await page.waitForTimeout(500)
      check(`${tag}: the indexes page draws each index with the two lines`, (await page.isVisible('#idxView')) && !(await page.isVisible('#listView')) && (await page.locator('#idxList .panel').count()) === 2 && (await page.locator('#idxList svg path').count()) >= 6 && /Test Index/.test(await page.textContent('#idxList')) && (await page.getAttribute('#tabIdx', 'aria-current')) === 'page', (await page.textContent('#idxList')).slice(0, 160))
      const idxClaims = await page.locator('#idxList .claim').allTextContents()
      { const ms = Object.keys(market.idx.down.c).filter((m) => m >= '2000-01').sort(), k = ms.indexOf('2010-01'), x = snap.idx.down, p = pace(ms.slice(k), x.c.slice(k), snap.cpi), target = (1 + p.base.at(-1)) ** (12 / (p.ret.length - 1)) - 1
        const sel = '#idxList [data-k="down"] .pstart select', n = await page.locator(`${sel} option`).count()
        await page.selectOption(sel, String(k)); await page.waitForTimeout(200)
        const c = await page.textContent('#idxList [data-k="down"] .claim')
        check(`${tag}: an index's lines can start from a later January, and its claim is redrawn from it`, n === 26 && c === `The Test Index Down ${p.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * p.cagr).toFixed(1)}% a year since Jan 2010, ${Math.abs(p.cagr - target) < 0.005 ? 'in line with' : p.beat ? 'ahead of' : 'behind'} 8% plus inflation` && /^Drawn from Jan 2010/.test(await page.textContent('#idxList [data-k="down"] .src')) && !/signals in the list/.test(await page.textContent('#idxList [data-k="down"] .src')), [n, c])
        await page.selectOption(sel, '0'); await page.waitForTimeout(200) }
      check(`${tag}: each index's title is its claim, with its growth rate and its side of 8% plus inflation`, idxClaims.length === 2 && idxClaims[0] === `The Test Index Up grew ${Math.abs(100 * snap.idx.up.cagr).toFixed(1)}% a year since Jan 2000, ahead of 8% plus inflation` && idxClaims[1] === `The Test Index Down ${snap.idx.down.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * snap.idx.down.cagr).toFixed(1)}% a year since Jan 2000, behind 8% plus inflation` && (await page.locator('#idxList .tile').count()) === 6 && /its longest stay more than 40% under that peak, over the 36-month limit/.test(await page.textContent('#idxList')) && /Source: test; consumer prices: test CPI\. Fetched 2026-11-28/.test(await page.textContent('#idxList')), idxClaims)
      check(`${tag}: this year's chart names each series with its change, gold among them with its source`, (await page.locator('#raceBox svg path').count()) === 3 && (await page.textContent('#raceBox .claim')) === 'Bitcoin is down 33% this year while the S&P 500 is up 12%' && /Bitcoin −33%/.test(await page.textContent('#raceBox svg')) && /S&P 500/.test(await page.textContent('#raceBox svg')) && /Gold/.test(await page.textContent('#raceBox svg')) && /\+12%S&P 500, to/.test(await page.textContent('#raceBox .tiles')) && /−33%Bitcoin, to/.test(await page.textContent('#raceBox .tiles')) && /−10%Gold, to/.test(await page.textContent('#raceBox .tiles')) && (await page.locator('#raceBox .tile').count()) === 3 && /Gold: test gold/.test(await page.textContent('#raceBox .src')) && !/Gold is missing/.test(await page.textContent('#raceBox')) && !/undefined|NaN|null/.test(await page.textContent('#raceBox')), (await page.textContent('#raceBox')).slice(0, 260))
      { // plan B3: each stock's share of the S&P 500's rise, worked by hand in the fixture
        const t = await page.textContent('#gnBox'), sub = await page.locator('#gnBox p.sub').allTextContents()
        check(`${tag}: the share-of-the-gain panel's title is its claim, an upper bound while members are missing`, (await page.isVisible('#gnPanel')) && (await page.textContent('#gnBox .claim')) === "At most 1 stock made half of the S&P 500's 10.0% rise this year", await page.textContent('#gnBox .claim'))
        check(`${tag}: it names the largest contributor and the largest drag with their points, and says it shows the covered part only`, /^Test Co 1 alone added 8\.00 points of SPY's \+10\.0%; Test Co 2, 20\.0% of the index, took 2\.00 off\./.test(sub[0]) && /The covered part only: 6 of the 7 members, 85% of the index's weight, have saved prices; the others are left out, not estimated, so the count of stocks is an upper bound/.test(sub[1] ?? ''), sub)
        check(`${tag}: one bar per gain and drag, only the stock that makes half the rise in the accent, with its points and share`, (await page.locator('#gnBox svg rect').count()) === 4 && (await page.locator(`#gnBox svg rect[fill="${await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim())}"]`).count()) === 1 && /\+8\.00 · 80%/.test(await page.textContent('#gnBox svg')), await page.textContent('#gnBox svg'))
        check(`${tag}: three tiles: coverage, the sum against SPY with its gap, the top ten's share`, (await page.locator('#gnBox .tile').count()) === 3 && (await page.locator('#gnBox .tile b').allTextContents()).join('|') === '85%|+9.50 pts|95%' && /the 0\.5-point gap includes the 1 stock left out \(14\.9% of the weight\)/.test(t), await page.locator('#gnBox .tile').allTextContents())
        check(`${tag}: the source line names the N-PORT accession, the price dates and what was left out`, /Form NPORT-P for Dec 31, 2025, accession 0000000000-26-000001, filed Feb 26, 2026/.test(t) && /its close on Nov 30, 2026/.test(t) && /SPY: test SPY closes, Dec 31, 2025 100 and Nov 30, 2026 110/.test(t) && /1 no close on the end date \(15\.0% of the weight\)/.test(t) && /The 1 member not on the site's lists: the fund's own price on Dec 31, 2025 \(value over shares\), checked against their 52-week range for a split, and test round closes of 2026-11-30\./.test(t) && !/undefined|NaN|null/.test(t), t.slice(-500))
        await page.click('#gnBox details summary'); await page.waitForTimeout(100)
        check(`${tag}: every priced stock is in the table under the chart`, (await page.locator('#gnBox .ptable > div').count()) === 7 * 5 && /Test Co 5/.test(await page.textContent('#gnBox .ptable')) && /RR\.B/.test(await page.textContent('#gnBox .ptable')), await page.locator('#gnBox .ptable > div').count())
        await page.click('#gnBox details summary') }
      { // plan B1: the index zones, one panel switchable between the three indexes
        const ZN = { acc: 'accumulation', deep: 'deep accumulation', risk: 'risk', high: 'high risk' }, pc0 = (x) => `${Math.abs(100 * x).toFixed(0)}%`, MON = (m) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m.slice(5) - 1]} ${m.slice(0, 4)}`
        const want = (g) => { const L = g.c.length, toAcc = g.now.c / g.b.acc[L] - 1, toRisk = g.b.risk[L] / g.now.c - 1; return g.now.zone ? `The ${g.name} closed ${MON(g.now.m)} in its ${ZN[g.now.zone]} zone, ${/acc|deep/.test(g.now.zone) ? `${pc0(1 - g.now.c / g.now.pkM)} under its inflation-adjusted peak` : `${pc0(g.now.c / g.now.gpM - 1)} over its 10-year growth path`}` : `The ${g.name} closed ${MON(g.now.m)} between its zones, ${pc0(toAcc)} above accumulation and ${pc0(toRisk)} under risk` }
        check(`${tag}: the index zones panel shows, its three indexes switchable`, (await page.isVisible('#izPanel')) && (await page.locator('#izSeg button').count()) === 3, await page.locator('#izSeg button').count())
        for (const k of ['spx', 'ndx', 'comp']) {
          await page.click(`#izSeg button[data-v="${k}"]`); await page.waitForTimeout(150)
          const g = snap.izones.idx[k], acc = g.table.find((t) => t.k === 'acc'), t = await page.textContent('#izBox'), cells = await page.locator('#izBox .ptable > div').allTextContents()
          check(`${tag}: ${g.name}: the zones title is computed from the data`, (await page.textContent('#izBox .claim')) === want(g), [await page.textContent('#izBox .claim'), want(g)])
          // the recount: the dots on the chart are the table's count of entries into accumulation, and each is a month whose
          // close is inside its box while the month before closed outside; the dots carry no numbers (POST-HOC 2026-12-06, C3.6)
          if (k !== 'spx') { await page.click('#izSpan button[data-v="y25"]'); await page.waitForTimeout(100) } // the choice stays when the index changes
          const d25 = await page.locator(`#izBox svg circle[r="3.2"]`).count(), span0 = await page.getAttribute('#izSpan button[data-v="y25"]', 'aria-pressed')
          await page.click('#izSpan button[data-v="all"]'); await page.waitForTimeout(100)
          check(`${tag}: ${g.name}: the chart opens on its last 25 years and switches to all of them`, span0 === 'true' && (await page.getAttribute('#izSpan button[data-v="all"]', 'aria-pressed')) === 'true' && d25 <= acc.n, [span0, d25])
          const dots = await page.locator(`#izBox svg circle[r="3.2"]`).count(), nums = await page.locator('#izBox svg text.zone.halo').count()
          const recount = g.c.filter((c, i) => i > 0 && c <= g.b.acc[i] && g.c[i - 1] > g.b.acc[i - 1]).length
          check(`${tag}: ${g.name}: the accumulation entries can be recounted from the chart (${acc.n}): unnumbered dots, the table, the boxes and the list of months agree`, acc.n > 0 && dots === acc.n && recount === acc.n && nums === 0 && cells[6] === String(acc.n) && (await page.textContent('#izBox details.more p')).split(' · ').length === acc.n, [dots, recount, acc.n, cells.slice(5, 10)])
          check(`${tag}: ${g.name}: the two zone lines and the price line, a key under the chart, three tiles, a table of the four zones and the random-month benchmark, the rules and sources stated`, (await page.locator('#izBox svg path').count()) === 3 && /Orange line: the top of its accumulation zone/.test(await page.textContent('#izBox .izkey')) && (await page.locator('#izBox .tile').count()) === 3 && cells.length === 5 * 6 && cells[25] === 'Any month' && /random draws/.test(t) && /PROTOCOL-INDEX-ZONES\.md/.test(t) && t.includes(`test ${g.name} closes`) && /test CPI from 1947/.test(t) && !/undefined|NaN|null|Infinity/.test(t), [cells.length, t.slice(0, 200)])
          check(`${tag}: ${g.name}: a zone never entered says so (not "not yet")`, g.table.every((z, j) => z.n > 0 || (cells[5 + 5 * j + 2] === 'no entry' && cells[5 + 5 * j + 3] === 'no entry')), cells.slice(5, 25))
        }
        check(`${tag}: no sideways scroll with the index zones open`, await noScroll())
        await page.click('#izSeg button[data-v="spx"]'); await page.waitForTimeout(100)
        if (process.env.SHOT) await page.locator('#izPanel').screenshot({ path: `${process.env.SHOT}/iz-${vp.width}.png` })
      }
      const document_text_fp = await page.textContent('#fpBox')
      const fpPts = snap.stocks.filter((o) => o.fav && !o.sus && o.fp >= 2 && o.xp > 0).sort((a, b) => b.xp - a.xp).slice(0, 14), fpUnder = fpPts.filter((o) => o.fp < 20).length, fpTitle = await page.textContent('#fpBox .claim')
      check(`${tag}: the forecast P/E map plots the favourites with a forecast, and its title counts those under 20 times`, (await page.locator('#fpBox svg circle').count()) === fpPts.length && (await page.locator('#fpBox svg text').count()) >= 8 && /\$T[A-Z]{2} \d/.test(await page.textContent('#fpBox svg')) && fpUnder > 0 && fpUnder < fpPts.length && fpTitle === `${fpUnder} of the ${fpPts.length} largest favourites ${fpUnder === 1 ? 'trades' : 'trade'} under 20 times forecast earnings` && fpPts.every((o) => new RegExp(`\\$${o.s} \\d`).test(document_text_fp)) && /fiscal year in progress/.test(document_text_fp), [fpTitle, fpUnder, fpPts.length])
      if (vp.width >= 700) check(`${tag}: the Nasdaq highs-and-lows panel states its reading, draws the line and its 20 mark, and names its source`, /% of the Nasdaq stocks at a 52-week extreme made a new high on /.test(await page.textContent('#brBox h2')) && (await page.locator('#brBox svg path').count()) === 1 && (await page.locator('#brBox .tile').count()) === 3 && /test counts/.test(await page.textContent('#brBox .src')) && !/undefined|NaN|null/.test(await page.textContent('#brBox')), (await page.textContent('#brBox')).slice(0, 200))
      else {
        const t = await page.textContent('#brBox')
        check(`${tag}: with $RHCOMPQ saved, the Nasdaq panel shows StockCharts' own figure under the owner's 20 line, says it is StockCharts', and does not join TradingView's counts`, (await page.textContent('#brBox h2')) === "StockCharts' Nasdaq Record High Percent was 2.9 on Nov 27, 2026, under the 20 line" && (await page.locator('#brBox svg path').count()) === 1 && (await page.locator('#brBox svg line[stroke-dasharray]').count()) === 1 && (await page.locator('#brBox .tile').count()) === 3
          && /StockCharts' own figure \(\$RHCOMPQ\), not ours/.test(t) && /read from its chart's header on Nov 27, 2026/.test(t) && /so the two are not joined/.test(t) && !/test counts|undefined|NaN|null/.test(t), t.slice(0, 300))
        await page.locator('#brBox svg').scrollIntoViewIfNeeded(); const by = await page.locator('#brBox svg').boundingBox()
        await page.mouse.move(by.x + by.width * 0.5, by.y + 40); await page.waitForTimeout(100)
        check(`${tag}: hovering a $RHCOMPQ day names how it was read`, /, 2026: [\d.]+ \((read from StockCharts' chart|digitized from its one-year chart)\)/.test(await page.textContent('#brBox .vtip')), await page.textContent('#brBox .vtip'))
      }
      if (mode === 'owner') check(`${tag}: the Pring and index-zone panels come from their own document, not the list (plan A4d)`, (await page.evaluate(() => window.__reads)).includes('site/market') && !/"(pring|izones)":/.test(docs['site/snapshot'].json) && !!JSON.parse(docs['site/market'].json).pring, await page.evaluate(() => window.__reads))
      { const pr = snap.pring, want = `Pring's Bottom Fisher is at −8.5, under its 50-day average of −1.3; the last time it was under −30 was October 2025`
        check(`${tag}: the Pring Bottom Fisher panel states its reading against its 50-day average and its last month under −30 (the owner's strong bottom), computed from the data`, pr.lastStrong === '2025-10-01' && pr.since > 0 && (await page.textContent('#prBox h2')) === want, [await page.textContent('#prBox h2'), pr.lastStrong, pr.since])
        const txt = await page.textContent('#prBox')
        check(`${tag}: the Pring panel draws the grey line, its two averages, the owner's −10 and −30 lines dashed and labelled, one orange dot, three tiles and its source citing his cards`, (await page.locator('#prBox svg path').count()) === 3 && (await page.locator('#prBox svg line[stroke-dasharray]').count()) === 2 && (await page.locator('#prBox svg circle').count()) === 1 && (await page.locator('#prBox .tile').count()) === 3
          && /bottom zone/.test(await page.textContent('#prBox svg')) && /strong bottom/.test(await page.textContent('#prBox svg')) && !/\+20|−20/.test(txt) && /owner's cards of 20 Nov 2026: under −10 a bottom zone begins, under −30 a strong bottom/.test(txt) && /The title names the last month under −30/.test(txt)
          && txt.includes(`${pr.since} days`) && txt.includes('trading days since its last reading under −10') && txt.includes('its lowest of the past 12 months, on Apr 1, 2026') && /Source: StockCharts, Pring Bottom Fisher \(!PRBFISH, end of day\), its daily chart of Nov 27, 2026/.test(txt) && /digitized from StockCharts' one-year chart image/.test(txt) && /ten-year chart image .*within 0\.75 points/.test(txt) && !/undefined|NaN|null/.test(txt), txt.slice(0, 300))
        await page.click('#prSeg button[data-v="all"]'); await page.waitForTimeout(150)
        const bx = await page.locator('#prBox svg').boundingBox(); await page.mouse.move(bx.x + bx.width * 0.2, bx.y + 40); await page.waitForTimeout(100)
        check(`${tag}: the Pring panel switches to its whole history and names each day's source on hover`, (await page.getAttribute('#prSeg button[data-v="all"]', 'aria-pressed')) === 'true' && /2026/.test(await page.textContent('#prBox svg')) && /, 2025: .*\((digitized from the ten-year chart|digitized from the one-year chart)\)/.test(await page.textContent('#prBox .vtip')), await page.textContent('#prBox .vtip'))
        await page.mouse.move(0, 0); await page.click('#prSeg button[data-v="y1"]'); await page.waitForTimeout(100) }
      check(`${tag}: no sideways scroll on the indexes page`, await noScroll())
      check(`${tag}: nothing unformatted on the Market page`, (await seen('idxView')).leak === null && (await seen('idxView')).claims.length === 8 + (await page.evaluate(() => [...document.querySelectorAll('#sigView .claim')].filter((e) => e.offsetParent).length)), await seen('idxView')) // the indicators' own claims apart (on this page since 2026-12-07); 9 with the index zones (plan B1) and the share of the gain (B3); 8 since the rotation graph went (POST-HOC 2026-12-06)
      // the owner's edits beside each stock (POST-HOC 2026-12-06, his note C3.5): favourite, unfavourite, delete, put back, saved to site/edits
      await page.click('#tabAll'); await page.waitForTimeout(300); await page.click('#segMarket button[data-v="us"]'); await page.fill('#search', ''); await page.waitForTimeout(300)
      const favB = (s) => page.locator(`#rows button.act[data-act="fav"][data-sym="${s}"]`), lastW = () => page.evaluate(() => window.__writes.at(-1))
      const sym0 = await page.locator('#rows .roww button.act[data-act="fav"]').first().getAttribute('data-sym'), fav0 = await favB(sym0).getAttribute('aria-pressed')
      await favB(sym0).click(); await page.waitForTimeout(200)
      let w = await lastW()
      check(`${tag}: the star beside a stock adds it to or removes it from favourites, saved to site/edits`, w?.[0] === 'site/edits' && w[1].ops.some((e) => e.s === sym0 && e.fav === (fav0 !== 'true')) && (await favB(sym0).getAttribute('aria-pressed')) === String(fav0 !== 'true') && /favourites\.$/.test(await page.textContent('#editMsg')) && (await page.locator('#rows .roww').count()) === (await page.locator('#rows .row').count()), w)
      await favB(sym0).click(); await page.waitForTimeout(200); w = await lastW()
      check(`${tag}: a second tap undoes it`, w[1].ops.some((e) => e.s === sym0 && e.fav === (fav0 === 'true')) && (await favB(sym0).getAttribute('aria-pressed')) === fav0, w)
      page.once('dialog', (d) => d.accept())
      await page.locator(`#rows button.act[data-act="del"][data-sym="${sym0}"]`).click(); await page.waitForTimeout(300); w = await lastW()
      check(`${tag}: delete asks first, takes the stock off the list, saves it, and offers it back`, w[1].ops.some((e) => e.s === sym0 && e.del === true) && (await page.locator(`#rows button.act[data-sym="${sym0}"]`).count()) === 0 && (await page.locator(`#delCap button[data-restore="${sym0}"]`).count()) === 1, w)
      await page.click(`#delCap button[data-restore="${sym0}"]`); await page.waitForTimeout(300); w = await lastW()
      check(`${tag}: put back, it is on the list again`, !w[1].ops.some((e) => e.s === sym0 && e.del) && (await page.locator(`#rows button.act[data-sym="${sym0}"]`).count()) === 2 && (await page.locator('#delCap button').count()) === 0, w)
      await page.evaluate(() => { window.__failWrite = true }); await favB(sym0).click(); await page.waitForTimeout(300)
      check(`${tag}: a failed save changes nothing and says so`, (await favB(sym0).getAttribute('aria-pressed')) === fav0 && /Could not save that change/.test(await page.textContent('#editMsg')), await page.textContent('#editMsg'))
      await page.evaluate(() => { window.__failWrite = false; document.getElementById('editMsg').textContent = '' })
      check(`${tag}: no sideways scroll with the buttons beside each stock`, await noScroll())
      // the signals
      await page.click('#tabAll'); await page.waitForTimeout(300); await page.click('#segMarket button[data-v="us"]'); await page.click('#segKind button[data-v="all"]'); await page.fill('#search', ''); await page.waitForTimeout(400)
      const before = await page.locator('#rows .row').count()
      check(`${tag}: the list offers the owner's six signals as checkboxes (his note of 2026-12-02), the Shariah and the dividend-yield ones among them`, JSON.stringify(await page.$$eval('#sigs input[type=checkbox]', (a) => a.map((i) => i.dataset.k))) === '["int","sh","acc","dy","bb","dd40"]' && (await page.locator('#sigs input[data-k="dy"]').count()) === 1 && (await page.locator('#sigs input[data-k="sh"]').count()) === 1 && /Tick a signal/.test(await page.textContent('#sigWhy')))
      // the first of the list's signals that some fixture stock meets, and a second one to pair with it
      const LS = ['int', 'sh', 'acc', 'dy', 'bb', 'dd40'], usS = snap.stocks.filter((o) => o.m === 'us' && !o.dl), k1 = LS.find((k) => k !== 'sh' && usS.some((o) => o.sg && k in o.sg)), k2 = LS.find((k) => k !== k1 && k !== 'sh')
      await page.check(`#sigs input[data-k="${k1}"]`); await page.waitForTimeout(300)
      const momRows = await page.locator('#rows .row').allTextContents(), momN = usS.filter((o) => o.sg && k1 in o.sg).length, lab = (await page.textContent(`#sigs label:has(input[data-k="${k1}"])`)).trim()
      check(`${tag}: ticking a signal shows only its stocks, each with its own numbers, and the rule`, momN > 0 && momRows.length === Math.min(50, momN) && (await page.locator('#rows .row .sgl').count()) === momRows.length && (await page.textContent('#sigWhy')).startsWith(`${lab}.`) && (await page.textContent('#tableTitle')) === `${momN} ${momN === 1 ? 'stock meets' : 'stocks meet'} the ticked signal`, [k1, momRows.length, momN, momRows[0], await page.textContent('#tableTitle')])
      await page.check(`#sigs input[data-k="${k2}"]`); await page.waitForTimeout(300)
      check(`${tag}: two ticked signals must both apply`, (await page.locator('#rows .row').count()) === Math.min(50, usS.filter((o) => o.sg && k1 in o.sg && k2 in o.sg).length))
      await page.uncheck(`#sigs input[data-k="${k1}"]`); await page.uncheck(`#sigs input[data-k="${k2}"]`); await page.waitForTimeout(200)
      // the Shariah checkbox: only the stocks the stocks page calls compliant, and what the box leaves out
      const usAll = snap.stocks.filter((o) => o.m === 'us'), codeN = (cs, live) => usAll.filter((o) => (!live || !o.dl) && cs.includes(o.sh ?? '-')).length // live: a stock that no longer trades has no signals
      await page.check('#sigs input[data-k="sh"]'); await page.waitForTimeout(300)
      const shRowsText = await page.locator('#rows .row').allTextContents(), shCap = await page.textContent('#rowsCap')
      check(`${tag}: the Shariah checkbox shows only the compliant stocks, each with its verdict in English and Arabic`, codeN('pm', true) > 0 && shRowsText.length === codeN('pm', true) && usAll.filter((o) => o.sg.sh).length === codeN('pm', true) && shRowsText.every((t) => /Compliant, (with purification · مختلط جائز · debt 12\.3% of market value, interest income 1\.09% of revenue|pure · حلال \(نقي\) · debt 0\.0%)/.test(t)) && (await page.textContent('#tableTitle')) === `${codeN('pm', true)} stocks meet the ticked signal`, [shRowsText.length, codeN('pm', true), shRowsText[0]])
      check(`${tag}: under the list it counts every verdict, the ones left out too`, codeN('x') > 0 && codeN('u') > 0 && codeN('-') > 0 && shCap.includes(`Shariah verdicts of all ${usAll.length} US stocks: ${codeN('pm')} compliant, ${codeN('x')} not compliant, ${codeN('u')} cannot be judged, ${codeN('-')} with no verdict.`) && /does not apply on «غير جائز», and cannot be read on «ما ينحكم»/.test(await page.textContent('#sigWhy')), shCap)
      await page.uncheck('#sigs input[data-k="sh"]'); await page.waitForTimeout(200)
      check(`${tag}: unticking it brings every stock back`, (await page.locator('#rows .row').count()) === before && !/Shariah verdicts/.test(await page.textContent('#rowsCap')))
      check(`${tag}: no sideways scroll with the signals`, await noScroll())
      await page.click('#tabFav'); await page.waitForTimeout(500)
      // R10: the moved stock's page, its value kept and the move's one line under the card with the filing
      { const o = snap.stocks.find((x) => x.sym === 'NASDAQ:MOVZ')
        await page.evaluate(() => { location.hash = '#s-NASDAQ-MOVZ' }); await page.waitForTimeout(700)
        const line = await page.textContent('#mvLine')
        check(`${tag}: a stock that moved exchanges keeps its value and shows the move under its card, with the filing`, o.az > 0 && !o.dl && (await page.isVisible('#mvLine')) && line === 'Moved its listing from the NYSE to Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026). Read the filing.' && (await page.getAttribute('#mvLine a', 'href')) === MOVE.src.url && (await page.textContent('#sfv h2')).startsWith('$MOVZ is priced') && !(await page.isVisible('#dlLine')) && (await noScroll()), [line, await page.textContent('#sfv h2')])
        await page.evaluate(() => { location.hash = '#favourites' }); await page.waitForTimeout(500) }
      // a stock's page
      // the fixture makes two stocks with one symbol (i = 0 and i = 26); the page keeps the later one, so the numbers are read from it
      const first = snap.stocks.findLast((x) => x.sym === snap.stocks.find((o) => o.fav && o.az > 0 && !o.sus).sym)
      await page.click(`#rows a[href="#s-${first.sym.replace(/[^A-Za-z0-9]/g, '-')}"]`); await page.waitForTimeout(700)
      check(`${tag}: a stock's page opens`, await page.isVisible('#stockView') && !(await page.isVisible('#listView')) && (await page.textContent('#sfv h2')) === `$${first.s} is priced ${gapOf(first)}% ${first.c < first.az ? 'below' : 'above'} its Aziz Value of $${first.az.toFixed(2)}` && (await page.locator('#sfv .gauge circle').count()) === 1 && /Price from Nov 27/.test(await page.textContent('#sfv')), await page.textContent('#sfv h2'))
      { // POST-HOC 2026-12-06: the stock card (scripts/site/card.js K1-K6): its head, the letter, six key figures, the tabs, the quarterly chart
        const grade = (d) => (d <= -0.3 ? 'A' : d <= -0.1 ? 'B' : d < 0.1 ? 'C' : d < 0.3 ? 'D' : 'F')
        const ranked = snap.stocks.filter((o) => o.m === 'us' && o.mc > 0).sort((a, b) => b.mc - a.mc || (a.s < b.s ? -1 : 1)), slugOf = (o) => o.sym.replace(/[^A-Za-z0-9]/g, '-')
        const hd = await page.evaluate(() => ({ vis: !!document.getElementById('hubPanel').offsetParent, first: document.querySelector('#stockView > section.panel:not(.pcover)')?.id, t: document.getElementById('hubTicker').textContent, rank: document.getElementById('hubRank').textContent, px: document.getElementById('hubPx').textContent, gl: document.querySelector('#hubGrade .gl')?.textContent ?? null, gb: document.querySelector('#hubGrade b')?.textContent, keys: [...document.querySelectorAll('#hubKeys .key')].map((k) => k.innerText.replace(/\s+/g, ' ')), tabs: [...document.querySelectorAll('#hubTabs button')].map((b) => b.textContent), why: document.querySelector('.hubwhy p').textContent }))
        const rk = ranked.indexOf(first) // (the very stock the page opened: the fixture's duplicate symbol keeps the later one)
        check(`${tag}: the card leads the stock's page: ticker, its rank by market value among the US stocks, price and the day's change`, hd.vis && hd.first === 'hubPanel' && hd.t === `$${first.s}` && hd.rank === `#${rk + 1} of ${ranked.length} US stocks by market value` && hd.px.startsWith(`$${first.c.toFixed(2)}`) && /on the day · price from Nov 27/.test(hd.px), hd)
        check(`${tag}: its letter is rule K1's for its price against Aziz Value, said in words, with the rule one tap away`, hd.gl === grade(first.c / first.az - 1) && hd.gl === first.gr && hd.gb.startsWith(`Letter ${first.gr}: priced ${gapOf(first)}% ${first.c < first.az ? 'below' : 'above'} its Aziz Value`) && /A 30% or more below it, B 10% to 30% below, C within 10% either side, D 10% to 30% above, F 30% or more above/.test(hd.why.replace(/\s+/g, ' ')) && /not the future/.test(hd.why), hd)
        const fd = detailOf(first.sym)
        check(`${tag}: one row of six key figures: market value, P/E, forward P/E, P/S, and twelve months' sales and EPS with their growth`, hd.keys.length === 6 && /^Market value \$/.test(hd.keys[0]) && /^P\/E /.test(hd.keys[1]) && /^Forward P\/E /.test(hd.keys[2]) && /^P\/S /.test(hd.keys[3]) && hd.keys[4].startsWith(`Sales, 12 months to ${fd.kf.rev.to}`) && hd.keys[5].startsWith(`EPS, 12 months to ${fd.kf.eps.to}`) && (fd.kf.rev.g == null || /on a year earlier/.test(hd.keys[4])), hd.keys)
        check(`${tag}: only the tabs the site holds data for, Earnings first, no News`, hd.tabs[0] === 'Earnings' && hd.tabs.includes('Info') && !hd.tabs.includes('News') && /No news tab: the site keeps no news source/.test(await page.textContent('#hubSrc')), hd.tabs)
        const qc = () => page.evaluate(() => { const r = [...document.querySelectorAll('#qSvg rect')], acc = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(); return { n: r.length, acc: r.filter((x) => x.getAttribute('fill') === acc).length, claim: document.querySelector('#hubPane .claim').textContent, src: document.querySelector('#hubPane .src').textContent, spans: [...document.querySelectorAll('#qSpan button')].map((b) => b.textContent), tiles: document.querySelectorAll('#qTiles .tile').length, w: document.getElementById('qSvg').getBoundingClientRect().width } })
        const q4 = await qc(), lastQ = fd.qs.l.at(-1), lastV = fd.qs.r.at(-1), yaV = fd.qs.r.at(-5)
        const big = (x) => { const a = Math.abs(x), [d, u] = a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : [1e6, 'M']; return `$${(a / d).toFixed(a / d >= 100 ? 0 : a / d >= 10 ? 1 : 2)}${u}` }
        // 4Y = the last 16 calendar quarters, Q4 2022 to Q3 2026: 15 filed (Q3 2024 is not); 10Y: all 22 filed of the 23 (no Max under 41 quarters)
        check(`${tag}: the quarterly chart: one bar a filed quarter of the last four years, the latest alone in the accent, its claim the latest quarter against a year earlier, three tiles`, q4.n === 15 && q4.acc === 1 && q4.claim === `$${first.s}'s sales for ${lastQ} rose ${Math.abs(100 * (lastV / yaV - 1)).toFixed(0)}% on a year earlier, to ${big(lastV)}` && q4.tiles === 3 && q4.spans.join() === '4Y,10Y', q4)
        check(`${tag}: it says no estimate is drawn and why, and names its source`, /No analyst estimates: TradingView's connection, read on 6 Dec 2026, does not offer quarterly EPS or revenue estimates/.test(q4.src) && /SEC filings/.test(q4.src) && !/estimate[^s]/.test(q4.claim), q4.src)
        await page.click('#qSpan button[data-v="10Y"]'); await page.waitForTimeout(150)
        const qm = await qc()
        await page.click('#qMetric button[data-v="p"]'); await page.waitForTimeout(150)
        const qe = await qc(), lastE = fd.qs.p.at(-1), yaE = fd.qs.p.at(-5)
        check(`${tag}: 10Y draws every filed quarter; EPS redraws the claim from EPS; the chart fits the card`, qm.n === 22 && qe.n === 22 && qe.claim === (lastE > 0 ? `$${first.s}'s EPS for ${lastQ} ${lastE > yaE ? 'rose' : 'fell'} ${Math.abs(100 * (lastE / yaE - 1)).toFixed(0)}% on a year earlier, to $${lastE.toFixed(2)}` : `$${first.s}'s loss a share for ${lastQ}: −$${Math.abs(lastE).toFixed(2)}, against $${yaE.toFixed(2)} a year earlier`) && qe.w <= vp.width, [qm, qe.claim, lastE, yaE])
        await page.click('#qMetric button[data-v="r"]'); await page.click('#qSpan button[data-v="4Y"]'); await page.waitForTimeout(100)
        const tabTexts = []
        for (const t of ['info', 'risk', 'ana']) { if (!(await page.$(`#hubTabs button[data-v="${t}"]`))) continue; await page.click(`#hubTabs button[data-v="${t}"]`); await page.waitForTimeout(120); tabTexts.push([t, await page.evaluate(() => ({ claim: document.querySelector('#hubPane .claim')?.textContent ?? '', text: document.getElementById('hubPane').innerText }))]) }
        check(`${tag}: each other tab has its own computed title and nothing unformatted`, tabTexts.length >= 2 && tabTexts.every(([, x]) => x.claim.includes(`$${first.s}`) && !/undefined|NaN|\bnull\b|\[object|Infinity/.test(x.text)) && /listed on/.test(tabTexts[0][1].claim), tabTexts)
        await page.click('#hubTabs button[data-v="earn"]'); await page.waitForTimeout(120)
        check(`${tag}: the card: nothing unformatted, no sideways scroll`, !/undefined|NaN|\bnull\b|\[object|Infinity/.test(await page.evaluate(() => document.getElementById('hubPanel').innerText)) && (await noScroll()))
        if (process.env.SHOT) await page.locator('#hubPanel').screenshot({ path: `${process.env.SHOT}/card-${vp.width}.png` }) }
      check(`${tag}: its details came from its own bucket`, (await page.evaluate(() => window.__reads)).includes(`site/d-${bucketOf(first.sym)}`), await page.evaluate(() => window.__reads))
      const models = await page.locator('#models .model').evaluateAll((els) => els.map((e) => ({ v: !!e.querySelector('.mv'), why: e.querySelector('.mwhy')?.textContent ?? '', counted: (e.querySelector('.st')?.textContent ?? '').trim() === 'counted' })))
      const det = detailOf(first.sym), usedM = det.models.filter((m) => m.used && m.v != null), aboveM = usedM.filter((m) => m.v >= first.c).length, modelsTitle = await page.textContent('#modelsTitle')
      check(`${tag}: the models' title counts the counted models above today's price, and the chart draws one bar for each`, usedM.length > 1 && modelsTitle === (aboveM === usedM.length ? `All ${usedM.length} counted models put` : aboveM === 0 ? `None of the ${usedM.length} counted models puts` : `${aboveM} of the ${usedM.length} counted models ${aboveM === 1 ? 'puts' : 'put'}`) + ` $${first.s} above today's $${first.c.toFixed(2)}` && (await page.locator('#modelsSvg rect').count()) === usedM.length && /Price \$\d/.test(await page.textContent('#modelsSvg')) && (await page.locator('#modelsTiles .tile').count()) === 3, modelsTitle)
      check(`${tag}: all 18 models are listed, each with a value or its reason`, models.length === 18 && models.every((m) => (m.counted ? m.v && !m.why : m.why.length > 15)) && models.some((m) => /under a third/.test(m.why)) && models.some((m) => /floor/.test(m.why)), models.filter((m) => !(m.counted ? m.v && !m.why : m.why.length > 15)))
      const fams = await page.locator('#models .fam').allTextContents()
      check(`${tag}: the five approaches are shown with their values`, fams.length === 5 && fams.filter((t) => /\$\d/.test(t)).length >= 2 && fams.every((t) => /\$\d|no model of this approach/.test(t)), fams)
      const keys = await page.locator('#keys .key').allTextContents()
      check(`${tag}: every key number shows a value or its reason`, keys.length >= 18 && keys.every((t) => /\d|[a-z]{4}/.test(t.replace(/^[^0-9$]*?(value|P\/E|P\/S|P\/B|EBITDA|months|margin|equity|yield|years\)|target|high|low|Industry|10\)|results)/, '')) && !/—|NaN|undefined|null/.test(t)) && keys.some((t) => /pays no dividend|No analyst/.test(t)), keys.slice(0, 4))
      const zc = await page.locator('#zbar .zc').allTextContents()
      check(`${tag}: the valuation chart is drawn with its five zones, one of them today's`, (await page.locator('#val path').count()) >= 1 && (await page.locator('#val rect').count()) === 1 && /Today \d[\d.]*×/.test(await page.textContent('#val')) && /Middle (value )?\d[\d.]*×/.test(await page.textContent('#val')) && zc.length === 5 && (await page.locator('#zbar .zc.on').count()) === 1 && zc.every((t) => /\$\d/.test(t)) && new RegExp(`^\\$${first.s} trades at ${det.val.now.toFixed(1)}× earnings, (in line with|twice|half|\\d+\\.\\d times|\\d+% (below|above)) its middle value of ${det.val.median.toFixed(1)}×$`).test(await page.textContent('#valTitle')) && (await page.locator('#valTiles .tile').count()) === 3, [zc, await page.textContent('#valTitle')])
      check(`${tag}: its note says where the history starts and what a zone is not`, /first month of trading/.test(await page.textContent('#valCap')) && /not that the business is sound/.test(await page.textContent('#valCap')), await page.textContent('#valCap'))
      const vt = await page.locator('#valTable > div').allTextContents()
      check(`${tag}: the three measures each show a number or a reason, and the one used is marked`, vt.length === 12 && vt.slice(3).every((t, i) => i % 3 === 0 || /\d|[a-z]{4}/.test(t)) && vt.filter((t) => /read on this/.test(t)).length === 1, vt)
      if (vp.width > 700) { await page.hover('#val', { position: { x: 300, y: 120 } }); check(`${tag}: pointing at the chart names the month`, /^[A-Z][a-z]{2} 20\d\d: P\/E \d/.test(await page.textContent('#valTip')) && (await page.isVisible('#valTip')), await page.textContent('#valTip')); await page.mouse.move(0, 0) }
      const sg = await page.locator('#sigList .sg').evaluateAll((els) => els.map((e) => ({ chip: e.querySelector('.st').textContent, num: e.querySelector('.num').textContent, rule: e.querySelectorAll('.mwhy').length })))
      check(`${tag}: every signal says applies, does not apply or why it cannot be read, with its rule and meaning`, sg.length === 12 && sg.every((x) => /^(applies|does not apply|cannot be read)$/.test(x.chip) && x.num.length > 12 && x.rule === 2 && !/undefined|NaN|null/.test(x.num)), sg)
      const onN = sg.filter((x) => x.chip === 'applies').length, sigTitle = await page.textContent('#sigTitle')
      check(`${tag}: the signals' title counts the ones that apply`, onN === Object.entries(det.sig).filter(([k, x]) => k !== 'sh' && x.on === true).length && (onN ? new RegExp(`^${onN} of 12 signals appl(y|ies) to \\$${first.s}, `).test(sigTitle) : /^None of the 12 signals (applies to|can be read for) /.test(sigTitle)) && (await page.locator('#sigTiles .tile').count()) === 3 && /A signal is a fact about the stock, not advice/.test(await page.textContent('#sigPanel')), sigTitle)
      check(`${tag}: the growth and risk lines are drawn with their verdicts`, (await page.locator('#paceBox svg path').count()) >= 3 && (await page.textContent('#paceBox .claim')) === `$${first.s} ${det.pace.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * det.pace.cagr).toFixed(1)}% a year since Nov 2021, ${det.pace.beat ? 'ahead of' : 'behind'} 8% plus inflation` && /a year after inflation/.test(await page.textContent('#paceBox')) && /its longest stay more than 40% under that peak/.test(await page.textContent('#paceBox')) && /\(no dividends\)/.test(await page.textContent('#paceBox')) && /last consumer-price level published/.test(await page.textContent('#paceBox')) && (await page.locator('#paceBox .tile').count()) === 3, (await page.textContent('#paceBox')).slice(0, 200))
      // plan B7: a later starting month redraws both lines and the claim, as pace.js's pace() gives them from that month
      { const p0 = det.pace, ym = (i) => { const m = +p0.from.slice(0, 4) * 12 + +p0.from.slice(5, 7) - 1 + i; return `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}` }
        const opts = await page.locator('#paceBox .pstart option').allTextContents(), claim0 = await page.textContent('#paceBox .claim')
        const k = p0.c.findIndex((_, i) => ym(i) === '2023-01'), p = pace(p0.c.slice(k).map((_, i) => ym(k + i)), p0.c.slice(k), snap.cpi), target = (1 + p.base.at(-1)) ** (12 / (p.ret.length - 1)) - 1
        await page.selectOption('#paceBox .pstart select', String(k)); await page.waitForTimeout(200)
        const claim = await page.textContent('#paceBox .claim'), src = await page.textContent('#paceBox .src')
        check(`${tag}: the growth and risk lines can start from a later January; the claim and tiles are redrawn from it`, opts.length === 5 && opts[0] === 'Nov 2021, its first month' && opts[2] === 'Jan 2023' && claim === `$${first.s} ${p.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * p.cagr).toFixed(1)}% a year since Jan 2023, ${Math.abs(p.cagr - target) < 0.005 ? 'in line with' : p.beat ? 'ahead of' : 'behind'} 8% plus inflation` && /^Drawn from Jan 2023, the month picked above; the verdict changes with the starting month\. Its first month is Nov 2021, which the signals in the list read from\./.test(src) && (await page.locator('#paceBox .tile').count()) === 3 && (await page.locator('#paceBox svg path').count()) >= 3 && (await noScroll()), [opts, claim, src.slice(0, 140)])
        await page.selectOption('#paceBox .pstart select', '0'); await page.waitForTimeout(200)
        check(`${tag}: back to its first month, the original claim returns`, (await page.textContent('#paceBox .claim')) === claim0 && !/Drawn from/.test(await page.textContent('#paceBox .src')), await page.textContent('#paceBox .claim')) }
      check(`${tag}: a stock without SEC dividends has no dividend-yield panel, and its signal says why`, !('dy' in det) && !(await page.isVisible('#dyPanel')) && det.sig.dy.on === null && /^Not available: its statements are not read from SEC 10-K or 10-Q filings/.test(det.sig.dy.why) && sg.some((x) => x.num === det.sig.dy.why), det.sig.dy)
      // the switch to the share price, and back: the price line with its usual range in dollars, today's price labelled; the multiple's high and low carried right as prices
      const hiLo = await page.textContent('#val')
      await page.click('#valSeg button[data-v=p]'); await page.waitForTimeout(150)
      const pvT = await page.textContent('#val'), pvSub = await page.textContent('#valSub')
      check(`${tag}: the valuation chart switches to the share price, with its usual range in dollars`, /Its high .*today/.test(hiLo) && /Its low .*today/.test(hiLo) && /Today \$/.test(pvT) && /usual range/i.test(pvT) && /share price at each month-end/.test(pvSub) && (await page.locator('#val path').count()) >= 2, pvT.slice(0, 160))
      await page.click('#valSeg button[data-v=m]'); await page.waitForTimeout(150)
      await page.click('#valWhat summary'); await page.waitForTimeout(150)
      const wi = await page.locator('#valWhatBody .zc').allTextContents(), wh = await page.textContent('#valWhatBody h4')
      check(`${tag}: "what if it goes back" lists five targets with a price and a change, and states the middle value`, wi.length === 5 && wi.every((t) => /\$\d/.test(t) && /(from today|the same as today)/.test(t)) && /^Back to its middle value of [\d.]+× would put \$T[A-Z]{2} at \$\d/.test(wh), [wh, wi])
      // plan B8: the growth block and the 2008-2009 block beside the zones, from the stock's own `gw` and `rc`, each with the
      // ticker, nothing unformatted, and a stock that cannot be read giving its reason word for word
      const b8 = await page.evaluate(() => ({ gt: document.getElementById('gwTitle').textContent, gc: document.querySelectorAll('#gwTable > div:not(.th)').length, rt: document.getElementById('rcTitle').textContent, rs: document.getElementById('rcSub').textContent, rn: document.querySelectorAll('#rcTiles .tile').length, all: document.getElementById('gwBox').textContent + document.getElementById('rcBox').textContent }))
      check(`${tag}: the growth block and the 2008-2009 block are there, with the ticker and their reasons`, b8.gt.includes(`$${first.s}`) && (det.gw.none || det.gw.rows.length * 3 === b8.gc) && b8.rt.includes(`$${first.s}`) && (det.rc.none ? / cannot be read$/.test(b8.rt) && b8.rs === `${det.rc.none}.` && b8.rn === 0 : b8.rn === 3) && !/undefined|NaN|null/.test(b8.all), b8)
      check(`${tag}: the share-count panel says the direction and draws a bar a year`, new RegExp(`^\\$${first.s}(.s share count held steady over| retired \\d+\\.\\d% of its shares a year over| added \\d+\\.\\d% to its share count a year over) the last ${det.bb.span} fiscal years`).test(await page.textContent('#bbTitle')) && (await page.locator('#bb rect').count()) === det.bb.years.length + (det.bb.now ? 1 : 0) && (await page.locator('#bbTiles .tile').count()) === 3, await page.textContent('#bbTitle'))
      check(`${tag}: the yearly chart draws a bar for every saved figure, under a title with the stock and a number`, (await page.locator('#years rect').count()) === det.years.filter((y) => y.rev != null).length + det.years.filter((y) => y.ni != null).length && new RegExp(`^\\$${first.s}.* \\d`).test(await page.textContent('#yearsTitle')) && (await page.locator('#yearsTiles .tile').count()) === 3, await page.textContent('#yearsTitle'))
      const sv = await seen('stockView')
      check(`${tag}: every panel of the stock's page has its claim, each with the ticker and a number, and nothing unformatted`, sv.leak === null && sv.claims.length === 11 /* nine, the Shariah panel and the card's tab (POST-HOC 2026-12-06) */ && sv.claims.every((t) => t.includes(`$${first.s}`) && /\d/.test(t.replace(`$${first.s}`, ''))), sv)
      check(`${tag}: a stock without the heavy-debt signal has no debt panel`, det.sig.debt.on !== true && !('debt' in det) && !(await page.isVisible('#debtPanel')), det.sig.debt)
      check(`${tag}: no sideways scroll on the stock's page`, await noScroll())
      await page.click('#shot'); await page.waitForTimeout(400)
      const px = () => page.evaluate(() => { const c = document.getElementById('shotCv'); return Array.from(c.getContext('2d').getImageData(60, 1270, 420, 70).data).reduce((a, b) => a + b, 0) })
      const withHandle = await px()
      await page.click('#withHandle'); await page.waitForTimeout(150)
      check(`${tag}: the X account can be left off the image`, (await px()) !== withHandle && (await page.evaluate(() => document.getElementById('shotCv').width)) === 1080)
      if (vp.width > 600) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#saveShot')])
        const file = await dl.path()
        check(`${tag}: the image is saved as a PNG`, dl.suggestedFilename() === `AzizValue-${first.s}.png` && fs.readFileSync(file).subarray(1, 4).toString() === 'PNG' && fs.statSync(file).size > 20000, dl.suggestedFilename())
      }
      await page.click('#closeShot')
      await page.click('#back'); await page.waitForTimeout(400)
      check(`${tag}: back returns to the favourites`, await page.isVisible('#listView') && (await page.getAttribute('#tabFav', 'aria-current')) === 'page')
      // a stock that is not ranked still opens, with its reason
      const sus = snap.stocks.find((o) => o.sus)
      await page.goto(`http://az.test/#s-${sus.sym.replace(/[^A-Za-z0-9]/g, '-')}`); await page.waitForTimeout(500)
      await page.click('#in').catch(() => {}); await page.waitForTimeout(900)
      check(`${tag}: a link to a stock opens it after sign-in, and a suspect value is explained`, /times (under )?the price.*shown, not ranked \(rule V1\)/.test(await page.textContent('#sfv')) && /Far from its price\./.test(await page.textContent('#whyLine')) && (await page.textContent('#sfv h2')) === `$${sus.s} is not ranked against its Aziz Value` && !(await page.isVisible('#shot')) && (await seen('stockView')).leak === null, (await page.textContent('#sfv')).slice(0, 100))
      // the debt panel: only on the stocks with the heavy-debt signal, after the signals; filed figures, or the reason there are none
      const heavy = snap.stocks.filter((o) => detailOf(o.sym).debt), fullD = heavy.find((o) => !detailOf(o.sym).debt.none), whys = heavy.filter((o) => detailOf(o.sym).debt.none)
      const open = async (o) => { await page.evaluate((h) => { location.hash = h }, `s-${o.sym.replace(/[^A-Za-z0-9]/g, '-')}`); await page.waitForTimeout(700) }
      await open(fullD)
      const dp = await page.evaluate(() => ({ title: document.getElementById('debtTitle').textContent, tiles: [...document.querySelectorAll('#debtTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), bars: document.querySelectorAll('#debtSvg rect').length, svg: document.getElementById('debtSvg').textContent, src: document.getElementById('debtSrc').textContent, sub: document.getElementById('debtSub').textContent, before: document.getElementById('debtPanel').previousElementSibling.id, text: document.getElementById('debtPanel').innerText }))
      check(`${tag}: a heavy-debt stock gets the debt panel after its signals, its title the claim with the ticker and its filed numbers`, heavy.length === 3 && snap.stocks.filter((o) => o.sg && 'debt' in o.sg).length === 3 && (await page.isVisible('#debtPanel')) && dp.before === 'sigPanel' && dp.title === `$${fullD.s} spent $1.50 on capital expenditures for every $1 of operating cash in fiscal 2025, up from $0.50 two years earlier`, [heavy.length, dp.title, dp.before])
      check(`${tag}: it draws a pair of bars for each fiscal year and labels the last pair`, dp.bars === 10 && /Capital ?expenditures ?\$600M/.test(dp.svg) && /Cash from ?operations ?\$400M/.test(dp.svg) && /2021/.test(dp.svg) && /2025/.test(dp.svg) && /fiscal 2021 to 2025 \(the latest year ended 31 Dec 2025\)/.test(dp.sub), [dp.bars, dp.svg])
      check(`${tag}: its three tiles are interest cover, net debt with leases and its date, and free cash flow when no orders are tagged`, dp.tiles.length === 3 && /^4\.0× Can it pay its interest\? Operating income of \$200M was 4\.0 times its interest expense of \$50\.0M in fiscal 2025$/.test(dp.tiles[0]) && /^\$3\.30B What does it owe in all\? Net debt with leases: borrowings of \$3\.20B at 30 Sep 2026, plus lease liabilities of \$300M, less cash and short-term investments of \$200M$/.test(dp.tiles[1]) && /^−\$200M What is left after the spending\? Free cash flow in fiscal 2025: cash from operations of \$400M less capital expenditures of \$600M$/.test(dp.tiles[2]), dp.tiles)
      check(`${tag}: its source line names the forms, the period ends, the filing dates and the day it was read`, /Test Debt Corp's Form 10-K \(filed 20 Feb 2026\) for the fiscal year ended 31 Dec 2025/.test(dp.src) && /its balance sheet at 30 Sep 2026 from Form 10-Q \(filed 5 Nov 2026\)/.test(dp.src) && /company facts on 30 Nov 2026/.test(dp.src) && /not advice/.test(dp.src), dp.src)
      const svD = await seen('stockView')
      check(`${tag}: nothing unformatted in the debt panel, and the stock's page now has twelve claims (the Shariah panel and the card's tab among them)`, !/undefined|NaN|\bnull\b|\[object/.test(dp.text) && svD.leak === null && svD.claims.length === 12 && (await noScroll()), svD)
      // if it were wound up: every US stock, after the debt panel's place; the claim computed, three tiles, the build line by line
      const tgOf = async (o) => { await open(o); return page.evaluate(() => ({ vis: !document.getElementById('tgPanel').hidden, before: document.getElementById('tgPanel').previousElementSibling.previousElementSibling.id, study: document.getElementById('tgPanel').previousElementSibling.id, title: document.getElementById('tgTitle').textContent, sub: document.getElementById('tgSub').textContent, tiles: [...document.querySelectorAll('#tgTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), acc: [...document.querySelectorAll('#tgTiles .tile b.lo')].length, cells: [...document.querySelectorAll('#tgTable > div')].map((e) => e.textContent), me: [...document.querySelectorAll('#tgTable .me')].map((e) => e.textContent), src: document.getElementById('tgSrc').textContent, keys: document.getElementById('keys').innerText.replace(/\n/g, ' '), text: document.getElementById('tgPanel').innerText })) }
      const sound = snap.stocks.find((o) => o.sym === mk(5).sym), tg0 = await tgOf(sound) // $TFJ, 400M shares: (11,200 − 1,600 − 640) ÷ 400 = $22.40; (6,400 − 4,800) ÷ 400 = $4.00; 2,560 + 1,024 + 640 + 240 + 1,440 − 4,800 = 1,104 ÷ 400 = $2.76
      const st = await page.evaluate(() => ({ vis: !document.getElementById('stPanel').hidden, before: document.getElementById('stPanel').previousElementSibling.id, eye: document.getElementById('stEye').textContent, title: document.getElementById('stTitle').textContent, sub: document.getElementById('stSub').textContent, bars: document.querySelectorAll('#stSvg rect').length, svg: document.getElementById('stSvg').textContent, tiles: [...document.querySelectorAll('#stTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), cds: document.getElementById('stCds').textContent, src: document.getElementById('stSrc').textContent, text: document.getElementById('stPanel').innerText }))
      check(`${tag}: a stock with a study gets its panel after the debt panel's place, the claim the run of quarters computed from its figures`, st.vis && tg0.study === 'stPanel' && st.before === 'debtPanel' && st.eye === 'Test study of its debt' && st.title === `$${sound.s} has spent more on capital projects than its operations brought in for 3 quarters running: $9.5B against $6.5B` && /^Capital expenditures against cash from operations each quarter, as filed, Q1 FY25 to Q2 FY26\. \$1B of the operating cash in those 3 quarters was customer prepayments\. Test cause line\.$/.test(st.sub), [st.vis, st.before, st.title, st.sub])
      check(`${tag}: the study draws a pair of bars a quarter and the prepaid part, labels the last pair, and marks the run`, st.bars === 13 && /Capital ?spending ?\$4B/.test(st.svg) && /Cash from ?operations ?\$2\.5B/.test(st.svg) && /3 quarters/.test(st.svg), [st.bars, st.svg])
      check(`${tag}: every study tile names its source and date, and the panel says there is no CDS source`, st.tiles.length === 3 && st.tiles[0] === '$5B Borrowings: test borrowings. Source: Form A, as of 30 Sep 2026.' && st.tiles[1] === '4.3× Interest cover: test cover. Source: Form A and Quote B, as of 30 Sep 2026.' && st.tiles[2] === '250bp Bond spread: test spread. Source: Quote B, as of 27 Nov 2026.' && /no CDS source/.test(st.cds) && /^Source: Form A of the test company; Quote B of the test company\./.test(st.src) && !/undefined|NaN|\bnull\b|\[object/.test(st.text) && (await noScroll()), [st.tiles, st.cds, st.src])
      const other = await tgOf(snap.stocks.find((o) => o.sym === mk(6).sym))
      check(`${tag}: a stock without a study has no study panel`, other.vis && !(await page.isVisible('#stPanel')) && !('study' in detailOf(mk(6).sym)), other.vis)
      check(`${tag}: a sound company's wind-up panel follows the debt panel's place, its claim the liquidation value against the price`, tg0.vis && tg0.before === 'debtPanel' && tg0.title === `In a wind-up $${sound.s}'s common shareholders might get about $2.76 a share, 4% of today's price of $75.00` && /^What each common share would get if the company stopped/.test(tg0.sub), [tg0.title, tg0.before])
      check(`${tag}: its three tiles are tangible book, net current assets and the liquidation value with its range, the last in the accent`, tg0.tiles.length === 3 && /^\$22\.40 Tangible book a share: common equity of \$11\.2B \(\$28\.00 a share\) less goodwill of \$1\.60B less intangible assets of \$640M, over 400\.0M shares; today's price is 3\.35 times it$/.test(tg0.tiles[0]) && /^\$4\.00 Net current assets a share \(Graham's net-net\): current assets of \$6\.40B less all liabilities of \$4\.80B; 5% of today's price$/.test(tg0.tiles[1]) && /^\$2\.76 Liquidation value a share at Graham and Dodd's rough averages; the ends of their normal ranges give −\$1\.72 to \$13\.08$/.test(tg0.tiles[2]) && tg0.acc === 1, tg0.tiles)
      check(`${tag}: the table builds it line by line, at each line's rate, down to the amount a share`, tg0.cells.length === 4 * 10 && tg0.cells.slice(4, 8).join('|') === 'Cash and short-term investments|$2.56B|100%|$2.56B' && tg0.cells.slice(12, 16).join('|') === 'Inventories|$960M|66⅔%|$640M' && tg0.cells.slice(20, 24).join('|') === 'Fixed and other assets|$9.60B|15%|$1.44B' && tg0.me.at(-1) === '$2.76' && /Graham & Dodd, Security Analysis \(1934\), chapter 43/.test(tg0.src) && /Form 10-Q for 30 Sep 2026 \(filed 6 Nov 2026\)/.test(tg0.src) && /as of 31 Oct 2026/.test(tg0.src) && /Tangible book a share \$22\.40/.test(tg0.keys) && /Net current assets a share \$4\.00/.test(tg0.keys), [tg0.cells.slice(4, 8), tg0.me, tg0.keys.match(/Tangible book a share [^ ]+/)?.[0]])
      const shortS = snap.stocks.find((o) => o.s === mk(10).sym.split(':')[1] && o.m === 'us' && detailOf(o.sym).tg?.temp > 0), tgS = await tgOf(shortS)
      // 500M shares: equity −2,500 → −$5.00; (3,000 − 7,500 − 3,000) ÷ 500 = −$15.00; 1,000 + 160 + 800 + 90 + 750 − 10,500 = −7,700 ÷ 500 = −$15.40
      check(`${tag}: a company whose debts and redeemable preferred exceed its assets says the common shareholders would be left with nothing, by how much a share`, tgS.title === `$${shortS.s}'s common shareholders would be left with nothing: its debts and preferred shares exceed its assets by $5.00 a share` && /^−\$5\.00 Tangible book a share/.test(tgS.tiles[0]) && /^−\$15\.00 Net current assets a share .* and redeemable \(temporary\) equity \$3\.00B; its current assets do not cover what it owes$/.test(tgS.tiles[1]) && /^−\$15\.40 .* give −\$17\.39 to −\$11\.24$/.test(tgS.tiles[2]) && /Tangible book a share −\$5\.00/.test(tgS.keys) && /Net current assets a share −\$15\.00/.test(tgS.keys) && tgS.me.at(-1) === '−$15.40', [tgS.title, tgS.tiles])
      const bankS = snap.stocks.find((o) => o.m === 'us' && detailOf(o.sym).tg?.fin), bk = detailOf(bankS.sym).tg, tgB = await tgOf(bankS)
      check(`${tag}: a bank keeps its tangible book against the price and says why the other two do not fit`, tgB.title === `$${bankS.s} trades at ${(bk.price / bk.tb).toFixed(2)} times its tangible book of $${bk.tb.toFixed(2)} a share` && /^A bank’s or an insurer’s assets are loans and securities/.test(tgB.sub) && tgB.tiles.length === 3 && /^Net current assets a share: does not fit a bank or an insurer/.test(tgB.tiles[1]) && /^Liquidation value a share: not read/.test(tgB.tiles[2]) && tgB.cells.length === 0 && tgB.acc === 1, [tgB.title, tgB.tiles])
      const eurS = snap.stocks.find((o) => o.m === 'us' && /EUR/.test(detailOf(o.sym).tg?.none ?? '')), tgE = await tgOf(eurS)
      check(`${tag}: a company that reports in another currency says so, draws nothing, and its key numbers give the same reason`, tgE.title === `$${eurS.s}'s balance sheet is not read for this panel` && tgE.sub === 'It reports in EUR, not US dollars; this panel does not convert currencies.' && tgE.tiles.length === 0 && /Tangible book a share It reports in EUR/.test(tgE.keys), [tgE.title, tgE.sub])
      check(`${tag}: nothing unformatted in the wind-up panel, and no sideways scroll`, [tg0, tgS, tgB, tgE].every((x) => !/undefined|NaN|\bnull\b|\[object/.test(x.text)) && (await noScroll()), [tg0, tgS, tgB, tgE].map((x) => x.text.match(/undefined|NaN|\bnull\b|\[object/)?.[0]))
      // a stock on SEC statements: the models list names its filings, and a model with no value says the SEC's reason
      await open(snap.stocks.find((o) => o.sym === 'NASDAQ:SECZ'))
      const sz = await page.evaluate(() => ({ src: document.getElementById('modelsSrc').textContent, pe: [...document.querySelectorAll('#models .model')].find((m) => /P\/E against its own history/.test(m.textContent))?.querySelector('.mwhy')?.textContent ?? '', keys: document.getElementById('keys').textContent }))
      check(`${tag}: a stock on SEC statements: its models list names the source as SEC filings with the latest filing and the EBITDA definition`, /Statements: SEC filings \(10-K and 10-Q\), read through the SEC's XBRL on 1 Dec 2026\. The latest: Form 10-Q for the quarter ended 30 Sep 2026, filed 5 Nov 2026\. EBITDA = operating income \+ depreciation and amortisation \+ impairment charges\.$/.test(sz.src), sz.src)
      check(`${tag}: a model with no value because of the SEC data says the SEC's reason, and so does its key number`, sz.pe === SEC_EPS && sz.keys.includes(SEC_EPS), [sz.pe, sz.keys.slice(0, 200)])
      // plan B4: the dividend yield against its own history, on the stock with a steady record
      await open(snap.stocks.find((o) => o.sym === 'NYSE:DIVZ'))
      { const p = detailOf('NYSE:DIVZ').dy, k = p.n - 1, yp = (x) => `${(100 * x).toFixed(x < 0.1 ? 2 : 1)}%`, side = p.now.y > p.med * 1.005 ? 'above' : p.now.y < p.med * 0.995 ? 'below' : 'in line with'
        const want = p.on ? `$DIVZ yields ${yp(p.now.y)} today, higher than in ${Math.round(100 * p.rank)}% of its months over the last 5 years` : `$DIVZ yields ${yp(p.now.y)} today, ${side} its usual ${yp(p.med)} of the last 5 years`
        const g = await page.evaluate(() => ({ vis: !!document.getElementById('dyPanel').offsetParent, title: document.getElementById('dyTitle').textContent, sub: document.getElementById('dySub').textContent, svg: document.getElementById('dy').textContent, paths: document.querySelectorAll('#dy path').length, acc: document.querySelectorAll('#dy circle[r="5.5"]').length, dash: document.querySelectorAll('#dy line[stroke-dasharray]').length, tiles: [...document.querySelectorAll('#dyTiles .tile')].map((e) => e.textContent), src: document.getElementById('dySrc').textContent, sig: [...document.querySelectorAll('#sigList .sg')].find((e) => /Dividend yield high for it/.test(e.textContent))?.textContent ?? '', text: document.getElementById('dyPanel').innerText }))
        check(`${tag}: a stock with 5+ years of dividends gets the dividend-yield panel; its title is today's yield against its usual one, computed from the data`, p.steady && p.med > 0 && p.run === 7 && g.vis && g.title === want && /each month counts only the dividends of periods that had ended by then/.test(g.sub), [g.title, want])
        check(`${tag}: the yield line in grey, today the one accent mark, the usual yield dashed, both labelled at the end`, g.paths >= 1 && g.acc === 1 && g.dash === 1 && new RegExp(`Today ${yp(p.now.y).replace('.', '\\.')}`).test(g.svg) && /usual( yield)? \d/i.test(g.svg), g.svg.slice(0, 120))
        check(`${tag}: three tiles: the price at its usual yield, its rank, its years of dividends`, g.tiles.length === 3 && g.tiles[0].startsWith(`$${p.value.toFixed(2)}`) && /would yield its usual/.test(g.tiles[0]) && g.tiles[1].startsWith(`${Math.round(100 * p.rank)}%of its other ${k} months of the last 5 years with a yield of 1% or more had a lower yield`) && /^7 years ?in a row with a dividend in its SEC filings, from fiscal 2019$/.test(g.tiles[2]), g.tiles)
        check(`${tag}: its source line names the filing and says it is not backtested`, /today's 12 months: the four quarters to 30 Sep 2026, Form 10-Q filed 5 Nov 2026 \(CommonStockDividendsPerShareDeclared\)\./.test(g.src) && /Not backtested: neither this price nor the signal has been tested against later prices/.test(g.src) && /dividend level of the site's valuation backtest/.test(g.src), g.src)
        check(`${tag}: its signal row reads the same numbers`, new RegExp(`${p.on ? 'applies' : 'does not apply'}`).test(g.sig) && g.sig.includes(`yields ${yp(p.now.y)} today against its usual ${yp(p.med)}`), g.sig.slice(0, 160))
        check(`${tag}: nothing unformatted in the dividend panel, and no sideways scroll`, !/undefined|NaN|\bnull\b|\[object/.test(g.text) && (await noScroll()), g.text.slice(0, 200))
        if (vp.width > 700) { await page.hover('#dy', { position: { x: 300, y: 120 } }); check(`${tag}: pointing at the dividend chart names the month and its yield`, /^[A-Z][a-z]{2} 20\d\d: (yield \d|no reading)/.test(await page.textContent('#dyTip')) && (await page.isVisible('#dyTip')), await page.textContent('#dyTip')); await page.mouse.move(0, 0) } }
      // plan B5: its announced buyback programme, on the same stock (scripts/site/buybacks.js programmePanel)
      { const p = detailOf('NYSE:DIVZ').bp
        const g = await page.evaluate(() => ({ vis: !!document.getElementById('bpPanel').offsetParent, title: document.getElementById('bpTitle').textContent, sub: document.getElementById('bpSub').textContent, tiles: [...document.querySelectorAll('#bpTiles .tile')].map((e) => e.textContent), src: document.getElementById('bpSrc').textContent, links: [...document.querySelectorAll('#bpSrc a')].map((a) => a.href), text: document.getElementById('bpPanel').innerText, cap: document.getElementById('bbCap').textContent }))
        check(`${tag}: the buyback programme panel's title is what remains as a share of market value, computed from the data`, g.vis && p.pct === 0.05 && g.title === `$DIVZ may still buy back $3.25B of its shares, ${(100 * p.pct).toFixed(1)}% of its market value` && /it does not oblige the company to make them/.test(g.sub), [g.title, p.pct])
        check(`${tag}: three tiles: the share of market value, the latest authorisation with its date and expiry, the share count's last fiscal year`, g.tiles.length === 3 && g.tiles[0].startsWith('5.0%of its market value ($65.0B) is still authorised: $3.25B as of 30 Sep 2026') && g.tiles[1] === '$5.00Bits latest authorisation, announced 12 Feb 2026; it expires Feb 2028' && g.tiles[2].startsWith('−2.0%its share count in fiscal 2025 against 2024'), g.tiles)
        check(`${tag}: its source line links both filings with their accessions and quotes their lines; not a signal, not backtested`, g.links.length === 2 && g.links[0].endsWith('divz-20260930.htm') && g.links[1].endsWith('ex991.htm') && /accession 0000000012-26-000031\), the table of issuer purchases of equity securities: “Approximate Dollar Value/.test(g.src) && /Form 8-K EX-99\.1 filed 12 Feb 2026 \(accession 0000000012-26-000007\): “On February 12, 2026, the Board of Directors authorized/.test(g.src) && /“The program runs through February 2028”/.test(g.src) && /Not a signal and not backtested\./.test(g.src) && /never from news/.test(g.src), g.src)
        check(`${tag}: the share-count panel points to the programme panel instead of saying it is not shown`, /What its board has authorised for the future is in the next panel\./.test(g.cap) && !/Not shown yet/.test(g.cap), g.cap)
        check(`${tag}: nothing unformatted in the buyback programme panel, and no sideways scroll`, !/undefined|NaN|\bnull\b|\[object/.test(g.text) && (await noScroll()), g.text.slice(0, 200)) }
      await open(snap.stocks.find((o) => o.sym === 'NASDAQ:SECZ'))
      { const g = await page.evaluate(() => ({ title: document.getElementById('bpTitle').textContent, sub: document.getElementById('bpSub').textContent, tiles: document.querySelectorAll('#bpTiles .tile').length, src: document.getElementById('bpSrc').textContent }))
        check(`${tag}: a US filer with no programme found says so, with the filing it read`, g.title === "No buyback programme is stated in $SECZ's 10-Q for the period ended 30 Sep 2026, nor in its 8-K press releases of the last five years" && /^Its 10-Q for the period ended 30 Sep 2026 \(filed 5 Nov 2026\) states no amount remaining/.test(g.sub) && g.tiles === 0 && /^Read: Form 10-Q filed 5 Nov 2026 \(accession 0000000011-26-000020\)/.test(g.src), g) }
      await open(snap.stocks.find((o) => o.sym === 'NASDAQ:CHPZ'))
      { const g = await page.evaluate(() => ({ title: document.getElementById('bpTitle').textContent, tiles: [...document.querySelectorAll('#bpTiles .tile')].map((e) => e.textContent), text: document.getElementById('bpPanel').innerText }))
        check(`${tag}: a table whose unit could not be read and no programme: the claim says so with its filing, and the tile gives the reason`, g.title === "$CHPZ's 10-K for the period ended 30 Sep 2026 gives no amount remaining that can be read, and no authorised amount is found" && g.tiles[0] === 'In its 10-K, its table gives 7.2 shares with no unit' && !/undefined|NaN|\bnull\b|\[object/.test(g.text), g) }
      await open(first)
      check(`${tag}: a stock whose filings were not read for programmes (not a US 10-K or 10-Q filer) has no programme panel`, !(await page.isVisible('#bpPanel')) && /not a US 10-K or 10-Q filer/.test(detailOf(first.sym).bp.none))
      check(`${tag}: a stock computed before the switch names no statements source`, !/Statements:/.test((await (async () => { await open(first); return page.textContent('#modelsSrc') })())))
      for (const o of whys) {
        await open(o)
        const why = detailOf(o.sym).debt.none, got = await page.evaluate(() => ({ title: document.getElementById('debtTitle').textContent, sub: document.getElementById('debtSub').textContent, tiles: document.querySelectorAll('#debtTiles .tile').length, bars: document.querySelectorAll('#debtSvg rect').length, text: document.getElementById('debtPanel').innerText }))
        check(`${tag}: a heavy-debt stock without filed figures says why (${why.slice(0, 28)}…) and draws nothing`, (await page.isVisible('#debtPanel')) && got.title === `$${o.s}'s debt and cash are not drawn from its SEC filings` && got.sub === `${why}.` && got.tiles === 0 && got.bars === 0 && !/undefined|NaN|\bnull\b/.test(got.text), got)
      }
      check(`${tag}: the two reasons are the filed one and the never-read one`, whys.length === 2 && whys.some((o) => /IFRS/.test(detailOf(o.sym).debt.none)) && whys.some((o) => /not been read/.test(detailOf(o.sym).debt.none)), whys.map((o) => detailOf(o.sym).debt.none))
      // rule H: a stock cut at the sale of most of its business, with 26 months since: no verdict, the evidence in the sentence
      const cutS = snap.stocks.find((o) => o.s === 'CUTZ'), cutD = detailOf(cutS.sym)
      await open(cutS)
      const cv = await page.evaluate(() => ({ title: document.getElementById('valTitle').textContent, sub: document.getElementById('valSub').textContent, pe: [...document.querySelectorAll('#models .model')].find((m) => /P\/E against its own history/.test(m.textContent))?.querySelector('.mwhy')?.textContent }))
      const SENT = 'Until July 2024 this listing was Oldco N.V.; Cutz Group N.V. has traded as itself for 26 months since October 2024: too few to know its usual range (36 are needed)'
      check(`${tag}: a stock whose business changed shows no valuation verdict, with what the listing was before and how long since`, cutD.ch.cut === SENT && /^No valuation history is charted for \$CUTZ$/.test(cv.title) && cv.sub === `${SENT}.` && cv.pe === SENT && (await seen('stockView')).leak === null && (await noScroll()), cv)
      // rule P: an AI-infrastructure stock is valued on its contracts: no Aziz Value, not ranked, its own panel
      const gpu = snap.stocks.find((o) => o.s === 'GPUZ'), gd = detailOf(gpu.sym)
      check(`${tag}: an AI-infrastructure stock has no Aziz Value and is not ranked, with the reason as its note`, gpu.az == null && gpu.pr === 'ai' && gpu.note.startsWith('Valued on its contracts, not its past') && gd.ct.peers.length === 2, [gpu.az, gpu.note])
      await open(gpu)
      const cp = await page.evaluate(() => ({ vis: !document.getElementById('ctPanel').hidden, after: document.getElementById('ctPanel').previousElementSibling.querySelector('#sfv') ? 'card' : document.getElementById('ctPanel').previousElementSibling.id, title: document.getElementById('ctTitle').textContent, sub: document.getElementById('ctSub').textContent, bars: [...document.querySelectorAll('#ctSvg rect')].map((r) => r.getAttribute('fill')), tiles: [...document.querySelectorAll('#ctTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), me: [...document.querySelectorAll('#ctPeers .me')].map((e) => e.textContent), cells: document.querySelectorAll('#ctPeers > div').length, src: document.getElementById('ctSrc').textContent, card: document.querySelector('#sfv').textContent, keys: document.getElementById('keys').textContent, text: document.getElementById('ctPanel').innerText }))
      // EV = 30B + 2B = 32B; backlog 40B (the company's) -> 0.80x; the landlord: 10B + 3B over 39B tagged = 0.33x: GPUZ is the higher of two
      check(`${tag}: its panel follows the card, its title EV over backlog against the other members, one accent bar`, cp.vis && cp.after === 'card' && cp.title === "$GPUZ's enterprise value is 0.80× its contracted backlog, the highest of the 2 AI-infrastructure stocks with a backlog read" && cp.bars.length === 2 && cp.bars.filter((f) => f !== cp.bars[0] || true).length === 2 && new Set(cp.bars).size === 2 && /is a GPU cloud .* for 17 months, since Jul 2025.*no Aziz Value and is not ranked/.test(cp.sub), [cp.title, cp.sub, cp.bars])
      check(`${tag}: its three tiles are the backlog (the company's figure and the tagged one), net debt with its date, and capital spending per $1 of operating cash`, cp.tiles.length === 3 && /^\$40\.0B Contracted backlog, the company's own figure: revenue backlog \(8-K filed 10 Nov 2026\); tagged in its filings: \$39\.0B \(remaining performance obligations \$39\.0B at 30 Sep 2026\)$/.test(cp.tiles[0]) && /^\$2\.00B Net debt at 30 Sep 2026: borrowings \$3\.00B less cash \$1\.00B \(10-Q\); 0\.07× its market value$/.test(cp.tiles[1]) && /^\$4\.00 spent on equipment and buildings for every \$1 of cash from operations over the 12 months to 30 Sep 2026/.test(cp.tiles[2]), cp.tiles)
      check(`${tag}: the members table compares both, this stock in the accent, with the analysts' target still among the key numbers`, cp.cells === 15 && cp.me[0] === '$GPUZ · cloud' && cp.me[1] === '0.80×' && cp.me[2] === '6.40×' && cp.me[3] === '5.33×' && /Analysts' 1-year target/.test(cp.keys) && /not on its past/.test(cp.sub) && /Filed figures, not advice/.test(cp.src) && !/undefined|NaN|\bnull\b|\[object/.test(cp.text) && (await seen('stockView')).leak === null && (await noScroll()), [cp.me, cp.cells, /Analysts' 1-year target/.test(cp.keys), /not on its past/.test(cp.sub), /Filed figures, not advice/.test(cp.src), cp.text.match(/undefined|NaN|\bnull\b|\[object/)?.[0], await seen('stockView'), await noScroll()])
      const dcl = snap.stocks.find((o) => o.s === 'DCLZ'); await open(dcl)
      check(`${tag}: a member with no pivot quarter yet says so in its valuation panel`, /^Its AI and data-centre revenue has not yet been half of its sales in any quarter \(22% in the quarter to 2026-09-30\)/.test(await page.textContent('#valSub')) && (await page.isVisible('#ctPanel')) && /only leases already begun|tagged in its filings/.test(await page.textContent('#ctTiles')), await page.textContent('#valSub'))
      // rule T: a bitcoin-treasury company valued on its net asset value
      const btc = snap.stocks.find((o) => o.s === 'BTCZ'), bd = detailOf(btc.sym)
      // NAV = 1,000,000 x 90,000 = 90B + other (95B - 1M x 95,000 = 0) + 2B - 8B - 6B = 78B / 400M = $195 a share; mNAV 120 / 195 = 0.615
      check(`${tag}: a treasury company's Aziz Value is its net asset value per share`, btc.az === 195 && btc.pr === 'treasury' && bd.tr.mnav === 0.615 && bd.models[0].k === 'nav' && bd.models[0].used, [btc.az, bd.tr.mnav])
      await open(btc)
      const tp = await page.evaluate(() => ({ vis: !document.getElementById('trPanel').hidden, title: document.getElementById('trTitle').textContent, bars: [...document.querySelectorAll('#trSvg rect')].map((r) => r.getAttribute('fill')), svg: document.getElementById('trSvg').textContent, tiles: [...document.querySelectorAll('#trTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), src: document.getElementById('trSrc').textContent, text: document.getElementById('trPanel').innerText, ct: !document.getElementById('ctPanel').hidden }))
      check(`${tag}: its panel's title is the mNAV with the NAV a share, the parts in grey and the NAV in the accent`, tp.vis && !tp.ct && tp.title === '$BTCZ trades at 0.62 times its net asset value of $195.00 a share' && tp.bars.length === 5 && new Set(tp.bars.slice(0, 4)).size === 1 && tp.bars[4] !== tp.bars[0] && /Bitcoin held/.test(tp.svg) && /Price \$120\.00/.test(tp.svg), [tp.title, tp.bars])
      check(`${tag}: its tiles are the coins held, the mNAV and what is owed ahead of shareholders, with the filing and the price source`, tp.tiles.length === 3 && /^1,000,000 bitcoin held at 30 Sep 2026 \(its 10-Q\), worth \$90\.0B at \$90,000 a coin on 26 Nov 2026$/.test(tp.tiles[0]) && /^0\.62× mNAV/.test(tp.tiles[1]) && /^\$14\.0B ahead of shareholders: debt \$8\.00B and preferred stock \$6\.00B/.test(tp.tiles[2]) && /FRED CBBTCUSD/.test(tp.src) && /CryptoAssetNumberOfUnits/.test(tp.src) && !/undefined|NaN|\bnull\b|\[object/.test(tp.text) && (await noScroll()), tp.tiles)
      // rule B: a drug developer is valued on its cash and runway: no Aziz Value, not ranked, its own panel after the card
      const bio = snap.stocks.find((o) => o.s === 'BIOZ'), bdd = detailOf(bio.sym)
      // POST-HOC 2026-12-06 (rule V3, every.js): with sales, it is valued on its sales models alone; its cash panel stays
      check(`${tag}: a drug developer with sales is valued on its sales alone (rule V3), its cash panel kept`, bio.az > 0 && bio.pr === 'B' && bio.note == null && bio.fb?.[0]?.k === 'V3' && bdd.sc.months === 24 && bdd.models.filter((m) => m.used).every((m) => ['ps', 'fps', 'pgp', 'rdcf', 'peerPS'].includes(m.k)), [bio.az, bio.pr, bio.note, bdd.sc?.months])
      await open(bio)
      const scp = await page.evaluate(() => ({ vis: !document.getElementById('scPanel').hidden, after: document.getElementById('scPanel').previousElementSibling.id, eye: document.getElementById('scEye').textContent, title: document.getElementById('scTitle').textContent, sub: document.getElementById('scSub').textContent, tiles: [...document.querySelectorAll('#scTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), src: document.getElementById('scSrc').textContent, text: document.getElementById('scPanel').innerText, card: document.querySelector('#sfv').textContent, ct: !document.getElementById('ctPanel').hidden, pe: [...document.querySelectorAll('#models .model')].find((m) => /P\/S against its own history/.test(m.textContent))?.querySelector('.mwhy')?.textContent }))
      // cash 1.2B over 100M shares = $12.00; less borrowings 0.2B = $10.00; 12 x 1.2B / 0.6B burn = 24 months
      check(`${tag}: its panel's claim is the months of cash at its burn, with three tiles and the filings in its source line`, scp.vis && !scp.ct && scp.title === "$BIOZ has 24 months of cash at its last 12 months' burn" && scp.eye === 'Cash and runway: its pipeline is not priced by its filings' && /drug developer before steady profits: its pipeline is not priced by its filings, so its Aziz Value counts its sales alone \(rule V3\)/.test(scp.sub) && scp.tiles.length === 3 && /^\$12\.00 cash and short-term investments a share: \$1\.20B at 30 Sep 2026 over 100\.0M shares$/.test(scp.tiles[0]) && /^\$10\.00 net cash a share, after borrowings of \$200M/.test(scp.tiles[1]) && /^\$500M spent on research and development over the 12 months to 30 Sep 2026, while its operations used \$600M of cash$/.test(scp.tiles[2]) && /its 10-Q for 30 Sep 2026 \(filed 6 Nov 2026\)/.test(scp.src) && /SIC 2836/.test(scp.src) && /Filed figures, not advice/.test(scp.src), [scp.title, scp.sub, scp.tiles, scp.src])
      check(`${tag}: the drug developer's page says why it is valued on its sales alone, nothing unformatted`, /Why on its sales alone\. Valued on its sales alone: its drug pipeline is not priced by its filings \(rule B\)/.test(await page.textContent('#whyLine')) && /priced .* its Aziz Value of \$88\.40/.test(scp.card) && !/undefined|NaN|\bnull\b|\[object/.test(scp.text) && (await seen('stockView')).leak === null && (await noScroll()), [scp.pe, scp.card])
      // rule E: an oil producer on its three through-cycle models
      const oil = snap.stocks.find((o) => o.s === 'OILZ'), od = detailOf(oil.sym), om = Object.fromEntries(od.models.map((m) => [m.k, m]))
      const three = [om.pen10, om.nm, om.ps].filter((m) => m.used)
      check(`${tag}: an oil producer's Aziz Value is the plain mean of its counted through-cycle models; spot P/E and DCF are not counted`, oil.pr === 'E' && three.length >= 2 && Math.abs(oil.az - three.reduce((a, m) => a + m.v, 0) / three.length) < 0.01 * oil.az && !om.pe.used && /commodity price as permanent/.test(om.pe.why) && !om.dcf.used && om.res.v === 80 && !om.res.used, [oil.az, three.map((m) => [m.k, m.v]), om.pe, om.res])
      await open(oil)
      const ep = await page.evaluate(() => ({ sc: !document.getElementById('scPanel').hidden, card: document.querySelector('#sfv').textContent, tiles: document.getElementById('modelsTiles').textContent, res: [...document.querySelectorAll('#models .model')].find((m) => /Reserve value per share/.test(m.textContent))?.textContent, text: document.getElementById('modelsPanel').innerText, fams: [...document.querySelectorAll('#models .fam span')].map((e) => e.textContent) }))
      // review 2026-12-01, finding 8: rule E averages its models, so its family lines carry no average that is not used
      check(`${tag}: under rule E the family lines give no family average, and say the models are averaged`, ep.fams.some((f) => /^\d counted models?; rule E averages the models, not the approaches$/.test(f)) && !ep.fams.some((f) => /\$/.test(f)), ep.fams)
      check(`${tag}: its page says the three through-cycle models, shows the reserve value as not counted, and no cash panel`, !ep.sc && /plain average of its \d through-cycle models \(rule E/.test(ep.card) && /plain average of its \d counted through-cycle models \(rule E\)/.test(ep.tiles) && /not counted/.test(ep.res ?? '') && /The price is 1\.\d\d times this value/.test(ep.res ?? '') && !/undefined|NaN|\bnull\b|\[object/.test(ep.text) && (await noScroll()), [ep.card, ep.tiles, ep.res])
      // rule S: a chip maker's Aziz Value is its gross profit against its own history, with one plain line under the card
      const chp = snap.stocks.find((o) => o.s === 'CHPZ'), cd = detailOf(chp.sym), cm = Object.fromEntries(cd.models.map((m) => [m.k, m]))
      check(`${tag}: a chip maker's Aziz Value is gross profit against its own history; every other model is shown, not counted, with the backtest's reason`, chp.pr === 'S' && chp.az > 0 && Math.abs(chp.az - cm.pgp.v) < 1e-3 && cm.pgp.used && chp.u === 1 && cd.models.filter((m) => m.k !== 'pgp').every((m) => !m.used && /^Backtest 2010–2025: for semiconductors, gross profit against its own history landed closest to the price a year later; this model did not/.test(m.why)) && cm.pe.v > 0, [chp.az, cm.pgp, cm.pe])
      await open(chp)
      const semiP = await page.evaluate(() => { const n = document.getElementById("sfvNote"); return { vis: !!n.offsetParent, after: n.previousElementSibling.id, text: n.textContent, card: document.querySelector('#sfv').textContent, tiles: document.getElementById('modelsTiles').textContent, all: document.getElementById('stockView').innerText } })
      check(`${tag}: its page has the one plain line under the card, and the card and tiles say the one model`, semiP.vis && semiP.after === "sfv" && semiP.text === 'For semiconductors, Aziz Value is gross profit against its own history: in a 15-year test it came closest to the price a year later (a typical miss of 57%, against 71% before). It does not pick winners.' && /Aziz Value is gross profit against its own history; the other models are shown, not counted/.test(semiP.card) && /gross profit against its own history, the one counted model/.test(semiP.tiles) && !/undefined|NaN|\bnull\b|\[object/.test(semiP.all) && (await noScroll()), [semiP.text, semiP.card, semiP.tiles])
      await open(oil)
      check(`${tag}: a stock outside the group has no such line`, await page.evaluate(() => !document.getElementById('sfvNote').offsetParent))
      // rule L: an early valuation against listed peers, shown with its gap, not ranked; its panel after the card
      const ny = snap.stocks.find((o) => o.s === 'NEWZ'), nyd = detailOf(ny.sym), ly = nyd.ly
      check(`${tag}: a company listed recently has an early valuation (the mean of its two legs), shown and not ranked`, ny.pr === 'L' && ny.sus && ny.az > 0 && Math.abs(ny.az - (ly.legs[0].v + ly.legs[1].v) / 2) < 1e-9 && /^An early valuation/.test(ny.note) && nyd.models.filter((m) => m.used).map((m) => m.k).join() === 'lt,lf' && !(await page.evaluate(() => [...document.querySelectorAll('#rows .row')].some((r) => /\$NEWZ/.test(r.textContent) && /below|above/.test(r.textContent)))), [ny.az, ny.sus, ny.note])
      await open(ny)
      const lp = await page.evaluate(() => ({ vis: !document.getElementById('lyPanel').hidden, title: document.getElementById('lyTitle').textContent, sub: document.getElementById('lySub').textContent, disc: document.getElementById('lyDisc').offsetParent ? document.getElementById('lyDisc').textContent : null, tiles: [...document.querySelectorAll('#lyTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), grp: [...document.querySelectorAll('#lyPeers .grp')].map((e) => e.textContent), md: [...document.querySelectorAll('#lyPeers .md')].map((e) => e.textContent), cells: document.querySelectorAll('#lyPeers > div').length, src: document.getElementById('lySrc').textContent, text: document.getElementById('lyPanel').innerText, card: document.querySelector('#sfv h2').textContent, cardText: document.querySelector('#sfv').textContent, shot: !document.getElementById('shot').offsetParent }))
      const nyGap = Math.abs(100 * (ny.c / ny.az - 1)).toFixed(0)
      check(`${tag}: its card names the early valuation and the gap`, lp.card === `$NEWZ is priced ${nyGap}% ${ny.c < ny.az ? 'below' : 'above'} its early valuation of $${ny.az.toFixed(2)}` && /not ranked until a backtest supports the rule/.test(lp.cardText), [lp.card, lp.cardText.slice(0, 200)])
      check(`${tag}: its panel's claim is the sales its price needs, the sub says it is not backtested and why, the disclosure line is there`, lp.vis && lp.title === `At its peers' sales multiple, $NEWZ's price needs ${ly.ratio.toFixed(1)} times the sales of its last four quarters` && /not backtested: prices for past newly listed companies are not available here/.test(lp.sub) && /no analyst consensus is saved for \$NEWZ/.test(lp.sub) && /Listed 12 Jun 2026 at \$40\.00/.test(lp.sub) && lp.disc === 'Disclosure: a test line about who makes the assistant.', [lp.title, lp.sub, lp.disc])
      check(`${tag}: its tiles are the two legs and the sales the price needs; the table has each segment, its peers and the medians in the accent`, lp.tiles.length === 3 && /^\$\d+\.\d\d Trailing leg, the last four quarters' sales: \$5\.70B × /.test(lp.tiles[0]) && /^\$\d+\.\d\d Forward leg, the latest quarter × 4: \$8\.00B × /.test(lp.tiles[1]) && /Shown, not counted$/.test(lp.tiles[2]) && lp.grp.length === 2 && /^Launch: 35% of its last four quarters' sales, 25% of its latest quarter's$/.test(lp.grp[0]) && lp.md.some((t) => /^Median, Launch \(5 and 6 peers\)$/.test(t)) && lp.md.includes("Weighted by its segments' sales") && /over 100: left out/.test(lp.text) && /Q3 2026 \$2\.00B \(10-Q 000000000-26-000003/.test(lp.src) && /Segments: 10-Q test, Note 18\./.test(lp.src) && lp.shot, [lp.tiles, lp.grp, lp.md, lp.src.slice(0, 300)])
      check(`${tag}: nothing unformatted on its page, no sideways scroll`, !/undefined|NaN|\bnull\b|\[object/.test(lp.text) && (await seen('stockView')).leak === null && (await noScroll()), lp.text.slice(0, 200))
      const np = snap.stocks.find((o) => o.s === 'NOPZ')
      await open(np)
      const npp = await page.evaluate(() => ({ vis: !document.getElementById('lyPanel').hidden, title: document.getElementById('lyTitle').textContent, sub: document.getElementById('lySub').textContent, tiles: document.querySelectorAll('#lyTiles .tile').length, rows: document.querySelectorAll('#lyPeers > div').length, card: document.querySelector('#sfv').textContent, text: document.getElementById('stockView').innerText }))
      check(`${tag}: one with no peer list says so, with no value and no table`, np.pr === 'L' && np.az == null && !np.sus && npp.vis && npp.title === '$NOPZ is listed recently and has no early valuation yet' && /No hand-read list of listed peers exists for it yet/.test(npp.sub) && npp.tiles === 0 && npp.rows === 0 && /has no Aziz Value/.test(npp.card) && !/undefined|NaN|\bnull\b|\[object/.test(npp.text) && (await noScroll()), [npp.title, npp.sub, npp.card.slice(0, 160)])
      // the Shariah panel: the stocks page's verdict, its readings, its reasons and its calculator, for each kind of verdict
      const lastOf = (pred) => { const c = snap.stocks.find(pred); return snap.stocks.findLast((x) => x.sym === c.sym) }
      const shPanel = () => page.evaluate(() => { const p = document.getElementById('shPanel'), q = (s) => [...p.querySelectorAll(s)]; return { after: p.previousElementSibling.id, title: document.getElementById('shTitle').textContent, why: q('#shWhy .ar').map((e) => e.textContent), rtl: q('.ar').every((e) => e.dir === 'rtl' && getComputedStyle(e).direction === 'rtl'),
        rows: q('#shRows .shr:not(.th)').map((r) => ({ id: r.dataset.r, name: r.querySelector('b').textContent, value: r.querySelector('.mv').textContent, verdict: r.querySelector('.st').textContent, accent: r.querySelector('.st').classList.contains('on'), det: r.querySelector('.ar')?.textContent ?? '' })), head: q('#shRows .shr.th span').map((e) => e.textContent).join('|'),
        calc: !!document.getElementById('shN'), src: document.getElementById('shSrc').textContent, notes: q('#shNotes details p').map((e) => e.textContent), sell: /within 90 days/.test(document.getElementById('shWhy').textContent), text: p.innerText, sig: [...document.querySelectorAll('#sigList .sg')].map((e) => e.innerText).find((t) => /^Shariah-compliant/.test(t)) ?? '' } })
      const amount = async (n) => { await page.fill('#shN', String(n)); await page.waitForTimeout(100); return page.textContent('#shOut') }
      const clean = (t) => !/undefined|NaN|\bnull\b|\[object/.test(t)
      const good = lastOf((o) => o.sh === 'm'); await open(good)
      let sp = await shPanel(), sd = detailOf(good.sym).shariah
      check(`${tag}: a compliant stock's Shariah panel follows the signals, the debt panel and the wind-up panel, its title the verdict in English and Arabic with the two ratios against their limits`, sp.after === 'tgPanel' && sp.title === `$${good.s} is compliant with purification (مختلط جائز): its interest-bearing debt is 12.3% of its market value against a 30% limit, and its interest income 1.09% of its revenue against 5%`, sp.title)
      check(`${tag}: the readings table has the four readings, each with its value, its limit and its verdict`, sp.head === 'Reading|Value|Against its limit' && sp.rows.map((r) => r.id).join() === 'act,debt,int,pur' && /^Activity its SEC industry: Testing$/.test(sp.rows[0].name) && sp.rows[0].verdict === 'permissible' && /limit 30%$/.test(sp.rows[1].name) && sp.rows[1].value === '12.3%' && sp.rows[1].verdict === 'within the limit' && sp.rows[1].accent && /limit 5%$/.test(sp.rows[2].name) && sp.rows[2].value === '1.09%' && sp.rows[2].verdict === 'within the limit' && sp.rows[3].value === '$0.0434' && sp.rows[3].verdict === '', sp.rows)
      check(`${tag}: the stocks page's own Arabic sentences are all there, set right to left`, sp.rtl && sp.why[0] === sd.why && sp.rows.every((r, i) => r.det === sd.rows[i].det) && JSON.stringify(sp.notes) === JSON.stringify([sd.dates, ...sd.notes]), [sp.why, sp.notes])
      check(`${tag}: the calculator multiplies the shares by the page's amount per share and rounds to cents`, sp.calc && (await amount(250)) === `$${(250 * sd.calc.pps).toFixed(2)} to purify for this quarter` && (await amount(250)) === '$10.86 to purify for this quarter' && (await amount(0.5)) === '$0.02 to purify for this quarter' && (await amount(0)) === '' && (await amount(-3)) === '', await amount(250))
      check(`${tag}: the dates of the data are printed, and the Shariah signal applies`, /Statements: the quarter ended 26 Jul 2026 \(Form 10-Q, filed 26 Aug 2026\)\. Average price in the quarter \$209\.13, over 62 trading days, from the saved daily prices\./.test(sp.src) && /SEC figures read 27 Nov 2026/.test(sp.src) && sp.sig === '' && clean(sp.text) && (await noScroll()), [sp.src, sp.sig.slice(0, 120)])
      const badS = lastOf((o) => o.sh === 'x'); await open(badS); sp = await shPanel(); sd = detailOf(badS.sym).shariah
      check(`${tag}: a non-compliant stock names the reading that failed, keeps the page's reason and the 90-day rule, and takes no accent`, sp.title === `$${badS.s} is not compliant (غير جائز): its interest-bearing debt is 98.2% of its market value, over the 30% limit` && sp.why[0] === 'ما يجوز: الديون فوق 30٪.' && sp.sell && sp.rows[1].verdict === 'over the limit' && !sp.rows[1].accent && sp.notes[0] === sd.sell && sp.sig === '' && (await amount(1000)) === '$37.17 to purify for this quarter' && clean(sp.text), [sp.title, sp.why, sp.sig.slice(0, 80)])
      const unkS = lastOf((o) => o.m === 'us' && o.sh === 'u'); await open(unkS); sp = await shPanel(); sd = detailOf(unkS.sym).shariah
      check(`${tag}: a stock that cannot be judged stays «ما ينحكم» with the page's reason, and neither passes nor fails`, sp.title === `$${unkS.s} cannot be judged (ما ينحكم): the screen lacks its full interest income: the confirmed part is under 5%, but interest inside its revenue or on its loans could take it over` && sp.why[0] === sd.why && sp.rows[1].value === '0.5% to 5.6%' && sp.rows[1].verdict === 'not settled' && sp.rows[2].verdict === 'no figure' && !sp.rows.slice(1).some((r) => r.accent) && sp.rows[3].value === 'at least $0.1060' && sp.sig === '' && (await amount(75)) === 'At least $7.95 to purify for this quarter' && /52-week low and high \(\$139\.57 to \$432\.32\)/.test(sp.src) && clean(sp.text), [sp.title, sp.rows, sp.sig.slice(0, 120)])
      const pureS = lastOf((o) => o.sh === 'p'); await open(pureS); sp = await shPanel()
      check(`${tag}: a pure stock says so, with the Arabic word whole`, sp.title === `$${pureS.s} is compliant and pure (حلال (نقي)): its statements show no interest-bearing debt and no interest income` && sp.sig === '' && clean(sp.text), sp.title)
      const noneS = lastOf((o) => o.m === 'us' && o.sh == null); await open(noneS); sp = await shPanel()
      check(`${tag}: a stock the stocks page shows no verdict for says so, and that is not a pass`, sp.title === `No Shariah verdict is saved for $${noneS.s}` && sp.rows.length === 0 && !sp.calc && /No verdict is not a pass/.test(sp.text) && sp.sig === '' && clean(sp.text), [sp.title, sp.sig.slice(0, 100)])
      const saS = lastOf((o) => o.m === 'sa' && o.sh === 'u'); await open(saS); sp = await shPanel()
      check(`${tag}: a Saudi stock cannot be judged, with the page's own sentence`, sp.title === `$${saS.s} cannot be judged (ما ينحكم): no source of Saudi company statements gives interest income and debt yet` && sp.why[0] === SH_SAUDI.why && sp.rows.length === 0 && !sp.calc && clean(sp.text) && (await noScroll()), [sp.title, sp.why])
      const saR = lastOf((o) => o.m === 'sa' && o.sh === 'r'); await open(saR); sp = await shPanel()
      check(`${tag}: a Saudi stock on Al Rajhi's own list is compliant, says the list and its quarter, and works out no purification`, sp.title === `$${saR.s} is compliant on Al Rajhi Capital's list (متوافق (قائمة الراجحي)): Al Rajhi Capital's own list of Saudi companies for the third quarter of 2026 lists it as compliant` && sp.why[0] === SH_SAUDI_R.why && sp.rows.length === 0 && !sp.calc && clean(sp.text) && (await noScroll()), [sp.title, sp.why])
      // the funds page
      // a company that no longer trades: the line at the top saying what happened, the filing, and only the card under it
      for (const [sym, want, succ] of [['NASDAQ:TGTZ', DL_IN.line, null], ['NYSE:OLDZ', DL_GONE.line, DL_SUCC]]) {
        await open({ sym })
        const g = await page.evaluate(() => ({ line: document.getElementById('dlLine').textContent, vis: !!document.getElementById('dlLine').offsetParent, href: document.querySelector('#dlLine a')?.href, next: document.querySelector('#dlLine a[href^="#s-"]')?.getAttribute('href') ?? null, panels: [...document.querySelectorAll('#stockView section.panel')].filter((e) => e.offsetParent).map((e) => e.id), claim: document.querySelector('#sfv h2').textContent, card: document.getElementById('sfv').textContent, shot: !document.getElementById('shot').offsetParent }))
        check(`${tag}: ${sym}, which no longer trades, opens on the line saying what happened, its filing, ${succ ? 'a link to its successor, ' : ''}no Aziz Value and only the card`, g.vis && g.line.startsWith(want) && /Read the filing\./.test(g.line) && g.href === DL_IN.src.url && g.next === (succ ? `#s-${succ.replace(/[^A-Za-z0-9]/g, '-')}` : null) && JSON.stringify(g.panels) === '["cardPanel"]' && g.claim === `$${sym.split(':')[1]} has no Aziz Value` && g.card.includes(`${(sym === 'NASDAQ:TGTZ' ? DL_IN : DL_GONE).short}.`) && g.shot, g)
        check(`${tag}: ${sym}'s page: nothing unformatted, no sideways scroll`, (await seen('stockView')).leak === null && (await noScroll()), await seen('stockView'))
      }
      await open(snap.stocks.find((o) => o.sym === DL_SUCC))
      check(`${tag}: a normal stock's page has no such line and all its panels`, !(await page.isVisible('#dlLine')) && (await page.locator('#stockView section.panel:visible').count()) > 5)
      // plan B10 (2026-12-06): the stock file, five pages printed as a PDF in Arabic (right to left) or English, from the
      // numbers the stock's page holds. Five kinds of stock, both languages: every page there, no text out of its page or
      // cut by its box, nothing unformatted, the key numbers the same as on the stock's page, and the page put back after
      // printing (the page shows the last row of a ticker two fixture stocks share, so each kind is picked as lastOf picks it).
      // window.print is stubbed; the desktop visit also prints the first one to a real PDF.
      const sfKinds = [['a full stock', first], ['a Saudi stock', lastOf((o) => o.m === 'sa' && o.sh === 'u')], ['a Saudi stock on Al Rajhi\'s list', lastOf((o) => o.sh === 'r')], ['a stock with no 2008-2009 record', lastOf((o) => o.m === 'us' && detailOf(o.sym).rc?.none && o.sh === 'm' && o.sym !== first.sym)],
        ['a stock that is not permissible', lastOf((o) => o.sh === 'x')], ['a foreign filer', lastOf((o) => o.sym === 'NYSE:FRNZ')]]
      const sfLogs = logs.length
      for (const [kind, o] of sfKinds) for (const lang of ['ar', 'en']) {
        const dt = detailOf(o.sym)
        await open(o)
        await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1 } })
        const shown = await page.isVisible(lang === 'ar' ? '#sfAr' : '#sfEn')
        await page.click(lang === 'ar' ? '#sfAr' : '#sfEn'); await page.waitForTimeout(250)
        await page.emulateMedia({ media: 'print' })
        const f = await page.evaluate(() => {
          const out = [], box = document.getElementById('sfile'), pages = [...box.querySelectorAll('.sfp')], q = (s) => box.querySelector(s)?.textContent.trim() ?? null
          pages.forEach((pg, n) => {
            const R = pg.getBoundingClientRect(), main = pg.querySelector('.sfmain')
            if (Math.round(R.width) !== 1280 || Math.round(R.height) !== 720) out.push(`p${n + 1} is ${R.width}x${R.height}`)
            if (main.scrollHeight > main.clientHeight + 1) out.push(`p${n + 1} overflows by ${main.scrollHeight - main.clientHeight}px`)
            const tw = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT)
            for (let t = tw.nextNode(); t; t = tw.nextNode()) {
              if (!t.textContent.trim()) continue
              const rg = document.createRange(); rg.selectNodeContents(t); const rs = [...rg.getClientRects()].filter((r) => r.width)
              const outside = (B, pad = 1) => rs.some((r) => r.left < B.left - pad || r.right > B.right + pad || r.top < B.top - pad || r.bottom > B.bottom + pad)
              if (outside(R)) out.push(`p${n + 1} out of its page: ${t.textContent.slice(0, 30)}`)
              const ch = t.parentElement.closest('.chart'); if (ch && rs.some((r) => r.left < ch.getBoundingClientRect().left - 1 || r.right > ch.getBoundingClientRect().right + 1)) out.push(`p${n + 1} out of its chart's column: ${t.textContent.slice(0, 30)}`)
              for (let el = t.parentElement; el && el !== pg; el = el.parentElement) if (el.tagName === 'foreignObject' || getComputedStyle(el).overflow === 'hidden') { if (outside(el.getBoundingClientRect())) out.push(`p${n + 1} cut: ${t.textContent.slice(0, 30)}`); break }
            }
          })
          return { n: pages.length, out, dir: box.dir, printed: window.__printed, leak: (box.textContent.match(/undefined|NaN|\bnull\b|\[object/) ?? [null])[0], text: box.textContent, foot: q('.sfp footer'),
            price: q('[data-k=price] b'), az: q('[data-k=az] b'), shEm: q('[data-k=sh] em'), purBig: q('[data-k=pur] > b'), ratio: q('[data-k=ratio] b'), buy: q('[data-k=buy] b'), mid: q('[data-k=t-mid] b'), none: [...pages].map((pg) => !!pg.querySelector('.sfnone')) }
        })
        await page.emulateMedia({ media: 'screen' })
        const sp = await page.evaluate(() => ({ px: document.querySelector('#hubPx b')?.textContent ?? null, card: document.getElementById('sfv').textContent, pur: document.querySelector('#shRows [data-r=pur] .mv')?.textContent ?? null, purAr: document.querySelector('#shRows [data-r=pur] .ar')?.textContent ?? '', rc: document.getElementById('rcTitle').textContent, mid: document.querySelector('#valWhatBody .zc.on span')?.textContent ?? '' }))
        const t2 = `${tag}: the stock file of ${kind} ($${o.s}), ${lang === 'ar' ? 'Arabic' : 'English'}`
        check(`${t2}: the button prints five pages of 1280×720, ${lang === 'ar' ? 'right to left' : 'left to right'}, nothing out of its page, cut or unformatted`, shown && f.printed === 1 && f.n === 5 && f.dir === (lang === 'ar' ? 'rtl' : 'ltr') && !f.out.length && f.leak === null && (lang === 'en' || /[؀-ۿ]/.test(f.foot)), { ...f, text: undefined })
        const purNum = sp.pur?.match(/\$[\d.]+/)?.[0]
        check(`${t2}: its price, Aziz Value and purification are the stock page's own`, (o.c > 0 ? f.price === sp.px : true) && (o.az > 0 ? sp.card.includes(f.az) : true) && (purNum ? f.text.includes(purNum) && (o.sh !== 'm' || (f.purBig.includes(purNum) && sp.purAr.includes(f.ratio))) : true) && (!f.buy || sp.rc.includes(f.buy)) && (!f.mid || sp.mid.startsWith(f.mid)), { f: { price: f.price, az: f.az, purBig: f.purBig, ratio: f.ratio, buy: f.buy, mid: f.mid }, sp })
        if (kind === 'a Saudi stock') check(`${t2}: the pages it has no data for say why, and its verdict is the stocks page's own sentence`, f.none[1] && f.none[3] && f.text.includes(dt.shariah.why) && (lang === 'ar' || f.text.includes(dt.rc.none)), f.none)
        if (kind === 'a stock with no 2008-2009 record') check(`${t2}: its recession page says why, in the site's words, and it is compliant with a purification ratio`, f.none[3] && (lang === 'ar' || f.text.includes(dt.rc.none)) && /^\d[\d.]*%$/.test(f.ratio ?? ''), { none: f.none, ratio: f.ratio })
        if (kind === 'a stock that is not permissible') check(`${t2}: it says plainly it is not permissible, with no purification figure in the accent`, f.purBig === null && f.shEm.includes(lang === 'ar' ? 'غير جائز، والتطهير ما يجعله جائز' : 'Not compliant: purification does not make it permissible'), f.shEm)
        if (kind === 'a foreign filer') check(`${t2}: its statements are named as the 6-K it filed`, /6-K/.test(f.foot) && f.ratio != null, f.foot)
        if (kind === 'a full stock' && vp.width > 600) {
          await page.emulateMedia({ media: 'print' })
          const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true })
          const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
          check(`${t2}: Chromium prints it as a 5-page PDF, and the page is put back afterwards`, pages === 5 && (await page.evaluate(() => !document.documentElement.classList.contains('sfile') && !document.getElementById('sfile').innerHTML)), pages)
          await page.emulateMedia({ media: 'screen' })
        } else {
          await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
          check(`${t2}: after printing the page is put back, with no sideways scroll`, await page.evaluate(() => !document.documentElement.classList.contains('sfile') && !document.getElementById('sfile').innerHTML) && (await noScroll()))
        }
      }
      check(`${tag}: the stock files raised no page error`, logs.length === sfLogs, logs.slice(sfLogs))
      await page.evaluate(() => { location.hash = 'all' }); await page.waitForTimeout(500)
      await page.click('#segMarket button[data-v="us"]'); await page.waitForTimeout(300)
      await page.fill('#search', 'Tgtz'); await page.waitForTimeout(150)
      const tgRow = await page.textContent('#rows'), gc = await page.evaluate(() => ({ t: document.getElementById('goneCap').textContent, h: document.querySelector('#goneCap a')?.getAttribute('href') }))
      check(`${tag}: in the list, a stock that no longer trades says why, and the ones swapped out are linked under it`, tgRow.includes(DL_IN.short) && gc.t === `No longer traded, kept to say what happened: $OLDZ (merged with Mergeco Holdings, Inc., now $${DL_SUCC.split(':')[1]}).` && gc.h === '#s-NYSE-OLDZ', [tgRow.slice(0, 200), gc])
      await page.fill('#search', ''); await page.waitForTimeout(150)
      await page.click('#tabFunds'); await page.waitForTimeout(400)
      const fv = () => page.evaluate(() => ({ title: document.querySelector('#fundsBox .claim').textContent, tiles: [...document.querySelectorAll('#fundsBox .tile b')].map((b) => b.textContent).join(), rows: [...document.querySelectorAll('#fundsBox details.fund > summary')].map((r) => [...r.children].map((c) => c.textContent.trim()).join(' ')), none: [...document.querySelectorAll('#fundsBox .hrow.two')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), text: document.getElementById('fundsView').innerText }))
      let fp = await fv()
      check(`${tag}: the funds page lists every fund with its verdict in English and Arabic, its weights, its purification and its date`, (await page.isVisible('#fundsView')) && !(await page.isVisible('#listView')) && (await page.getAttribute('#tabFunds', 'aria-current')) === 'page' && fp.title === '1 of the 3 funds read is compliant with purification (مختلط جائز)' && fp.tiles === '1,1,1' && fp.rows.length === 3
        && /^GOOD Compliant · مختلط جائز (not compliant: )?0\.7% (cannot be judged: )?1\.0% (to purify a quarter: )?at least 0\.048% (holdings as of: )?30 Sep 2026$/.test(fp.rows[0]) && /^BADF Not compliant · غير جائز (not compliant: )?13\.8% /.test(fp.rows[1]) && /^UNKF Cannot be judged · ما ينحكم (not compliant: )?0\.7% (cannot be judged: )?20\.0% (to purify a quarter: )?not known /.test(fp.rows[2]) && fp.none.join() === 'GLD ذهب فعلي، ما فيه شركات', fp)
      const readsBefore = (await page.evaluate(() => window.__reads)).length
      await page.click('details[data-fund="BADF"] > summary'); await page.waitForTimeout(400)
      const fb = await page.evaluate(() => { const d = document.querySelector('details[data-fund="BADF"]'); return { why: d.querySelector('.num').textContent, ar: d.querySelector('.fbody > .ar').textContent, heads: [...d.querySelectorAll('.h3:not(.fhclaim)')].map((h) => h.textContent).join('|'), rows: [...d.querySelectorAll('.hrow:not(.th)')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), text: d.innerText } })
      check(`${tag}: opening a fund reads its holdings and shows its reason, the non-compliant holdings and the largest ones with their weights and verdicts`, (await page.evaluate(() => window.__reads)).length === readsBefore + 1 && (await page.evaluate(() => window.__reads)).at(-1) === `site/d-${bucketOf('fund:BADF')}` && fb.why === 'Not compliant: 13.8% of the fund is in non-compliant shares and instruments, and my rule allows under 5%.' && fb.ar === FUNDS.list[1].why && fb.heads === 'Not compliant holdings (1)|All 3 holdings'
        && fb.rows.length === 4 && /^HPE Hewlett Packard Enterprise Co 0\.48% Not compliant · غير جائز الديون فوق 30٪$/.test(fb.rows[0]) && /^NVDA NVIDIA Corp 15\.47% Compliant · مختلط جائز بمتوسط سعر الربع$/.test(fb.rows[1]) && /^PLTR .* 2\.44% Cannot be judged · ما ينحكم النشاط يحتاج مراجعة$/.test(fb.rows[2]) && /1 of its 3 holdings cannot be judged\. Holdings as in its N-PORT report to the SEC for 30 Sep 2026, filed 25 Nov 2026/.test(fb.text), fb)
      const BADF_CLAIM = 'BADF has been not compliant since its report of 30 Jun 2026; in the report before, 31 Mar 2026, it was compliant, with purification'
      const hRows = (sel) => page.evaluate((q) => [...document.querySelectorAll(`${q} .fhist .frow:not(.th)`)].map((r) => [...r.children].map((c) => c.textContent.trim()).join(' ')), sel)
      const hb = await hRows('details[data-fund="BADF"]')
      check(`${tag}: an opened fund shows its verdict report by report, the claim saying since when the latest verdict holds and what it was before (plan N4)`, (await page.textContent('details[data-fund="BADF"] .fhclaim')) === BADF_CLAIM && hb.length === 4
        // review 2026-12-07 (POST-HOC): the latest row carries the card's own figures (13.8%, 1.0%, 0.048%), not the 19.0%,
        // 1.2% and 0.050% the history fixture saved for that report: the history file can be older than the fund data
        && /^Sep 2026 Not compliant · غير جائز (not compliant: )?13\.8% (cannot be judged: )?1\.0% (to purify a quarter: )?at least 0\.048% (filed: )?25 Nov 2026$/.test(hb[0])
        && /^Mar 2026 Compliant · مختلط جائز (not compliant: )?2\.0% (cannot be judged: )?1\.0% (to purify a quarter: )?0\.123% (filed: )?28 May 2026$/.test(hb[2])
        && /— \(figures for 30%\)/.test(hb[3]), [await page.textContent('details[data-fund="BADF"] .fhclaim').catch(() => null), hb])
      await page.fill('#fhQ', '$badf'); await page.waitForTimeout(300)
      const hq = await page.evaluate(() => document.querySelector('#fhOut .fhclaim')?.textContent)
      await page.fill('#fhQ', 'ZZZZ'); await page.waitForTimeout(200)
      const hz = await page.textContent('#fhOut')
      await page.fill('#fhQ', 'GOOD'); await page.waitForTimeout(300)
      const hg = await page.textContent('#fhOut')
      await page.fill('#fhQ', ''); await page.waitForTimeout(100)
      check(`${tag}: the search box finds a fund however it is typed and shows its past verdicts; an unknown symbol or a fund with none saved says so`, hq === BADF_CLAIM && hz === 'No fund ZZZZ is on the list.' && hg === 'No past verdicts of GOOD are saved yet.' && (await noScroll()), [hq, hz, hg])
      await page.fill('input[data-fq="BADF"]', '10000'); await page.waitForTimeout(100)
      const fOut = await page.textContent('[data-fo="BADF"]')
      await page.fill('input[data-fq="BADF"]', '0'); await page.waitForTimeout(100)
      check(`${tag}: a fund's calculator multiplies the amount by the page's share for the quarter, a minimum when its coverage is partial`, fOut === `At least ${(10000 * FUNDS.list[1].calc.p).toFixed(2)} to purify for this quarter` && fOut === 'At least 4.78 to purify for this quarter' && (await page.textContent('[data-fo="BADF"]')) === '', fOut)
      await page.click('details[data-fund="UNKF"] > summary'); await page.waitForTimeout(300)
      check(`${tag}: a fund that cannot be judged keeps its reason and offers no amount it does not know`, /Cannot be judged: non-compliant 0\.7% and unknown 20\.0% together reach 5% or more\./.test(await page.textContent('details[data-fund="UNKF"]')) && (await page.textContent('details[data-fund="UNKF"] .fbody > .ar')) === FUNDS.list[2].why && (await page.locator('input[data-fq="UNKF"]').count()) === 0 && /the figures of only 16\.0% of the fund are known/.test(await page.textContent('details[data-fund="UNKF"]')))
      fp = await fv()
      check(`${tag}: nothing unformatted on the funds page, and no sideways scroll`, clean(fp.text) && !/\[object/.test(fp.text) && (await seen('fundsView')).claims.length === 1 && (await noScroll()), fp.text.slice(0, 200))
      { // POST-HOC 2026-12-06: the Market cap list (card.js K2, K5): every US company by market value, 25 at a time, recent listings marked
        const ranked = snap.stocks.filter((o) => o.m === 'us' && o.mc > 0).sort((a, b) => b.mc - a.mc || (a.s < b.s ? -1 : 1)), none = snap.stocks.filter((o) => o.m === 'us' && !(o.mc > 0))
        await page.click('#tabCap'); await page.waitForTimeout(300)
        const rows = () => page.locator('#capRows .caprow').evaluateAll((els) => els.map((e) => ({ rk: e.querySelector('.rk').textContent, t: e.querySelector('.who b').textContent, v: e.querySelector('.cv').textContent, tag: e.querySelector('.tag')?.textContent ?? null, logo: !!e.querySelector('.lg') })))
        const r0 = await rows(), claim = await page.textContent('#capBox .claim')
        const total = ranked.reduce((a, o) => a + o.mc, 0), ten = ranked.slice(0, 10).reduce((a, o) => a + o.mc, 0)
        check(`${tag}: the Market cap page lists the largest first, rank, logo, ticker and value, its title computed, its tab marked`, (await page.isVisible('#capView')) && !(await page.isVisible('#idxView')) && (await page.getAttribute('#tabCap', 'aria-current')) === 'page' && r0.length === Math.min(25, ranked.length + none.length) && r0[0].t === `$${ranked[0].s}` && r0[0].rk === '1' && r0.every((r) => r.logo) && /^\$\d+(\.\d+)?[TBM]$/.test(r0[0].v) && claim === `$${ranked[0].s} is the largest US company here, at ${r0[0].v}; the ten largest hold ${Math.abs(100 * ten / total).toFixed(0)}% of the ${ranked.length} companies' market value`, [r0.slice(0, 3), claim])
        const more = await page.$('#capMore')
        if (more) { await more.click(); await page.waitForTimeout(200) }
        const r1 = await rows()
        check(`${tag}: "View more" adds the next ones; the companies without a market value come last, saying so`, (!more || r1.length > r0.length) && r1.slice(0, ranked.length).every((r, i) => r.rk === String(i + 1)) && r1.slice(ranked.length).every((r) => r.v === 'No market value saved'), [r0.length, r1.length])
        const yz = r1.find((r) => r.t === '$NEWZ')
        check(`${tag}: a recent listing is marked, with where its market value comes from`, !yz || /^Recently listed: private until it listed on 12 Jun 2026; its market value is (its price × [\d.]+B shares, as its filing states them for 2026-10-15|TradingView's)$/.test(yz.tag), yz)
        await page.click('#capSeg button[data-v="sa"]'); await page.waitForTimeout(200)
        check(`${tag}: the Saudi list says no market value is saved for it`, /^No Saudi company has a market value saved/.test(await page.textContent('#capBox .claim')), await page.textContent('#capBox .claim'))
        await page.click('#capSeg button[data-v="us"]'); await page.waitForTimeout(150)
        check(`${tag}: the Market cap page: nothing unformatted, no sideways scroll`, !/undefined|NaN|\bnull\b|\[object|Infinity/.test(await page.evaluate(() => document.getElementById('capView').innerText)) && (await noScroll()))
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/caps-${vp.width}.png`, fullPage: true })
        await page.click(`#capRows a[href="#s-${ranked[0].sym.replace(/[^A-Za-z0-9]/g, '-')}"]`); await page.waitForTimeout(500)
        check(`${tag}: a company in the list opens its page`, (await page.isVisible('#stockView')) && (await page.textContent('#hubTicker')) === `$${ranked[0].s}`)
        await page.click('#tabSec'); await page.waitForTimeout(300) }
      // the Sectors page (scripts/site/sectors.js R1-R7): four sections, each title computed from the data; a tapped sector
      // lists its stocks with logos, sorted as the main list; a rule's link shows its one-line reason
      { const P = snap.sectors, G = P.groups, valued = G.filter((g) => g.med != null), withPe = G.filter((g) => g.pe?.rank != null)
        await page.click('#tabSec'); await page.waitForTimeout(400)
        const sv = await seen('secView')
        check(`${tag}: the Sectors page shows its four computed titles, its tab marked`, (await page.isVisible('#secView')) && !(await page.isVisible('#listView')) && !(await page.isVisible('#idxView')) && (await page.getAttribute('#tabSec', 'aria-current')) === 'page'
          && sv.claims.join('|') === [P.titles.value, P.titles.history, P.titles.groups, P.titles.rules].join('|') && valued.length >= 2 && withPe.length >= 2, [sv.claims, P.titles])
        const bars = (id) => page.evaluate((id) => { const r = [...document.querySelectorAll(`#${id} rect`)]; return { n: r.length, acc: r.filter((x) => x.getAttribute('fill') === getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()).length, dash: document.querySelectorAll(`#${id} line[stroke-dasharray]`).length } }, id)
        const vb = await bars('secValSvg'), pb = await bars('secPeSvg')
        check(`${tag}: one bar per sector with a middle value and one per sector with a P/E history, the title's sector alone in the accent, a dashed benchmark each; three tiles each`, vb.n === valued.length && vb.acc === 1 && vb.dash === 1 && pb.n === withPe.length && pb.acc === 1 && pb.dash === 1
          && (await page.locator('#secValBox .tile').count()) === 3 && (await page.locator('#secPeBox .tile').count()) === 3, [vb, pb, valued.length, withPe.length])
        // POST-HOC 2026-12-06: every matched sector's card and P/E bar names the year its history starts, the card the reason
        { const pl = await page.locator('#secPeSvg text.lab, #secPeSvg text.focus').allTextContents(), starts = await page.evaluate(() => [...document.querySelectorAll('details.sect [data-start] span')].map((e) => e.textContent))
          const mon = (m) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`
          check(`${tag}: each sector's P/E bar says the year its history starts, and each matched card says the month and why`, withPe.every((g) => pl.some((t) => t === `${g.short} · from ${g.pe.from.slice(0, 4)}`)) && starts.length === withPe.length && withPe.every((g) => starts.includes(`${mon(g.pe.from)}: ${g.pe.why}`)) && /carried back before May 2011 with the SEC's fiscal years before 2010 for the 40 companies/.test(await page.textContent('#secPeBox .src')), [pl, starts])
          check(`${tag}: the rotation graph is gone from the Market page and the sector cards`, !(await page.$('#rrgBox')) && !/Rotation graph|RS-Ratio/.test(await page.evaluate(() => document.body.innerText))) }
        const g0 = [...G].sort((a, b) => b.n - a.n)[0]
        await page.click(`details.sect[data-g="${g0.k}"] > summary`); await page.waitForTimeout(300)
        const op = await page.evaluate((k) => { const d = document.querySelector(`details.sect[data-g="${k}"]`); return { lines: [...d.querySelectorAll('.sline b')].map((b) => b.textContent), rows: [...d.querySelectorAll('.row')].map((r) => r.getAttribute('href')), gaps: [...d.querySelectorAll('.row .gapc')].map((x) => x.textContent), logos: d.querySelectorAll('.row .lg').length, text: d.innerText } }, g0.k)
        const want = snap.stocks.filter((o) => o.gp === g0.k)
        check(`${tag}: a tapped sector shows its five readings and lists its ${want.length} stocks, each with its logo slot, cheapest against Aziz Value first`, op.lines.join('|') === ['Its stocks', 'Its P/E against its history', ...(g0.pe?.from ? ['History starts'] : []), 'Valuation rule', 'Analysts\' view'].join('|') && op.rows.length === want.length && op.logos === want.length
          && op.rows[0] === `#s-${[...want].filter((o) => o.az > 0 && o.c > 0 && !o.sus).sort((a, b) => a.c / a.az - b.c / b.az)[0].sym.replace(/[^A-Za-z0-9]/g, '-')}` && /In the 2010–2025 test/.test(op.text) && !/undefined|NaN|\bnull\b|\[object/.test(op.text), op)
        const rk = g0.rules[0][0]
        await page.click(`details.sect[data-g="${g0.k}"] a[href="#sectors-rule-${rk}"]`); await page.waitForTimeout(400)
        const rl = await page.evaluate((k) => { const el = document.getElementById(`rule-${k}`); const r = el.getBoundingClientRect(); return { on: el.classList.contains('on'), inView: r.top >= 0 && r.bottom <= innerHeight, text: el.innerText, hash: location.hash, open: document.querySelectorAll('details.sect[open]').length } }, rk)
        check(`${tag}: a rule's link brings its one-line reason into view, the sector list left as it was`, rl.on && rl.inView && rl.hash === `#sectors-rule-${rk}` && rl.text.includes(P.rules[rk]) && rl.open === 1, rl)
        const all = await page.evaluate(() => document.getElementById('secView').innerText)
        check(`${tag}: nothing unformatted on the Sectors page, and no sideways scroll`, !/undefined|NaN|\bnull\b|\[object|Infinity/.test(all) && (await seen('secView')).leak === null && (await noScroll()), all.match(/.{0,60}(undefined|NaN|\bnull\b|\[object|Infinity).{0,60}/)?.[0])
        if (process.env.SHOT) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${process.env.SHOT}/sectors-${vp.width}.png`, fullPage: true }) } }
      // plan D4: the switch beside the card. Aziz Value by default; the sector analysts' view and, where the backtest found
      // one, a second option change the card's value, its claim and its gap; the choice is kept in this browser
      const vwOpen = async (sym) => { await open(snap.stocks.find((o) => o.sym === sym)); return page.evaluate(() => ({ bar: !document.getElementById('vwBar').hidden, btns: [...document.querySelectorAll('#vwSeg button')].map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`), h2: document.querySelector('#sfv h2').textContent, eye: document.querySelector('#sfv .eyebrow').textContent, sfv: document.getElementById('sfv').innerText, det: document.getElementById('vwDet').hidden ? null : document.getElementById('vwDet').innerText, bench: document.querySelector('#sfv .gauge')?.textContent ?? null, ranks: document.getElementById('vwBar').innerText, store: (() => { try { return localStorage.getItem('azv.view') } catch { return 'blocked' } })() })) }
      const claimOf = (o, v, of) => { const dd = o.c / v - 1; return `$${o.s} is priced ${Math.abs(100 * dd).toFixed(0)}% ${dd < 0 ? 'below' : 'above'} ${of} of $${v.toFixed(2)}` }
      const bnk = snap.stocks.find((o) => o.sym === 'NYSE:BNKZ'), bv = detailOf(bnk.sym).vw, med = snap.stocks.find((o) => o.sym === 'NASDAQ:MEDZ'), mv = detailOf(med.sym).vw
      let sw = await vwOpen(bnk.sym)
      check(`${tag}: a stock's page offers the switch, Aziz Value pressed by default, and says the ranks stay on Aziz Value`, sw.bar && sw.btns.join('|') === "Aziz Value*|Sector analysts' view" && sw.eye === 'Aziz Value' && /Ranks, lists and signals stay on Aziz Value/.test(sw.ranks) && sw.det === null, sw)
      await page.click('#vwSeg button[data-v="t"]'); await page.waitForTimeout(200)
      sw = await page.evaluate(() => ({ h2: document.querySelector('#sfv h2').textContent, eye: document.querySelector('#sfv .eyebrow').textContent, sfv: document.getElementById('sfv').innerText, det: document.getElementById('vwDet').innerText, bench: document.querySelector('#sfv .gauge')?.textContent ?? '', store: localStorage.getItem('azv.view'), btns: [...document.querySelectorAll('#vwSeg button')].map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`) }))
      const ptbv = bv.t.m.find((m) => /tangible book/.test(m.n))
      check(`${tag}: the sector analysts' view changes the card: its value, the claim with the gap, and the gauge's benchmark`, bv.t.v > 0 && sw.h2 === claimOf(bnk, bv.t.v, "the sector analysts' view") && sw.eye === "Sector analysts' view" && sw.bench.includes(`Analysts' view $${bv.t.v.toFixed(2)}`) && sw.btns.join('|') === "Aziz Value|Sector analysts' view*" && sw.store === 't', sw)
      check(`${tag}: for a bank it shows P/E and price to tangible book with their inputs and filings, the forward P/E as not available, and the test's result`, ptbv.v > 0 && Math.abs(ptbv.v - 12 * ((2e8 / 1.2e9 - 0.025) / 0.065)) < 0.01 && /Price to tangible book, justified by the return on it/.test(sw.det) && /less goodwill\s+\$300\.0M/.test(sw.det) && /Form 10-Q for the period ended 30 Sep 2026, filed 5 Nov 2026 \(Goodwill\)/.test(sw.det) && /Return on tangible equity\s+16\.7%/.test(sw.det) && /Forward P\/E, one to two years out.*\s+not available\s+Not available: /.test(sw.det) && /financials and real estate \(a typical miss of 55% against 52%\)/.test(sw.sfv) && /passed the test in no sector/.test(sw.sfv), [ptbv, sw.det.slice(0, 400)])
      check(`${tag}: nothing unformatted with the switch on, and no sideways scroll`, !/undefined|NaN|\bnull\b|\[object/.test(sw.sfv + sw.det) && (await noScroll()), sw.sfv.slice(0, 200))
      // the choice is remembered: another stock opens on it, and so does the page after a reload and a new sign-in
      sw = await vwOpen(med.sym)
      check(`${tag}: the choice carries to the next stock, a medical-device maker, which offers no second option (withdrawn 2026-12-01)`, sw.btns.join('|') === "Aziz Value|Sector analysts' view*" && mv.x === undefined && sw.h2 === claimOf(med, mv.t.v, "the sector analysts' view"), sw)
      await page.reload(); await page.waitForTimeout(300); await page.click('#in').catch(() => {}); await page.waitForTimeout(900)
      sw = await vwOpen(med.sym)
      check(`${tag}: after a reload the page opens on the remembered view`, sw.store === 't' && sw.eye === "Sector analysts' view" && sw.h2 === claimOf(med, mv.t.v, "the sector analysts' view"), sw)
      // POST-HOC 2026-12-01: the second options were withdrawn (scripts/site/views.js); a viewer who had chosen one sees Aziz
      // Value, and the bar says why
      await page.evaluate(() => localStorage.setItem('azv.view', 'x')); await page.reload(); await page.waitForTimeout(300); await page.click('#in').catch(() => {}); await page.waitForTimeout(900)
      sw = await vwOpen(med.sym)
      check(`${tag}: a viewer who had chosen the second option sees Aziz Value, and the bar says there is no second option and why`, sw.eye === 'Aziz Value' && sw.btns.join('|') === "Aziz Value*|Sector analysts' view" && /No second option: since the test was corrected for a look-ahead \(1 Dec 2026\), no method passes its rule for one in any sector\./.test(sw.ranks), sw)
      const chpV = snap.stocks.find((o) => o.sym === 'NASDAQ:CHPZ'), cv2 = detailOf(chpV.sym).vw
      sw = await vwOpen(chpV.sym)
      check(`${tag}: a chip maker offers no second option either`, cv2.x === undefined && sw.btns.join('|') === "Aziz Value*|Sector analysts' view" && sw.eye === 'Aziz Value', sw)
      // a value the view cannot give says why, never a dash
      await page.click('#vwSeg button[data-v="t"]'); await page.waitForTimeout(100)
      sw = await vwOpen(first.sym)
      check(`${tag}: a stock whose view has no value says why in the card`, sw.h2 === `$${first.s} has no value in the sector analysts' view` && /Its statements are not on the SEC's 10-K\/10-Q data here/.test(sw.sfv) && !/undefined|NaN|\bnull\b|—/.test(sw.sfv) && sw.det === '', sw)
      const sa = snap.stocks.find((o) => o.m === 'sa'); sw = await vwOpen(sa.sym)
      check(`${tag}: a Saudi stock says the talk's sectors are read from SEC industry codes, which it has none of`, /this market's stocks have none/.test(sw.sfv) && (await noScroll()), sw.sfv.slice(0, 200))
      await page.click('#vwSeg button[data-v="az"]'); await page.waitForTimeout(100)
      sw = await vwOpen(bnk.sym)
      check(`${tag}: switching back gives the Aziz Value card and keeps that choice`, sw.eye === 'Aziz Value' && sw.store === 'az' && sw.det === null && !/Analysts' view/.test(sw.bench ?? ''), sw)
      if (snap.signals) { // plan E7: the indicators, Arabic first, on the Market page since 2026-12-07 (the owner's note); an old #indicators link opens them there
        const G = snap.signals
        await page.evaluate(() => { location.hash = '#indicators' }); await page.waitForTimeout(900)
        const iv = () => page.evaluate(() => { const v = document.getElementById('sigView'), q = (s) => [...v.querySelectorAll(s)], r = v.getBoundingClientRect()
          return { vis: !!v.offsetParent, lang: v.lang, dir: v.dir, tab: document.getElementById('tabSig'), cur: document.getElementById('tabIdx').getAttribute('aria-current'), idx: !document.getElementById('idxView').hidden, inIdx: !!v.closest('#idxView'),
            after: !!(document.getElementById('prBox').compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING), top: Math.round(r.top), levels: q('svg line[stroke="var(--acc)"]').length, recs: q('.lvlrec').map((e) => e.textContent),
            secs: q('section.panel').map((e) => e.id), claims: q('.claim').map((e) => e.textContent.trim()), banner: v.querySelector('.banner h2')?.textContent, rings: q('circle[fill-opacity]').length, dots: q('.dot').length,
            lines: q('svg line[stroke-dasharray]').length, rows: Object.fromEntries(q('section.panel').map((e) => [e.id, e.querySelector('table')?.tBodies[0].rows.length ?? 0])), live: v.querySelector('.livep')?.textContent ?? '', text: v.innerText } })
        let s0 = await iv()
        check(`${tag}: #indicators opens the Market page at the indicators, in Arabic, after the Pring panel; no tab of their own; their document read`, s0.vis && s0.idx && s0.inIdx && s0.after && s0.tab === null && s0.cur === 'page' && Math.abs(s0.top) < 40 && s0.lang === 'ar' && s0.dir === 'rtl' && (await page.evaluate(() => window.__reads)).includes('site/signals'), [s0.vis, s0.idx, s0.inIdx, s0.after, s0.cur, s0.top, s0.lang])
        check(`${tag}: six indicators, each with a computed claim, the banner first`, JSON.stringify(s0.secs) === JSON.stringify(['sig-E1', 'sig-E2', 'sig-E3', 'sig-E4', 'sig-E5', 'sig-PRING']) && s0.claims.length === 6 && s0.claims.every((c) => /\d/.test(c)) && !!s0.banner, [s0.secs, s0.claims.length, s0.banner])
        check(`${tag}: every signal is listed, failures included`, s0.rows['sig-E1'] === G.E1.events.length && s0.rows['sig-E4'] === G.E4.events.length && s0.rows['sig-E5'] === G.E5.events.length && s0.rows['sig-E3'] === G.E3.rule.events.length && s0.rows['sig-PRING'] === G.PRING.full.events.length && G.E4.events.some((e) => e.result === 'fail'), s0.rows)
        check(`${tag}: the major bottoms are ringed, and each rule's level is one thin line with its record, no shaded zone`, s0.rings >= 6 && s0.levels === 6 && s0.recs.filter((t) => / من \d+/.test(t)).length === 6 && s0.recs.some((t) => t.startsWith(`120: ${G.E2.summary.successes} من ${G.E2.summary.decided}`)) && s0.dots > 50 && (await page.locator('#sigView svg rect[opacity="0.1"], #sigView svg rect[opacity="0.2"], #sigView svg rect[opacity="0.12"]').count()) === 0, [s0.rings, s0.levels, s0.recs, s0.dots])
        { await page.locator('#sc-E2 svg').scrollIntoViewIfNeeded(); const bx = await page.locator('#sc-E2 svg').boundingBox(); await page.mouse.move(bx.x + bx.width * 0.5, bx.y + 60); await page.waitForTimeout(150)
          const t1 = await page.textContent('#sc-E2 .vtip'), on = await page.isVisible('#sc-E2 .vtip'), cx1 = await page.getAttribute('#sc-E2 .hov line', 'x1')
          await page.mouse.move(bx.x + bx.width * 0.52, bx.y + 60); await page.waitForTimeout(150)
          const t2 = await page.textContent('#sc-E2 .vtip'), cx2 = await page.getAttribute('#sc-E2 .hov line', 'x1'), d1 = t1.split(' · ')[0]
          const dd = G.E2.bkx.map((p) => p[0]), dayOk = dd.some((d) => { const [y, m, x] = d.split('-').map(Number); return d1 === `${x} ${['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][m - 1]} ${y}` })
          check(`${tag}: the pointer on a chart gives a saved day's exact date and each panel's value, and follows the pointer`, on && dayOk && /\$BKX⁩?: ⁨?[\d,.]+/.test(t1) && t1 !== t2 && +cx2 > +cx1, [t1, t2, cx1, cx2])
          await page.mouse.move(0, 0); await page.waitForTimeout(100)
          check(`${tag}: the hover goes when the pointer leaves`, !(await page.isVisible('#sc-E2 .vtip'))) }
        check(`${tag}: Arabic text: nothing unformatted, no sideways scroll`, !/undefined|NaN|\bnull\b|\[object|Infinity/.test(s0.text) && (await noScroll()), s0.text.match(/.{30}(undefined|NaN|null|\[object|Infinity).{30}/)?.[0])
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/indicators-${vp.width}-ar.png`, fullPage: true })
        await page.click('#sigLang'); await page.waitForTimeout(400)
        s0 = await iv()
        const m = G.PRING.m12, e4 = G.E4.events[0], mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        check(`${tag}: English switches the indicators, and Pring's claim states its computed one-year count`, s0.lang === 'en' && s0.dir === 'ltr' && s0.claims[5].includes(`${m.n}`) && /a year later/.test(s0.claims[5]) && (await page.evaluate(() => localStorage.getItem('azSigLang'))) === 'en', [s0.lang, s0.claims[5]])
        check(`${tag}: the three live composites say they have no signal yet since the freeze`, ['A-CURVE', 'A-DD10', 'A-VIX30'].every((n) => s0.live.includes(n)) && (s0.live.match(/no signal yet since the freeze/g) ?? []).length === 3, s0.live)
        await page.evaluate(() => document.querySelector('#sc-E4 .dot[data-k="E4"][data-i="0"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await page.waitForTimeout(300)
        const res = await page.textContent('#sig-E4 .res')
        check(`${tag}: a tapped signal shows its own result`, res.startsWith(`${+e4.date.slice(8)} ${mon[+e4.date.slice(5, 7) - 1]} ${e4.date.slice(0, 4)}`), res)
        check(`${tag}: English text: nothing unformatted, no sideways scroll`, !/undefined|NaN|\bnull\b|\[object|Infinity/.test(s0.text) && (await noScroll()))
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/indicators-${vp.width}-en.png`, fullPage: true })
        await page.click('#sigLang'); await page.waitForTimeout(300) // back to Arabic for the rest
        await page.click('#tabAll'); await page.waitForTimeout(300)
        check(`${tag}: leaving the Market page hides the indicators with it`, !(await page.isVisible('#sigView')))
      }
      check(`${tag}: no preview wording`, !(await page.content()).includes('preview'))
      await page.click('#out'); await page.waitForTimeout(300)
      check(`${tag}: sign out works`, await page.evaluate(() => window.__signedOut === true || document.getElementById('gate') !== null))
    } else {
      check(`${tag}: the notebook stays closed`, !(await page.isVisible('#app')))
      check(`${tag}: it says why`, mode === 'denied' ? /private/.test(msg) : /no data has been uploaded/.test(msg), msg)
      check(`${tag}: sign out is offered`, await page.isVisible('#out2'))
    }
    console.log(`LOGS ${tag}: ${JSON.stringify(logs)}`)
    if (logs.length) bad += 1
    await page.close()
  }
  await browser.close()
  fs.rmSync(out, { recursive: true, force: true })
  process.exit(bad ? 1 : 0)
})()
