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
const SH_SAUDI = { state: 'ما ينحكم', why: 'للحين ما عندنا مصدر لقوائم الشركات السعودية يعطي إيراد الفوائد والديون.', chip: null, rows: [], calc: null, sell: null, dates: null, notes: [], period: null, newerFiling: null, activityName: null, judge: null }
// Three funds as the stocks page's cards show them (compliant, not compliant, cannot be judged) and one the method does not apply to
const hold = (t, n, w, s, why) => ({ t, n, why, w, s })
const fundOf = (sym, state, why, over = {}) => ({ sym, state, old: false, as_of: '2026-09-30', filed: '2026-11-25', n: 3, badWeight: 0.007, unknownWeight: 0.01, wd: 1, collateralWeight: 0, purificationPct: 0.00047786, purificationCoveredWeight: 0.9946, head: { weights: 'غير جائز 0.7٪ · ما ينحكم 1.0٪', pur: 'التطهير عن الربع على الأقل 0.048٪ من مبلغك', date: 'المكونات بتاريخ 30 سبتمبر 2026' }, why, calc: { p: 0.00047786, floor: true }, notes: ['المصدر: تقرير N-PORT المقدم لـSEC بتاريخ 25 نوفمبر 2026.'],
  bad: [hold('HPE', 'Hewlett Packard Enterprise Co', '0.48٪', 'غير جائز', 'الديون فوق 30٪')], unknown: { n: 1, title: 'ما ينحكم (1)' }, top: [hold('NVDA', 'NVIDIA Corp', '15.47٪', 'مختلط جائز', 'بمتوسط سعر الربع'), hold('PLTR', 'Palantir Technologies Inc', '2.44٪', 'ما ينحكم', 'النشاط يحتاج مراجعة'), hold('HPE', 'Hewlett Packard Enterprise Co', '0.48٪', 'غير جائز', 'الديون فوق 30٪')], ...over })
