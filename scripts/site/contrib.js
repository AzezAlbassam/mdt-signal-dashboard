// Each stock's share of the S&P 500's gain this year (plan B3): the Market page's "Who made this year's gain".
//   SEC_USER_AGENT=... node scripts/site/contrib.js fetch <SEC cache dir> <SPY daily closes> ...
//       reads SPY's N-PORT at SEC (scripts/sec/fetch.js secGet: cached, 3 a second, the contact never printed) and writes
//       scripts/site/data/spx-members.json: the index's members, their start-of-year weights and report prices, and SPY's
//       daily closes from the files given (data/us/bars/AMEX_SPY.json.gz, or a saved mcp-tv-get-ohlcv 1D answer such
//       as the daily quotes' ref.json). Public figures only (index membership and weights): the file is committed.
//   node scripts/site/contrib.js <computed.json>   prints the reading the page will show.
// The panel itself is built in scripts/site/snapshot.js from the computed stocks (their saved monthly prices) and the
// newest US session of the daily quotes (azq; compute.cjs passes it on as `usClose`).
//
// RULES, written before the first run on the saved prices (2026-12-01; nothing below was tuned on them):
// C1 Members and weights: the SPDR S&P 500 ETF Trust's (SPY) NPORT-P whose report date is the last on or before
//    2025-12-31. Its equity holdings (asset category EC, not cash collateral) are the members; a member's start weight
//    is its value over the value of all of them, so the weights add up to 1, as the index's do.
// C2 Which stock a holding is: its ISIN when a fund's saved N-PORT reports a ticker for it (data/shariah/nport-latest.jsonl),
//    else its name matched to SEC's company list (engine/funds.js mapHolding) and that company's first SEC ticker. Two
//    holdings on one ticker (share classes without an ISIN seed) are both left unmatched, never guessed.
// C3 Start price: the stock's saved monthly close for December 2025 (TradingView 1M, split-adjusted when fetched).
//    Checked against the N-PORT price of 31 Dec (value / shares): within 2%, or within 2% of a whole split ratio
//    (2 to 20, or its inverse: a split during 2026), it stands; otherwise the stock is left out ("price check failed").
// C4 End price: its close in the newest US session saved by the daily quotes (scripts/site/quotes.js). A member without
//    a close that session is left out. If its newest saved monthly close and that close differ by more than 2x either
//    way, a split may lie between them: left out.
// C5 Contribution, in points of the index: c = start weight x (end / start - 1). The index's own move is SPY's price
//    change from its 2025-12-31 close to its close on the end date (TradingView, split-adjusted, not for dividends).
//    The check: SPY's move minus the sum of the contributions found. With every member priced the two should agree within
//    2 points (plan B3); with members missing, the gap is theirs plus the check's own error, and the page says so.
// C6 Share of the gain: c / SPY's move. The page lists the 10 largest contributions and the 10 most negative. How
//    concentrated: the fewest stocks whose contributions, largest first, reach half of SPY's move. With members missing
//    this is an upper bound ("at most N": a missing member can only add to the top). If the stocks found do not reach
//    half, the page says so and gives no count.
// C7 The title states that count and SPY's move ("At most N stocks made half of the S&P 500's x% rise this year"); a
//    falling year says "fall" and counts the most negative contributions toward half of the fall. Coverage of the
//    index's weight is always on the page; under 90% the panel says it shows the covered part only.
//
// POST-HOC 2026-12-02, written and committed before its first run (the first run under C1-C7 priced 215 of 503
// members, 82.1% of the weight; C1-C7 stay as they are for the members on the site's lists):
// C8 Members missing from the site's lists. Start price: SPY's N-PORT itself, value / shares on 31 Dec 2025 (accession
//    0001410368-26-020131; `p` in spx-members.json). End price: their close from ONE TradingView
//    mcp-tv-get-symbol-data-batch round (about 6 calls of 50 symbols; price columns only: close, 52-week high and low;
//    the exchange from SEC's company_tickers_exchange). The close must be of the same session as the site's newest US
//    quotes (azq): the round also asks AMEX:SPY and a few stocks saved in azq, and every one of them must equal its
//    saved close of that session (SPY: spx-members.json's close of that day), else the round is not used. On a page
//    whose end date is another session the round is not used (those members are "not on the site's lists" again).
//    Split check: the N-PORT price must lie within 0.97 x the 52-week low .. 1.03 x the 52-week high of the round
//    (TradingView's, split-adjusted; 31 Dec 2025 lies inside the 52 weeks to any session up to 30 Dec 2026), the stocks
//    page's own pxDue test; otherwise left out ("split check failed"). A spin-off is not adjusted in the N-PORT price
//    (known limit; the sum test shows it).
// C9 The 12 holdings C2 left unmatched (renamed or bought since): each N-PORT CUSIP has a candidate SEC CIK in RENAMED,
//    accepted only when SEC's submissions for that CIK give the holding's name as the company's current or a former
//    name; its ticker is then the first of the submissions' tickers, or for Fox Corp's two classes the class SEC's 13F
//    list (2025 Q4) gives each CUSIP (CL A: FOXA, CL B: FOX), which must be among those tickers. A company whose
//    submissions list no ticker stays out with its Form 25 / 25-NSE date ("bought or delisted during 2026"); no deal
//    price is used. A holding that cannot be matched stays out, with its reason.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { secGet } from '../sec/fetch.js'
import { buildMaps, mapHolding } from '../../engine/funds.js'
import { rowsOf } from './quotes.js'

export const START = '2025-12-31', TOL = 0.02, FULL = 0.9, TOP = 10
const COLS = ['close', 'volume', 'price_52_week_high', 'price_52_week_low'] // C8: price columns only
const FILE = new URL('./data/spx-members.json', import.meta.url)
const day = (s) => new Date(s * 1000).toISOString().slice(0, 10)
const norm = (t) => String(t ?? '').toUpperCase().replace(/[.\-/]/g, '.')
// C9: the N-PORT CUSIP of each holding C2 left unmatched -> its candidate SEC CIK (and, for a company with two classes, the
// ticker and the 13F list's class description); every candidate is checked against SEC's submissions in `plan`.
export const RENAMED = {
  '053484101': ['915912'], '127097103': ['858470'], '15677J108': ['1725057'], '285512109': ['712515'], '29476L107': ['906107'],
  '35137L105': ['1754301', 'FOXA', 'CL A'], '35137L204': ['1754301', 'FOX', 'CL B'], '354613101': ['38777'], '436440101': ['859737'],
  '69932A204': ['2041610'], '902973304': ['36104'], '934423104': ['1437107'],
}
const F13 = 'https://www.sec.gov/files/investment/13flist2025q4.txt'
const nameKey = (x) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** C9: one unmatched holding against SEC's submissions for its candidate -> { t, via } | { gone } | { why } */
export function matchRenamed(h, subs, list13f, cand) {
  if (!cand) return { why: 'no SEC company found for its CUSIP' }
  const names = [subs?.name, ...(subs?.formerNames ?? []).map((f) => f.name)].filter(Boolean)
  if (!names.some((x) => nameKey(x).startsWith(nameKey(h.name)))) return { why: `SEC CIK ${cand[0]} is not ${h.name} under any of its names` }
  const via = `SEC CIK ${cand[0]}, ${subs.name}${nameKey(subs.name).startsWith(nameKey(h.name)) ? '' : ` (formerly ${h.name})`}`
  const tk = (subs.tickers ?? []).filter((t) => !/-WT$|-P[A-Z]$/.test(t))
  if (!tk.length) {
    const r = subs.filings?.recent ?? {}, i = (r.form ?? []).findIndex((f) => f === '25' || f === '25-NSE')
    return i >= 0 ? { gone: `delisted ${r.filingDate[i]} (Form ${r.form[i]}), ${via}` } : { why: `SEC CIK ${cand[0]} lists no ticker and no Form 25` }
  }
  if (!cand[1]) return { t: tk[0], via }
  const line = (String(list13f ?? '').split('\n').find((l) => l.startsWith(`${h.cusip}*`)) ?? '')
  return line.includes(cand[2]) && tk.includes(cand[1]) ? { t: cand[1], via: `${via}, ${cand[2]} in SEC's 13F list` } : { why: `its class could not be told from SEC's 13F list` }
}