const FUNDS = { built: '2026-11-27T22:38:35.565Z', maxAgeDays: 150000, intro: 'حكم الصندوق بقاعدتك أنت.', notes: ['المكونات من تقرير الصندوق الربعي لـSEC.'], none: [{ sym: 'GLD', why: 'ذهب فعلي، ما فيه شركات' }],
  list: [fundOf('GOOD', 'مختلط جائز', 'جائز بقاعدتك: غير الجائز 0.7٪ والمجهول 1.0٪، أقل من 5٪. يلزمك التطهير.'), fundOf('BADF', 'غير جائز', 'الأسهم والأدوات غير الجائزة 13.8٪ من الصندوق، وقاعدتك تسمح بأقل من 5٪.', { badWeight: 0.138 }), fundOf('UNKF', 'ما ينحكم', 'ما نقدر نحكم: غير الجائز 0.7٪ والمجهول 20.0٪، ومجموعهم يوصل 5٪ أو أكثر.', { unknownWeight: 0.2, calc: null, purificationCoveredWeight: 0.16 })] }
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
    tangFacts: tangRow(i, close, 5e9 * (i + 1)) }
  if (kind === 3) return { ...base, q: { ...base.q, net_debt_fq: 3e9 }, ...(i === 3 ? { debtFacts } : i === 13 ? { debtFacts: { at: '2026-11-30', none: 'It files under IFRS; these tags are not read yet' } } : {}) } // 3.3 times its EBITDA of 900 million
  if (kind === 4) return { ...base, q: { ...base.q, earnings_per_share_diluted_ttm: -2, net_income_ttm: -3e8 }, peNow: null, in: { eps: -2, rev: 1e9, ebitda: -2e8, fcf: -3e8, epsNorm: -2, g: 0.4 }, fair: { profile: 'Unprofitable growth', blend: close * 1.3, capped: [], values: { ps: close * 1.3 } } }
  if (kind === 7) return { ...base, in: { eps: -1, rev: 0, ebitda: -1e8, fcf: -1e8, epsNorm: -1, g: null }, fair: { profile: 'Pre-revenue', blend: 2, capped: [], values: { cash: 2 } } }
  if (kind === 8) return { ...base, q: { ...base.q, close: close / 12 } } // a split the statements have not caught up with
  if (kind === 9) return { ...base, sym: `TADAWUL:${1000 + i}`, market: 'sa', fav: false, shariah: SH_SAUDI, q: null, fair: null, in: null, quoteAt: null, years: [] }
  return base
}
;(async () => {
  const { buildSnapshot, bucketOf } = await import(root + 'scripts/site/snapshot.js')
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
  extra.push({ ...mk(11), sym: 'NASDAQ:SECZ', fav: false, statements: 'sec', peNow: null, q: { ...mk(11).q, description: 'Secz Mining Inc', earnings_per_share_diluted_ttm: null, price_earnings_ttm: null },
    fair: { ...mk(11).fair, values: { ...mk(11).fair.values, pe: null, peg: null, graham: null } },
    sec: { at: '2026-12-01T10:13:25.280Z', latest: { form: '10-Q', end: '2026-09-30', filed: '2026-11-05', accn: 'x' }, ebitda: 'EBITDA = operating income + depreciation and amortisation + impairment charges, from the SEC filings', why: { eps: SEC_EPS } } })
  // rule S (scripts/site/sector.js): a chip maker valued on gross profit against its own history alone
  extra.push({ ...mk(12), sym: 'NASDAQ:CHPZ', fav: false, q: { ...mk(12).q, description: 'Chpz Semiconductor Inc', total_shares_outstanding: 1e8 }, hist: mk(12).hist.map((h) => ({ ...h, gp: h.rev / 2 })),
    sector: { rule: 'S', sic: 3674, sicd: 'Semiconductors & Related Devices', how: "SIC 3674, semiconductors and electronic components (the backtest's SEMI group, 3670-3679)" } })
  // plan D4 (scripts/site/views.js): the inputs compute.cjs attaches as `vf` for the views beside Aziz Value: a bank (the
  // talk's justified price to tangible book, goodwill from its company facts), a medical-device maker (the talk's P/E and
  // EV/EBITDA, and the second option EV/gross profit) and the chip maker above (the second option, 10-year margin)
  const f10 = (v, tag, more = {}) => ({ v, form: '10-Q', end: '2026-09-30', filed: '2026-11-05', tag, ...more })
  const vfOf = (sic, more = {}) => ({ sic, cik: '0000000077', years: Object.fromEntries([2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y, k) => [y, { end: `${y}-12-31`, ni: null, da: null, dps: null, debt: { v: 5e8, form: '10-K', end: `${y}-12-31`, filed: `${y + 1}-02-20`, tag: 'LongTermDebt' }, gp: null }])),
    nic: f10(2e8, 'NetIncomeLoss', { how: 'the four quarters to 30 Sep 2026' }), dps: null, gp: null, eq: f10(1.5e9, 'StockholdersEquity'), debt: f10(5e8, 'LongTermDebt'), cf: null, cfRead: true, ...more })
  extra.push({ ...mk(21), sym: 'NYSE:BNKZ', fav: false, q: { ...mk(21).q, description: 'Bnkz Bancorp', total_shares_outstanding: 1e8 }, fair: { ...mk(21).fair, profile: 'Financial' },
    vf: vfOf(6021, { cf: { facts: { 'us-gaap': { Goodwill: { units: { USD: [{ end: '2026-09-30', val: 3e8, filed: '2026-11-05', form: '10-Q', accn: 'g' }] } } } } } }) })
  extra.push({ ...mk(25), sym: 'NASDAQ:MEDZ', fav: false, q: { ...mk(25).q, description: 'Medz Surgical Inc', total_shares_outstanding: 1e8 }, hist: mk(25).hist.map((h) => ({ ...h, gp: h.rev * 0.6 })),
    vf: vfOf(3845, { gp: f10(1.8e9, 'GrossProfit', { how: 'the four quarters to 30 Sep 2026' }) }) })
  extra.find((o) => o.sym === 'NASDAQ:CHPZ').vf = vfOf(3674)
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
  // StockCharts' Pring Bottom Fisher as compute.cjs passes it from the azpring documents: a made-up wave with a dip to -24
  // on 1 Apr 2026 and a strong bottom (-33) on 1 Oct 2025, the older days from the ten-year chart, the last day read from
  // the header (scripts/site/pring.js)
  const { tradingDays } = await import(root + 'scripts/site/pring.js')
  const prDays = tradingDays('2025-06-02', '2026-11-27'), prRows = Object.fromEntries(prDays.map((d, i) => [d, { v: d === '2026-04-01' ? -24 : +(15 * Math.sin(i / 12) - 2).toFixed(2), s: i < 120 ? 'd10' : 'd1' }]))
  prRows['2026-11-27'] = { v: -8.5, s: 'h', ma50: -1.33, ma200: -1.3, macd: -3.6, signal: -2.7, hist: -0.9, rsi: 23 }
  prRows['2025-10-01'] = { v: -33, s: 'd10' }
  const computed = { stocks: [...Array.from({ length: 30 }, (_, i) => mk(i)), ...extra], gone: [DL_GONE], funds: FUNDS, shariahBuilt: '2026-11-27T22:17:56.714Z', pring: { rows: prRows, meta: { d10err: { n: 239, median: 0.75, p90: 3.16, max: 7.35 } } } }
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
    window.__reads = []
    const auth = { onAuthStateChanged: (f) => { cb = f; setTimeout(() => f(user), 0) }, signInWithPopup: async () => { user = { email: 'owner@example.com' }; cb(user) }, signOut: async () => { user = null; window.__signedOut = true } }
    const f = () => auth; f.GoogleAuthProvider = function () {}
    return { auth: f, firestore: () => ({ doc: (p) => ({ get: async () => {
      window.__reads.push(p)
      if (${JSON.stringify(mode)} === 'denied') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
      return ${JSON.stringify(mode)} === 'empty' || !DOCS[p] ? { exists: false } : { exists: true, data: () => DOCS[p] }
    } }) }) }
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
      check(`${tag}: only the list was read at first`, JSON.stringify(await page.evaluate(() => window.__reads)) === '["site/snapshot"]', await page.evaluate(() => window.__reads))
      const us = snap.stocks.filter((o) => o.m === 'us')
      check(`${tag}: all US stocks are listed`, (await page.textContent('#rowsCap')).includes(`of ${us.length}.`), await page.textContent('#rowsCap'))
      const cardTitle = await page.textContent('#fv h2') // the fixture has tickers that two stocks share, so: the claim of one ranked stock, exactly
      check(`${tag}: a card is shown for a ranked stock, its title the claim with the stock's own numbers`, us.some((o) => o.az > 0 && o.c > 0 && !o.sus && cardTitle === `$${o.s} is priced ${gapOf(o)}% ${o.c < o.az ? 'below' : 'above'} its Aziz Value of $${o.az.toFixed(2)}`) && (await page.locator('#fv .gauge circle').count()) === 1 && (await page.locator('#fv .tile').count()) === 3 && /Price from Nov 27/.test(await page.textContent('#fv')), cardTitle)
      const how = await page.evaluate(() => { const e = document.getElementById('howTest'); return { vis: !!e.offsetParent, eye: e.closest('section').querySelector('.eyebrow').textContent, text: e.textContent } })
      check(`${tag}: "What is Aziz Value?" says no method beat today's price or ranked returns, and what Aziz Value is not`, how.vis && how.eye === 'What is Aziz Value?' && /none beat today's price as a guide to the price a year later, and none reliably ranked the next year's returns/.test(how.text) && /not where the price will go/.test(how.text), how)
      const ranked = us.filter((o) => o.az > 0 && o.c > 0 && !o.sus), under = ranked.filter((o) => o.az > o.c).length
      check(`${tag}: the wheel and the histogram state the reading, counted from the data`, (await page.textContent('#wheelTitle')) === `${under} of ${ranked.length} valued US stocks are priced below their Aziz Value` && (await page.textContent('#histTitle')) === `${under} of ${ranked.length} valued US stocks trade below their Aziz Value` && (await page.locator('#hist rect').count()) === 6 && (await page.locator('#histTiles .tile').count()) === 3 && (await page.locator('#stats .tile').count()) === 3 && (await page.textContent('#tableTitle')) === `${us.length} US stocks listed, ${ranked.length} of them with a ranked Aziz Value`, [await page.textContent('#wheelTitle'), await page.textContent('#histTitle'), await page.textContent('#tableTitle')])
      check(`${tag}: the wheel is drawn`, await page.evaluate(() => { const c = document.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false }))
      const rowsText = await page.textContent('#rows')
      check(`${tag}: a stock with no value says why, never a dash`, /no sales yet/.test(rowsText) && /over 3 times the price/.test(rowsText) && !/—|NaN|undefined|null/.test(rowsText), rowsText.slice(0, 200))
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
      check(`${tag}: each index's title is its claim, with its growth rate and its side of 8% plus inflation`, idxClaims.length === 2 && idxClaims[0] === `The Test Index Up grew ${Math.abs(100 * snap.idx.up.cagr).toFixed(1)}% a year since Jan 2000, ahead of 8% plus inflation` && idxClaims[1] === `The Test Index Down ${snap.idx.down.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * snap.idx.down.cagr).toFixed(1)}% a year since Jan 2000, behind 8% plus inflation` && (await page.locator('#idxList .tile').count()) === 6 && /its longest stay more than 40% under that peak, over the 36-month limit/.test(await page.textContent('#idxList')) && /Source: test; consumer prices: test CPI\. Fetched 2026-11-28/.test(await page.textContent('#idxList')), idxClaims)
      check(`${tag}: this year's chart names each series with its change, and says gold is missing`, (await page.locator('#raceBox svg path').count()) >= 2 && (await page.textContent('#raceBox .claim')) === 'Bitcoin is down 33% this year while the S&P 500 is up 12%' && /Bitcoin −33%/.test(await page.textContent('#raceBox svg')) && /S&P 500/.test(await page.textContent('#raceBox svg')) && /\+12%S&P 500, to/.test(await page.textContent('#raceBox .tiles')) && /−33%Bitcoin, to/.test(await page.textContent('#raceBox .tiles')) && /Gold is missing/.test(await page.textContent('#raceBox')), (await page.textContent('#raceBox')).slice(0, 220))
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
      check(`${tag}: nothing unformatted on the Market page`, (await seen('idxView')).leak === null && (await seen('idxView')).claims.length === 6, await seen('idxView'))
      // the signals
      await page.click('#tabAll'); await page.waitForTimeout(300); await page.click('#segMarket button[data-v="us"]'); await page.click('#segKind button[data-v="all"]'); await page.fill('#search', ''); await page.waitForTimeout(400)
      const before = await page.locator('#rows .row').count()
      check(`${tag}: eleven signals are offered as checkboxes, the Shariah one among them`, (await page.locator('#sigs input[type=checkbox]').count()) === 12 && (await page.locator('#sigs input[data-k="sh"]').count()) === 1 && /Tick a signal/.test(await page.textContent('#sigWhy')))
      await page.check('#sigs input[data-k="mom"]'); await page.waitForTimeout(300)
      const momRows = await page.locator('#rows .row').allTextContents(), momN = snap.stocks.filter((o) => o.m === 'us' && o.sg && 'mom' in o.sg).length
      check(`${tag}: ticking a signal shows only its stocks, each with its own numbers, and the rule`, momN > 0 && momRows.length === Math.min(50, momN) && momRows.every((t) => /over 12 months/.test(t)) && /above where it stood 12 months ago/.test(await page.textContent('#sigWhy')) && (await page.textContent('#tableTitle')) === `${momN} ${momN === 1 ? 'stock meets' : 'stocks meet'} the ticked signal`, [before, momRows.length, momN, momRows[0], await page.textContent('#tableTitle')])
      await page.check('#sigs input[data-k="debt"]'); await page.waitForTimeout(300)
      check(`${tag}: two ticked signals must both apply`, (await page.locator('#rows .row').count()) === Math.min(50, snap.stocks.filter((o) => o.m === 'us' && o.sg && 'mom' in o.sg && 'debt' in o.sg).length))
      await page.uncheck('#sigs input[data-k="mom"]'); await page.uncheck('#sigs input[data-k="debt"]'); await page.waitForTimeout(200)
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
      // a stock's page
      // the fixture makes two stocks with one symbol (i = 0 and i = 26); the page keeps the later one, so the numbers are read from it
      const first = snap.stocks.findLast((x) => x.sym === snap.stocks.find((o) => o.fav && o.az > 0 && !o.sus).sym)
      await page.click(`#rows a[href="#s-${first.sym.replace(/[^A-Za-z0-9]/g, '-')}"]`); await page.waitForTimeout(700)
      check(`${tag}: a stock's page opens`, await page.isVisible('#stockView') && !(await page.isVisible('#listView')) && (await page.textContent('#sfv h2')) === `$${first.s} is priced ${gapOf(first)}% ${first.c < first.az ? 'below' : 'above'} its Aziz Value of $${first.az.toFixed(2)}` && (await page.locator('#sfv .gauge circle').count()) === 1 && /Price from Nov 27/.test(await page.textContent('#sfv')), await page.textContent('#sfv h2'))
      check(`${tag}: its details came from its own bucket`, (await page.evaluate(() => window.__reads)).includes(`site/d-${bucketOf(first.sym)}`), await page.evaluate(() => window.__reads))
      const models = await page.locator('#models .model').evaluateAll((els) => els.map((e) => ({ v: !!e.querySelector('.mv'), why: e.querySelector('.mwhy')?.textContent ?? '', counted: (e.querySelector('.st')?.textContent ?? '').trim() === 'counted' })))
      const det = detailOf(first.sym), usedM = det.models.filter((m) => m.used && m.v != null), aboveM = usedM.filter((m) => m.v >= first.c).length, modelsTitle = await page.textContent('#modelsTitle')
      check(`${tag}: the models' title counts the counted models above today's price, and the chart draws one bar for each`, usedM.length > 1 && modelsTitle === (aboveM === usedM.length ? `All ${usedM.length} counted models put` : aboveM === 0 ? `None of the ${usedM.length} counted models puts` : `${aboveM} of the ${usedM.length} counted models ${aboveM === 1 ? 'puts' : 'put'}`) + ` $${first.s} above today's $${first.c.toFixed(2)}` && (await page.locator('#modelsSvg rect').count()) === usedM.length && /Price \$\d/.test(await page.textContent('#modelsSvg')) && (await page.locator('#modelsTiles .tile').count()) === 3, modelsTitle)
      check(`${tag}: all 18 models are listed, each with a value or its reason`, models.length === 18 && models.every((m) => (m.counted ? m.v && !m.why : m.why.length > 15)) && models.some((m) => /under a third/.test(m.why)) && models.some((m) => /floor/.test(m.why)), models.filter((m) => !(m.counted ? m.v && !m.why : m.why.length > 15)))
      const fams = await page.locator('#models .fam').allTextContents()
      check(`${tag}: the five families are shown with their values`, fams.length === 5 && fams.filter((t) => /\$\d/.test(t)).length >= 2 && fams.every((t) => /\$\d|no model of this family/.test(t)), fams)
      const keys = await page.locator('#keys .key').allTextContents()
      check(`${tag}: every key number shows a value or its reason`, keys.length >= 18 && keys.every((t) => /\d|[a-z]{4}/.test(t.replace(/^[^0-9$]*?(value|P\/E|P\/S|P\/B|EBITDA|months|margin|equity|yield|years\)|target|high|low|Industry|10\)|results)/, '')) && !/—|NaN|undefined|null/.test(t)) && keys.some((t) => /pays no dividend|No analyst/.test(t)), keys.slice(0, 4))
      const zc = await page.locator('#zbar .zc').allTextContents()
      check(`${tag}: the valuation chart is drawn with its five zones, one of them today's`, (await page.locator('#val path').count()) >= 1 && (await page.locator('#val rect').count()) === 1 && /Today \d[\d.]*×/.test(await page.textContent('#val')) && /Middle (value )?\d[\d.]*×/.test(await page.textContent('#val')) && zc.length === 5 && (await page.locator('#zbar .zc.on').count()) === 1 && zc.every((t) => /\$\d/.test(t)) && new RegExp(`^\\$${first.s} trades at ${det.val.now.toFixed(1)}× earnings, (in line with|twice|half|\\d+\\.\\d times|\\d+% (below|above)) its middle value of ${det.val.median.toFixed(1)}×$`).test(await page.textContent('#valTitle')) && (await page.locator('#valTiles .tile').count()) === 3, [zc, await page.textContent('#valTitle')])
      check(`${tag}: its note says where the history starts and what a zone is not`, /first month of trading/.test(await page.textContent('#valCap')) && /not that the business is sound/.test(await page.textContent('#valCap')), await page.textContent('#valCap'))
      const vt = await page.locator('#valTable > div').allTextContents()
      check(`${tag}: the three measures each show a number or a reason, and the one used is marked`, vt.length === 12 && vt.slice(3).every((t, i) => i % 3 === 0 || /\d|[a-z]{4}/.test(t)) && vt.filter((t) => /read on this/.test(t)).length === 1, vt)
      if (vp.width > 700) { await page.hover('#val', { position: { x: 300, y: 120 } }); check(`${tag}: pointing at the chart names the month`, /^[A-Z][a-z]{2} 20\d\d: P\/E \d/.test(await page.textContent('#valTip')) && (await page.isVisible('#valTip')), await page.textContent('#valTip')); await page.mouse.move(0, 0) }
      const sg = await page.locator('#sigList .sg').evaluateAll((els) => els.map((e) => ({ chip: e.querySelector('.st').textContent, num: e.querySelector('.num').textContent, rule: e.querySelectorAll('.mwhy').length })))
      check(`${tag}: every signal says applies, does not apply or why it cannot be read, with its rule and meaning`, sg.length === 11 && sg.every((x) => /^(applies|does not apply|cannot be read)$/.test(x.chip) && x.num.length > 12 && x.rule === 2 && !/undefined|NaN|null/.test(x.num)), sg)
      const onN = sg.filter((x) => x.chip === 'applies').length, sigTitle = await page.textContent('#sigTitle')
      check(`${tag}: the signals' title counts the ones that apply`, onN === Object.entries(det.sig).filter(([k, x]) => k !== 'sh' && x.on === true).length && (onN ? new RegExp(`^${onN} of 11 signals appl(y|ies) to \\$${first.s}, `).test(sigTitle) : /^None of the 11 signals (applies to|can be read for) /.test(sigTitle)) && (await page.locator('#sigTiles .tile').count()) === 3 && /A signal is a fact about the stock, not advice/.test(await page.textContent('#sigPanel')), sigTitle)
      check(`${tag}: the growth and risk lines are drawn with their verdicts`, (await page.locator('#paceBox svg path').count()) >= 3 && (await page.textContent('#paceBox .claim')) === `$${first.s} ${det.pace.cagr >= 0 ? 'grew' : 'fell'} ${Math.abs(100 * det.pace.cagr).toFixed(1)}% a year since Nov 2021, ${det.pace.beat ? 'ahead of' : 'behind'} 8% plus inflation` && /a year after inflation/.test(await page.textContent('#paceBox')) && /its longest stay more than 40% under that peak/.test(await page.textContent('#paceBox')) && /\(no dividends\)/.test(await page.textContent('#paceBox')) && /last consumer-price level published/.test(await page.textContent('#paceBox')) && (await page.locator('#paceBox .tile').count()) === 3, (await page.textContent('#paceBox')).slice(0, 200))
      // the switch to the share price, and back: the price line with its usual range in dollars, today's price labelled; the multiple's high and low carried right as prices
      const hiLo = await page.textContent('#val')
      await page.click('#valSeg button[data-v=p]'); await page.waitForTimeout(150)
      const pvT = await page.textContent('#val'), pvSub = await page.textContent('#valSub')
      check(`${tag}: the valuation chart switches to the share price, with its usual range in dollars`, /Its high .*today/.test(hiLo) && /Its low .*today/.test(hiLo) && /Today \$/.test(pvT) && /usual range/i.test(pvT) && /share price at each month-end/.test(pvSub) && (await page.locator('#val path').count()) >= 2, pvT.slice(0, 160))
      await page.click('#valSeg button[data-v=m]'); await page.waitForTimeout(150)
      await page.click('#valWhat summary'); await page.waitForTimeout(150)
      const wi = await page.locator('#valWhatBody .zc').allTextContents(), wh = await page.textContent('#valWhatBody h4')
      check(`${tag}: "what if it goes back" lists five targets with a price and a change, and states the middle value`, wi.length === 5 && wi.every((t) => /\$\d/.test(t) && /(from today|the same as today)/.test(t)) && /^Back to its middle value of [\d.]+× would put \$T[A-Z]{2} at \$\d/.test(wh), [wh, wi])
      check(`${tag}: the share-count panel says the direction and draws a bar a year`, new RegExp(`^\\$${first.s}(.s share count held steady over| retired \\d+\\.\\d% of its shares a year over| added \\d+\\.\\d% to its share count a year over) the last ${det.bb.span} fiscal years`).test(await page.textContent('#bbTitle')) && (await page.locator('#bb rect').count()) === det.bb.years.length + (det.bb.now ? 1 : 0) && (await page.locator('#bbTiles .tile').count()) === 3, await page.textContent('#bbTitle'))
      check(`${tag}: the yearly chart draws a bar for every saved figure, under a title with the stock and a number`, (await page.locator('#years rect').count()) === det.years.filter((y) => y.rev != null).length + det.years.filter((y) => y.ni != null).length && new RegExp(`^\\$${first.s}.* \\d`).test(await page.textContent('#yearsTitle')) && (await page.locator('#yearsTiles .tile').count()) === 3, await page.textContent('#yearsTitle'))
      const sv = await seen('stockView')
      check(`${tag}: every panel of the stock's page has its claim, each with the ticker and a number, and nothing unformatted`, sv.leak === null && sv.claims.length === 10 /* nine, and the Shariah panel */ && sv.claims.every((t) => t.includes(`$${first.s}`) && /\d/.test(t.replace(`$${first.s}`, ''))), sv)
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
      check(`${tag}: a link to a stock opens it after sign-in, and a suspect value is explained`, /over 3 times the price/.test(await page.textContent('#sfv')) && (await page.textContent('#sfv h2')) === `$${sus.s} is not ranked against its Aziz Value` && !(await page.isVisible('#shot')) && (await seen('stockView')).leak === null, (await page.textContent('#sfv')).slice(0, 100))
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
      check(`${tag}: nothing unformatted in the debt panel, and the stock's page now has eleven claims (the Shariah panel is the eleventh)`, !/undefined|NaN|\bnull\b|\[object/.test(dp.text) && svD.leak === null && svD.claims.length === 11 && (await noScroll()), svD)
      // if it were wound up: every US stock, after the debt panel's place; the claim computed, three tiles, the build line by line
      const tgOf = async (o) => { await open(o); return page.evaluate(() => ({ vis: !document.getElementById('tgPanel').hidden, before: document.getElementById('tgPanel').previousElementSibling.id, title: document.getElementById('tgTitle').textContent, sub: document.getElementById('tgSub').textContent, tiles: [...document.querySelectorAll('#tgTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), acc: [...document.querySelectorAll('#tgTiles .tile b.lo')].length, cells: [...document.querySelectorAll('#tgTable > div')].map((e) => e.textContent), me: [...document.querySelectorAll('#tgTable .me')].map((e) => e.textContent), src: document.getElementById('tgSrc').textContent, keys: document.getElementById('keys').innerText.replace(/\n/g, ' '), text: document.getElementById('tgPanel').innerText })) }
      const sound = snap.stocks.find((o) => o.sym === mk(5).sym), tg0 = await tgOf(sound) // $TFJ, 400M shares: (11,200 − 1,600 − 640) ÷ 400 = $22.40; (6,400 − 4,800) ÷ 400 = $4.00; 2,560 + 1,024 + 640 + 240 + 1,440 − 4,800 = 1,104 ÷ 400 = $2.76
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
      check(`${tag}: an AI-infrastructure stock has no Aziz Value and is not ranked, with the reason as its note`, gpu.az == null && gpu.pr === 'ai' && gpu.note === 'Valued on its contracts, not its past' && gd.ct.peers.length === 2, [gpu.az, gpu.note])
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
      check(`${tag}: a drug developer before profits has no Aziz Value and is not ranked, its note says it is valued on its pipeline`, bio.az == null && bio.pr === 'B' && bio.note === 'Valued on its pipeline, which its filings do not price' && bdd.sc.months === 24 && bdd.models.every((m) => !m.used), [bio.az, bio.pr, bio.note, bdd.sc?.months])
      await open(bio)
      const scp = await page.evaluate(() => ({ vis: !document.getElementById('scPanel').hidden, after: document.getElementById('scPanel').previousElementSibling.id, eye: document.getElementById('scEye').textContent, title: document.getElementById('scTitle').textContent, sub: document.getElementById('scSub').textContent, tiles: [...document.querySelectorAll('#scTiles .tile')].map((t) => t.innerText.replace(/\n/g, ' ')), src: document.getElementById('scSrc').textContent, text: document.getElementById('scPanel').innerText, card: document.querySelector('#sfv').textContent, ct: !document.getElementById('ctPanel').hidden, pe: [...document.querySelectorAll('#models .model')].find((m) => /P\/S against its own history/.test(m.textContent))?.querySelector('.mwhy')?.textContent }))
      // cash 1.2B over 100M shares = $12.00; less borrowings 0.2B = $10.00; 12 x 1.2B / 0.6B burn = 24 months
      check(`${tag}: its panel's claim is the months of cash at its burn, with three tiles and the filings in its source line`, scp.vis && !scp.ct && scp.title === "$BIOZ has 24 months of cash at its last 12 months' burn" && scp.eye === bio.note && /drug developer before steady profits/.test(scp.sub) && scp.tiles.length === 3 && /^\$12\.00 cash and short-term investments a share: \$1\.20B at 30 Sep 2026 over 100\.0M shares$/.test(scp.tiles[0]) && /^\$10\.00 net cash a share, after borrowings of \$200M/.test(scp.tiles[1]) && /^\$500M spent on research and development over the 12 months to 30 Sep 2026, while its operations used \$600M of cash$/.test(scp.tiles[2]) && /its 10-Q for 30 Sep 2026 \(filed 6 Nov 2026\)/.test(scp.src) && /SIC 2836/.test(scp.src) && /Filed figures, not advice/.test(scp.src), [scp.title, scp.sub, scp.tiles, scp.src])
      check(`${tag}: every model of the drug developer says why it is not counted, nothing unformatted`, /^Not counted: it is valued on its pipeline/.test(scp.pe ?? '') && /has no Aziz Value/.test(scp.card) && !/undefined|NaN|\bnull\b|\[object/.test(scp.text) && (await seen('stockView')).leak === null && (await noScroll()), [scp.pe, scp.card])
      // rule E: an oil producer on its three through-cycle models
      const oil = snap.stocks.find((o) => o.s === 'OILZ'), od = detailOf(oil.sym), om = Object.fromEntries(od.models.map((m) => [m.k, m]))
      const three = [om.pen10, om.nm, om.ps].filter((m) => m.used)
      check(`${tag}: an oil producer's Aziz Value is the plain mean of its counted through-cycle models; spot P/E and DCF are not counted`, oil.pr === 'E' && three.length >= 2 && Math.abs(oil.az - three.reduce((a, m) => a + m.v, 0) / three.length) < 0.01 * oil.az && !om.pe.used && /commodity price as permanent/.test(om.pe.why) && !om.dcf.used && om.res.v === 80 && !om.res.used, [oil.az, three.map((m) => [m.k, m.v]), om.pe, om.res])
      await open(oil)
      const ep = await page.evaluate(() => ({ sc: !document.getElementById('scPanel').hidden, card: document.querySelector('#sfv').textContent, tiles: document.getElementById('modelsTiles').textContent, res: [...document.querySelectorAll('#models .model')].find((m) => /Reserve value per share/.test(m.textContent))?.textContent, text: document.getElementById('modelsPanel').innerText }))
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
      const saS = lastOf((o) => o.m === 'sa'); await open(saS); sp = await shPanel()
      check(`${tag}: a Saudi stock cannot be judged, with the page's own sentence`, sp.title === `$${saS.s} cannot be judged (ما ينحكم): no source of Saudi company statements gives interest income and debt yet` && sp.why[0] === SH_SAUDI.why && sp.rows.length === 0 && !sp.calc && clean(sp.text) && (await noScroll()), [sp.title, sp.why])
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
      const fb = await page.evaluate(() => { const d = document.querySelector('details[data-fund="BADF"]'); return { why: d.querySelector('.num').textContent, ar: d.querySelector('.fbody > .ar').textContent, heads: [...d.querySelectorAll('.h3')].map((h) => h.textContent).join('|'), rows: [...d.querySelectorAll('.hrow:not(.th)')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), text: d.innerText } })
      check(`${tag}: opening a fund reads its holdings and shows its reason, the non-compliant holdings and the largest ones with their weights and verdicts`, (await page.evaluate(() => window.__reads)).length === readsBefore + 1 && (await page.evaluate(() => window.__reads)).at(-1) === `site/d-${bucketOf('fund:BADF')}` && fb.why === 'Not compliant: 13.8% of the fund is in non-compliant shares and instruments, and my rule allows under 5%.' && fb.ar === FUNDS.list[1].why && fb.heads === 'Not compliant holdings (1)|All 3 holdings'
        && fb.rows.length === 4 && /^HPE Hewlett Packard Enterprise Co 0\.48% Not compliant · غير جائز الديون فوق 30٪$/.test(fb.rows[0]) && /^NVDA NVIDIA Corp 15\.47% Compliant · مختلط جائز بمتوسط سعر الربع$/.test(fb.rows[1]) && /^PLTR .* 2\.44% Cannot be judged · ما ينحكم النشاط يحتاج مراجعة$/.test(fb.rows[2]) && /1 of its 3 holdings cannot be judged\. Holdings as in its N-PORT report to the SEC for 30 Sep 2026, filed 25 Nov 2026/.test(fb.text), fb)
      await page.fill('input[data-fq="BADF"]', '10000'); await page.waitForTimeout(100)
      const fOut = await page.textContent('[data-fo="BADF"]')
      await page.fill('input[data-fq="BADF"]', '0'); await page.waitForTimeout(100)
      check(`${tag}: a fund's calculator multiplies the amount by the page's share for the quarter, a minimum when its coverage is partial`, fOut === `At least ${(10000 * FUNDS.list[1].calc.p).toFixed(2)} to purify for this quarter` && fOut === 'At least 4.78 to purify for this quarter' && (await page.textContent('[data-fo="BADF"]')) === '', fOut)
      await page.click('details[data-fund="UNKF"] > summary'); await page.waitForTimeout(300)
      check(`${tag}: a fund that cannot be judged keeps its reason and offers no amount it does not know`, /Cannot be judged: non-compliant 0\.7% and unknown 20\.0% together reach 5% or more\./.test(await page.textContent('details[data-fund="UNKF"]')) && (await page.textContent('details[data-fund="UNKF"] .fbody > .ar')) === FUNDS.list[2].why && (await page.locator('input[data-fq="UNKF"]').count()) === 0 && /the figures of only 16\.0% of the fund are known/.test(await page.textContent('details[data-fund="UNKF"]')))
      fp = await fv()
      check(`${tag}: nothing unformatted on the funds page, and no sideways scroll`, clean(fp.text) && !/\[object/.test(fp.text) && (await seen('fundsView')).claims.length === 1 && (await noScroll()), fp.text.slice(0, 200))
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
      check(`${tag}: the choice carries to the next stock, which offers its second option too`, sw.btns.join('|') === "Aziz Value|Sector analysts' view*|Second option" && sw.h2 === claimOf(med, mv.t.v, "the sector analysts' view"), sw)
      await page.reload(); await page.waitForTimeout(300); await page.click('#in').catch(() => {}); await page.waitForTimeout(900)
      sw = await vwOpen(med.sym)
      check(`${tag}: after a reload the page opens on the remembered view`, sw.store === 't' && sw.eye === "Sector analysts' view" && sw.h2 === claimOf(med, mv.t.v, "the sector analysts' view"), sw)
      await page.click('#vwSeg button[data-v="x"]'); await page.waitForTimeout(200)
      sw = await vwOpen(med.sym)
      check(`${tag}: the second option shows its value, claim, inputs and the test's result`, mv.x.k === 'evgp' && mv.x.v > 0 && sw.h2 === claimOf(med, mv.x.v, "the second option's value") && sw.eye === 'Second option' && /EV\/gross profit against its own history/.test(sw.det) && /Gross profit, 12 months\s+\$1\.80B/.test(sw.det) && /Its usual EV\/gross profit\s+\d+\.\d×/.test(sw.det) && /about as close to the price a year later as Aziz Value: a typical miss of 50% against 53% on the 2010–2023 dates, 81% against 87% on 2024–25/.test(sw.sfv) && sw.store === 'x', sw)
      sw = await vwOpen(bnk.sym)
      check(`${tag}: a stock with no second option shows Aziz Value while the choice is the second option`, sw.eye === 'Aziz Value' && sw.btns.join('|') === "Aziz Value*|Sector analysts' view" && sw.store === 'x', sw)
      const chpV = snap.stocks.find((o) => o.sym === 'NASDAQ:CHPZ'), cv2 = detailOf(chpV.sym).vw
      sw = await vwOpen(chpV.sym)
      check(`${tag}: a chip maker's second option is the 10-year margin on today's sales`, cv2.x.k === 'nm' && cv2.x.v > 0 && sw.h2 === claimOf(chpV, cv2.x.v, "the second option's value") && /Average net margin over its last 7 fiscal years/.test(sw.det) && /typical miss of 45% against 47%/.test(sw.sfv), sw)
      // a value the view cannot give says why, never a dash
      await page.click('#vwSeg button[data-v="t"]'); await page.waitForTimeout(100)
      sw = await vwOpen(first.sym)
      check(`${tag}: a stock whose view has no value says why in the card`, sw.h2 === `$${first.s} has no value in the sector analysts' view` && /Its statements are not on the SEC's 10-K\/10-Q data here/.test(sw.sfv) && !/undefined|NaN|\bnull\b|—/.test(sw.sfv) && sw.det === '', sw)
      const sa = snap.stocks.find((o) => o.m === 'sa'); sw = await vwOpen(sa.sym)
      check(`${tag}: a Saudi stock says the talk's sectors are read from SEC industry codes, which it has none of`, /this market's stocks have none/.test(sw.sfv) && (await noScroll()), sw.sfv.slice(0, 200))
      await page.click('#vwSeg button[data-v="az"]'); await page.waitForTimeout(100)
      sw = await vwOpen(bnk.sym)
      check(`${tag}: switching back gives the Aziz Value card and keeps that choice`, sw.eye === 'Aziz Value' && sw.store === 'az' && sw.det === null && !/Analysts' view/.test(sw.bench ?? ''), sw)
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