/** C1: an NPORT-P primary_doc.xml -> { asOf, netAssets, holdings: [{ name, title, cusip, isin, balance, units, usd, asset, collateral }] } */
export function parseNport(xml) {
  const tag = (s, t) => (s.match(new RegExp(`<${t}>([^<]*)</${t}>`)) ?? [])[1]?.trim() ?? null
  const num = (s) => (s != null && /^-?\d+(\.\d+)?([eE]-?\d+)?$/.test(s) ? +s : null)
  const ent = (s) => s?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  const holdings = [...xml.matchAll(/<invstOrSec>([\s\S]*?)<\/invstOrSec>/g)].map(([, b]) => ({
    name: ent(tag(b, 'name')), title: ent(tag(b, 'title')), cusip: tag(b, 'cusip'), isin: (b.match(/<isin value="([^"]+)"/) ?? [])[1] ?? null,
    balance: num(tag(b, 'balance')), units: tag(b, 'units'), usd: num(tag(b, 'valUSD')), asset: tag(b, 'assetCat'),
    collateral: tag(b, 'isCashCollateral') === 'Y' || /cashCollateralCondition/.test(b),
  }))
  return { asOf: tag(xml, 'repPdDate'), netAssets: num(tag(xml, 'netAssets')), holdings }
}

/** C1 + C2: the members with their start weights; `match(h)` gives a holding's ticker or null */
export function membersOf(holdings, match) {
  const eq = holdings.filter((h) => h.asset === 'EC' && !h.collateral && h.usd > 0)
  const total = eq.reduce((a, h) => a + h.usd, 0)
  const rows = eq.map((h) => ({ n: h.name, t: match(h), w: h.usd / total, p: h.units === 'NS' && h.balance > 0 ? h.usd / h.balance : null }))
  const seen = {}
  for (const r of rows) if (r.t) seen[norm(r.t)] = (seen[norm(r.t)] ?? 0) + 1
  for (const r of rows) if (r.t && seen[norm(r.t)] > 1) r.t = null // C2: two holdings on one ticker, both unmatched
  return rows.map((r) => ({ ...r, w: +r.w.toPrecision(8), p: r.p == null ? null : +r.p.toFixed(4) }))
}

/** C3: does the saved December close agree with the report price, directly or across a whole split? */
export function priceAgrees(report, saved) {
  if (!(report > 0) || !(saved > 0)) return false
  const r = report / saved
  for (let k = 1; k <= 20; k += 1) if (Math.abs(r / k - 1) <= TOL || Math.abs(r * k - 1) <= TOL) return true
  return false
}

const decClose = (px) => { const i = (px?.t ?? []).findIndex((t) => day(t).startsWith(START.slice(0, 7))); return i >= 0 ? px.c[i] : null }

/** C3-C7: the panel, from the members file, the computed stocks ({ sym, px }) and the newest US session ({ date, rows: { sym: close } }) */
export function contribPanel(data, stocks, close) {
  if (!data?.members?.length) return { none: 'The index members have not been read from SPY\'s N-PORT yet' }
  if (!close?.date) return { none: 'No US session of daily quotes is saved' }
  const bySym = {}
  for (const s of stocks ?? []) if (s.market === 'us') bySym[norm(s.sym.split(':')[1])] = s
  const out = [], why = { 'not on the site\'s lists': 0, 'not matched to a ticker': 0, 'no December 2025 close saved': 0, 'price check failed': 0, 'no close on the end date': 0, 'a split may lie between the saved prices': 0, 'bought or delisted during 2026': 0, 'split check failed': 0 }
  const wOut = { ...why }
  const drop = (m, k) => { why[k] += 1; wOut[k] += m.w }
  const tv = data.tv?.date === close.date ? data.tv : null // C8: a round of the page's own session only
  let nTv = 0
  for (const m of data.members) {
    if (m.gone) { drop(m, 'bought or delisted during 2026'); continue } // C9
    if (!m.t) { drop(m, 'not matched to a ticker'); continue }
    const s = bySym[norm(m.t)]
    if (!s && tv) { // C8: the N-PORT's own price, the round's close, the 52-week range as the split check
      const q = tv.rows[norm(m.t)]
      if (!q) { drop(m, 'no close on the end date'); continue }
      const [b, lo, hi] = q
      if (!(m.p > 0 && b > 0 && m.p >= 0.97 * lo && m.p <= 1.03 * hi)) { drop(m, 'split check failed'); continue }
      const r = b / m.p - 1
      out.push({ t: norm(m.t), n: m.n, w: m.w, a: m.p, b, r: +r.toFixed(6), c: +(m.w * r).toFixed(8) }); nTv += 1; continue
    }
    if (!s) { drop(m, 'not on the site\'s lists'); continue }
    const a = decClose(s.px), b = close.rows[s.sym]
    if (!(a > 0)) { drop(m, 'no December 2025 close saved'); continue }
    if (!priceAgrees(m.p, a)) { drop(m, 'price check failed'); continue }
    if (!(b > 0)) { drop(m, 'no close on the end date'); continue }
    const lastPx = s.px.c.at(-1)
    if (lastPx > 0 && (b / lastPx > 2 || lastPx / b > 2)) { drop(m, 'a split may lie between the saved prices'); continue }
    const r = b / a - 1
    out.push({ t: s.sym.split(':')[1], n: m.n, w: m.w, a, b, r: +r.toFixed(6), c: +(m.w * r).toFixed(8) })
  }
  const covered = out.reduce((x, m) => x + m.w, 0), sum = out.reduce((x, m) => x + m.c, 0)
  const s0 = data.spy?.c?.[START], s1 = data.spy?.c?.[close.date]
  const spy = s0 > 0 && s1 > 0 ? { a: s0, b: s1, r: s1 / s0 - 1 } : null
  const move = spy?.r ?? null, up = move == null || move >= 0
  const ranked = [...out].sort((x, y) => (up ? y.c - x.c : x.c - y.c))
  let half = null
  if (move) { let acc = 0; for (let i = 0; i < ranked.length; i += 1) { acc += ranked[i].c; if (Math.abs(acc) >= Math.abs(move) / 2 && Math.sign(acc) === Math.sign(move)) { half = i + 1; break } } }
  const top = [...out].sort((x, y) => y.c - x.c)
  return {
    from: START, to: close.date, nport: data.nport, members: data.members.length, n: out.length, covered: +covered.toFixed(6), full: +covered.toFixed(6) >= FULL,
    wmax: Math.max(...data.members.map((m) => m.w)), complete: out.length === data.members.length, sum: +sum.toFixed(6), spy, spySrc: data.spySrc, gap: move == null ? null : +(move - sum).toFixed(6),
    tv: tv ? { n: nTv, src: tv.src } : null, half, top10: move ? +(ranked.slice(0, TOP).reduce((x, m) => x + m.c, 0) / move).toFixed(4) : null,
    best: top.slice(0, TOP).filter((m) => m.c > 0), worst: top.slice(-TOP).reverse().filter((m) => m.c < 0),
    left: Object.entries(why).filter(([, v]) => v).map(([k, v]) => ({ why: k, n: v, w: +wOut[k].toFixed(6) })),
    all: top.map((m) => [m.t, m.n, +m.w.toFixed(6), m.r, m.c]),
  }
}

/** SPY's daily closes from data/us/bars (.json.gz: { date, close }) or a saved ohlcv answer ({ t, c } in seconds) */
function closesOf(file) {
  const raw = file.endsWith('.gz') ? JSON.parse(gunzipSync(readFileSync(file))) : JSON.parse(readFileSync(file, 'utf8'))
  const b = raw.answer?.bars ?? raw.payload?.bars ?? raw.bars ?? raw
  if (b.date) return Object.fromEntries(b.date.map((d, i) => [d, b.close[i]]))
  const today = new Date().toISOString().slice(0, 10) // a daily bar dated today may still be forming: never kept
  return Object.fromEntries(b.t.map((t, i) => [day(t), b.c?.[i] ?? b.close[i]]).filter(([d]) => d < today))
}

const main = process.argv[1] === fileURLToPath(import.meta.url)
if (main && process.argv[2] === 'fetch') {
  const get = secGet(process.argv[3])
  const subs = get('https://data.sec.gov/submissions/CIK0000884394.json'), r = subs.filings.recent
  const i = r.form.map((f, j) => (f === 'NPORT-P' && r.reportDate[j] <= START ? j : -1)).filter((j) => j >= 0).sort((a, b) => (r.reportDate[b] > r.reportDate[a] ? 1 : -1))[0] // C1
  const acc = r.accessionNumber[i], url = `https://www.sec.gov/Archives/edgar/data/884394/${acc.replace(/-/g, '')}/primary_doc.xml`
  const np = parseNport(get(url, false))
  if (np.asOf !== r.reportDate[i]) throw new Error(`the report says ${np.asOf}, SEC's index ${r.reportDate[i]}`)
  const cos = Object.values(get('https://www.sec.gov/files/company_tickers.json')).map((c) => ({ cik: String(c.cik_str).padStart(10, '0'), ticker: c.ticker, title: c.title }))
  const first = new Map()
  for (const c of cos) if (!first.has(c.cik)) first.set(c.cik, c.ticker)
  const seedIsin = new Map()
  if (existsSync('data/shariah/nport-latest.jsonl')) for (const l of readFileSync('data/shariah/nport-latest.jsonl', 'utf8').trim().split('\n')) for (const h of JSON.parse(l).holdings ?? []) if (h.ticker && h.isin) seedIsin.set(h.isin, h.ticker)
  const maps = buildMaps(cos)
  const members = membersOf(np.holdings, (h) => seedIsin.get(h.isin) ?? first.get(mapHolding({ ...h, country: 'US' }, maps).cik) ?? null)
  const spy = Object.assign({}, ...process.argv.slice(4).map(closesOf))
  if (!(spy[START] > 0)) throw new Error(`no SPY close on ${START} in the files given`)
  writeFileSync(FILE, JSON.stringify({
    nport: { fund: 'SPDR S&P 500 ETF Trust (SPY)', form: 'NPORT-P', accession: acc, filed: r.filingDate[i], asOf: np.asOf, url },
    spySrc: 'TradingView AMEX:SPY daily closes, split-adjusted, not for dividends', spy: { c: Object.fromEntries(Object.entries(spy).filter(([d]) => d >= START).sort()) },
    fetched: new Date().toISOString().slice(0, 10), members,
  }))
  const un = members.filter((m) => !m.t)
  console.log(`${acc} (report ${np.asOf}, filed ${r.filingDate[i]}): ${members.length} members, ${un.length} unmatched (${(100 * un.reduce((a, m) => a + m.w, 0)).toFixed(2)}% of the weight): ${un.map((m) => m.n).join('; ')}`)
  console.log(`SPY closes ${Object.keys(spy).filter((d) => d >= START).sort().join(', ')}`)
} else if (main && process.argv[2] === 'plan') { // C9 into the members file, then the C8 round's batches (about 6 of 50)
  const [cache, azqDoc, work] = process.argv.slice(3), get = secGet(cache), data = JSON.parse(readFileSync(FILE, 'utf8'))
  const eq = parseNport(get(data.nport.url, false)).holdings.filter((h) => h.asset === 'EC' && !h.collateral && h.usd > 0)
  if (eq.length !== data.members.length || eq.some((h, i) => h.name !== data.members[i].n)) throw new Error('the N-PORT holdings and the members file differ')
  const list13f = get(F13, false)
  eq.forEach((h, i) => {
    const m = data.members[i]
    if (m.t || m.gone) return
    const cand = RENAMED[h.cusip], r = matchRenamed(h, cand && get(`https://data.sec.gov/submissions/CIK${cand[0].padStart(10, '0')}.json`), list13f, cand)
    if (r.t && data.members.some((o) => o !== m && norm(o.t) === norm(r.t))) r.why = `${r.t} is already another member's`
    Object.assign(m, r.why ? { why: r.why } : r)
    console.log(`C9 ${h.name} (${h.cusip}): ${r.why ? `unmatched, ${r.why}` : r.gone ? `out, ${r.gone}` : `${r.t}, ${r.via}`}`)
  })
  writeFileSync(FILE, JSON.stringify(data))
  const site = new Set(Object.keys(JSON.parse(readFileSync(azqDoc, 'utf8')).rows).map((s) => norm(s.split(':')[1])))
  const ex = new Map(get('https://www.sec.gov/files/company_tickers_exchange.json').data.map(([, , t, e]) => [norm(t), e]))
  const TV = { NYSE: 'NYSE', Nasdaq: 'NASDAQ', CBOE: 'CBOE' }, ask = []
  for (const m of data.members) if (m.t && !m.gone && !site.has(norm(m.t))) { const e = TV[ex.get(norm(m.t))]; if (e) ask.push(`${e}:${norm(m.t)}`); else console.log(`no US exchange at SEC for ${m.t}`) }
  const anchors = ['AMEX:SPY', ...Object.keys(JSON.parse(readFileSync(azqDoc, 'utf8')).rows).sort().slice(0, 5)] // C8 session check
  const per = Math.ceil(ask.length / Math.ceil((ask.length + anchors.length) / 50))
  for (let k = 0; k * per < ask.length; k += 1) writeFileSync(`${work}/batch-${String(k + 1).padStart(2, '0')}.json`, JSON.stringify({ symbols: [...(k === 0 ? anchors : []), ...ask.slice(k * per, (k + 1) * per)].slice(0, 50), columns: COLS }))
  console.log(`${ask.length} members to ask in ${Math.ceil(ask.length / per)} calls of up to 50 (anchors in the first)`)
} else if (main && process.argv[2] === 'tv') { // C8: the round's answers, checked to be of the azq session, into the members file
  const [azqDoc, ...resps] = process.argv.slice(3), data = JSON.parse(readFileSync(FILE, 'utf8')), azq = JSON.parse(readFileSync(azqDoc, 'utf8'))
  const got = {}, lost = {}
  for (const f of resps) { const b = JSON.parse(readFileSync(f.replace(/resp-/, 'batch-'), 'utf8')), r = rowsOf(JSON.parse(readFileSync(f, 'utf8')), b.symbols); Object.assign(got, r.rows); Object.assign(lost, r.lost) }
  const spy = got['AMEX:SPY']?.close, want = data.spy.c[azq.date], same = (a, b) => Math.abs(a / b - 1) < 1e-6
  const anchors = Object.keys(got).filter((s) => azq.rows[s])
  if (!(spy > 0 && want > 0 && same(spy, want))) throw new Error(`SPY ${spy} in the round against ${want} saved for ${azq.date}: not the same session`)
  if (anchors.length < 3 || anchors.some((s) => !same(got[s].close, azq.rows[s].close))) throw new Error(`the round's closes differ from azq ${azq.date}: ${anchors.map((s) => `${got[s].close}/${azq.rows[s].close}`).join(' ')}`)
  const row = (r) => (r?.close > 0 && r.price_52_week_low > 0 && r.price_52_week_high > 0 ? [r.close, r.price_52_week_low, r.price_52_week_high] : null)
  const by = {}
  for (const [s, r] of [...Object.entries(azq.rows), ...Object.entries(got)]) by[norm(s.split(':')[1])] = row(r) // the round wins
  // every member's close of the session, from the round or the daily quotes alike, so the file does not tell which (the list is private)
  data.tv = { date: azq.date, src: `TradingView closes of ${azq.date} (one mcp-tv-get-symbol-data-batch round, checked against the site's daily quotes of that session)`, rows: Object.fromEntries(data.members.filter((m) => m.t && !m.gone && by[norm(m.t)]).map((m) => [norm(m.t), by[norm(m.t)]]).sort()) }
  writeFileSync(FILE, JSON.stringify(data))
  console.log(`session ${azq.date} checked: SPY ${spy}, ${anchors.length} azq anchors equal; ${Object.keys(data.tv.rows).length} members with a close; not answered: ${Object.entries(lost).map(([s, w]) => `${s} (${w})`).join('; ') || 'none'}`)
} else if (main) {
  const c = JSON.parse(readFileSync(process.argv[2], 'utf8')), p = contribPanel(JSON.parse(readFileSync(FILE, 'utf8')), c.stocks, c.usClose)
  if (p.none) { console.log(p.none); process.exit(1) }
  const pts = (x) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(2)}`
  console.log(`${p.from} to ${p.to}: ${p.n} of ${p.members} members priced, ${(100 * p.covered).toFixed(1)}% of the weight`)
  console.log(`sum of contributions ${pts(p.sum)} pts; SPY ${p.spy ? pts(p.spy.r) : 'n/a'}%; gap ${p.gap == null ? 'n/a' : pts(p.gap)} pts`)
  console.log(`half of the move: ${p.half ?? 'not reached'} stocks${p.complete ? '' : ' (at most)'}; top 10: ${p.top10 == null ? 'n/a' : (100 * p.top10).toFixed(1)}% of it`)
  for (const m of p.best) console.log(`  + ${m.t.padEnd(6)} w ${(100 * m.w).toFixed(2)}%  r ${pts(m.r)}%  c ${pts(m.c)} pts  share ${p.spy ? (100 * m.c / p.spy.r).toFixed(1) : '?'}%`)
  if (p.tv) console.log(`C8: ${p.tv.n} members priced from the N-PORT and the TradingView round`)
  for (const m of p.worst) console.log(`  - ${m.t.padEnd(6)} w ${(100 * m.w).toFixed(2)}%  r ${pts(m.r)}%  c ${pts(m.c)} pts`)
  for (const l of p.left) console.log(`  left out: ${l.n} ${l.why} (${(100 * l.w).toFixed(2)}% of the weight)`)
}
