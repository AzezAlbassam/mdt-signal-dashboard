// Every site stock's close, every trading day (plan A6, 2026-12-01). It replaces the staged refresh of 2026-11-29
// (favourites and a quarter of the rest a run): the owner's TradingView subscription now allows 500 calls a day and 50 a
// minute (https://www.tradingview.com/mcp/docs, read 2026-12-01), and a whole market is 15 (US) or 6 (Tadawul) calls.
// One run per market, after its close: US after 16:15 New York, Tadawul after 15:20 Riyadh (Sunday to Thursday). The
// exact steps are in progress/DAILY-QUOTES.md.
//   (first: one mcp-tv-get-ohlcv of the market's reference, MARKETS[m].ref, 1D, from 10 days back -> <work dir>/ref.json)
//   node scripts/site/quotes.js plan <export dir> <us|sa> <work dir>   -> plan.json and batch-NN.json (50 symbols each),
//     or nothing to call when the export already holds azq/<session>-<us|sa>
//   (then one mcp-tv-get-symbol-data-batch per batch-NN.json, saved as resp-NN.json; stop at the first refusal)
//   node scripts/site/quotes.js ingest <work dir>                       -> <work dir>/azq/<session>-<us|sa>.json
// Rules, written before the first run:
// - The day of a quote is the session of the market's reference's last daily bar (SPY for the US, TASI for Tadawul;
//   a bar's time is its session's open), never the clock: a weekend or holiday run gets the last session.
// - If that session is still open (its date is today where the market is and the time is before the cut-off above), the
//   batch's close is not a close yet: the quote kept is the previous session's close (close - change_abs), dated the
//   bar before, with its change and volume unknown (null; the 52-week range stays the saved quote's).
//   POST-HOC (2026-12-01, after the first run; procedure only): the session and whether it is open are decided by `plan`,
//   before any batch call, and a session already saved is not asked again.
// - A symbol asked for and not answered, answered without a positive close, or answered after the close with no volume
//   that session, is reported with its reason and not stored, never zero-filled: it keeps its older saved quote.
// - One document a market and session, azq/<session>-<us|sa>: { at, date, market, rows: { sym: row } }; `at` is the
//   session's close (US 21:00 UTC, Tadawul 12:00 UTC), so the site dates the quote by its session. compute.cjs lays
//   each row over the stock's newest saved quote (qsnap) when it is newer: the batch serves prices only, so the
//   fundamentals stay those of the saved quote and freshQuote (engine/fairvalue.js) puts the ratios at the new close.
// POST-HOC (2026-12-01, after seeing the site): the month bars. A stock's monthly closes (cache/<sym>.px, TradingView 1M
// bars) were refreshed only when the stocks page was opened, so 620 of 704 US stocks ended in October while their quote
// was of 1 December, and pace.js ownSeries (growth and risk lines, dividend panel) and signals.js momentum refused them
// as more than a month behind. fillMonths, in compute.cjs's reader (the database is not changed by it):
// - an azq document that is the LAST session of its calendar month (NYSE calendar for US, pring.js tradingDays;
//   Tadawul Sunday to Thursday) and whose session has closed gives that month's bar to each of its stocks whose saved
//   series ends in the month before: t = the month's first session open (as TradingView's bars), c = that close;
// - the current month is never stored as a bar: today's quote stays its forming value (ownSeries, momentum);
// - a saved bar is never changed: when the month already has one that differs from the close by over 0.5%, it is
//   reported; a series that ends earlier than the month before is left as it is and reported (no month is skipped).
// Checked before use: the 30 Nov closes against TradingView's final November 1M bars saved by the A8 rounds (scratchpad
// a6x/raw), every stock with both, within 0.1% (2026-12-01: 3 of 3 exact; 3 more in the page's own 1 Dec refresh, exact).
// `node scripts/site/quotes.js months <export dir> <out dir> [cache dir]` writes the same bars as `px` updates for the
// database (progress/DAILY-QUOTES.md step 9).
// POST-HOC (2026-12-01b, after the first run): a bar saved while its month was still forming is replaced. The first run
// found 77 stocks whose November bar the stocks page saved on 3-14 Nov (its last TradingView bar is the forming month);
// they were 0.55% to 91% off the 30 Nov close (one: 206.69 against 152.55) and fed momentum, the growth and risk lines,
// the dividend panel and the own-history models as final. A month's bar saved before its last session is not its close:
// - when an azq document holds a month's LAST session, closed, its close replaces the saved bar of that month (t kept)
//   when the stock's px was saved (cache pxAt) before that session's close, or at an unknown time (no pxAt);
// - a bar saved after that close is TradingView's final bar and is kept (a split since the session is adjusted in it,
//   the azq close is not); one differing by over 0.5% is still reported;
// - closed months only: the forming month has no closed last session, so it is never replaced (nor added);
// - every replacement is reported with its old and new value (`replaced`); `months` writes those stocks too.
// - split guard (both rules, adding and replacing): the azq close is the price of its day, the saved bars are
//   TradingView's, split-adjusted when fetched. When the stock's newest saved quote (qsnap) gives a 52-week range and the
//   close, or a saved close of the 335 days before it, lies outside 0.97 x low .. 1.03 x high (the stocks page's own test
//   that TradingView has adjusted a split since, pxDue), the series is left as it is and the stock is reported (`basis`):
//   the page's next price call fetches it again. Found on the first run: one November split (a forming bar of 1037.40
//   against a close of 89.83) and three reverse splits among the bars added.
// POST-HOC 2026-12-06 (split basis; the review of that day): a saved quote's share count and per-share figures can stay
// on the basis before a split long after its close is on the new one. A flash-memory maker's 8-for-1 forward split (8-K
// of 19 Nov 2026): TradingView's answer saved on 2 Dec carried a post-split close (93.87) and a split-adjusted 52-week
// range beside 142.3M shares, an EPS of 124.745 and a 1-year target of 2,168.8, all pre-split; freshQuote priced its
// market value on 142.3M shares ($14.6B for about $117B) while the SEC statements were on 1,232M, and its Aziz Value
// came out 21 times the price. Nothing put the saved quote on the basis of the SEC split ledger. splitBasis, in
// compute.cjs after the SEC statements are read, for each saved quote (every qsnap row, the daily-quote overlay too):
// - the splits it may predate: those of the stock's SEC split ledger (statements.js detectSplits and the 8-K splits of
//   withAnnounced) dated after the quarter end its figures are of (fiscal_period_end_fq; else its own time); f = the
//   product of their ratios;
// - it is on the old basis when its share count (total_shares_outstanding) times f is within 25% of the SEC's latest
//   diluted share count (already on today's basis through the ledger) and nearer to it than the count itself; a quote
//   TradingView already moved to the new basis is left as it is (of the 14 ledger splits since June 2026 on 6 Dec, 13);
// - then: the share count x f; every per-share figure (EPS, its forecasts, the analysts' targets, the next dividend) / f;
//   ratios and dollar figures (P/E, market value at its own ratio price) as they are; the close, its change and the
//   52-week range / f too only for the splits dated after the quote's own time (a quote of before the split).
//   ponytail: a split is dated by its 8-K or first filing on the new basis, not by its first trading day on it; a close
//   saved between the two would stay on the old basis (the daily quotes give a close after it within a session).
import fs from 'node:fs'
import path from 'node:path'
import { tradingDays } from './pring.js'
import { allShares, ratioPrice } from '../../engine/fairvalue.js'

const BATCH = 50
export const MARKETS = {
  us: { list: 'us', ref: 'AMEX:SPY', tz: 'America/New_York', cut: '16:15', close: 'T21:00:00Z', open: '09:30' },
  sa: { list: 'sa', ref: 'TADAWUL:TASI', tz: 'Asia/Riyadh', cut: '15:20', close: 'T12:00:00Z', open: '10:00' },
}
export const COLUMNS = ['description', 'currency', 'close', 'change', 'change_abs', 'volume', 'price_52_week_high', 'price_52_week_low']
const body = (f) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return d.data ?? d }
// a column not answered is left out, so the saved quote's value stays (compute.cjs layQuotes)
const keep = (r, ks) => Object.fromEntries(ks.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]))
const local = (ms, tz) => new Date(ms).toLocaleString('sv-SE', { timeZone: tz }) // "YYYY-MM-DD HH:MM:SS"

/** Which session the batch's prices belong to, from the reference's daily bars (`t` in seconds, session opens). */
export function sessionOf(ref, market, now = Date.now()) {
  const m = MARKETS[market], t = (ref?.bars?.t ?? ref?.payload?.bars?.t ?? []).slice()
  if (t.length < 2) throw new Error(`the reference ${m.ref} has fewer than 2 daily bars`)
  const days = t.map((s) => local(s * 1000, m.tz).slice(0, 10)), last = days.at(-1), [today, hm] = local(now, m.tz).split(' ')
  const open = last === today && hm.slice(0, 5) < m.cut
  return { date: open ? days.at(-2) : last, open }
}

/** The rows to store and the symbols left out with their reason, from one batch answer; throws on a refusal. */
export function rowsOf(resp, asked, open = false) {
  const p = resp?.payload ?? resp?.structuredContent ?? resp
  if (!p || p.success === false || typeof p.data !== 'object' || p.data == null) throw new Error(`not a batch answer: ${JSON.stringify(p?.error ?? p?.message ?? Object.keys(p ?? {})).slice(0, 200)}`)
  const rows = {}, lost = {}, why = Object.fromEntries((p.missing ?? []).map((x) => [x.symbol, x.reason ?? 'not found']))
  for (const sym of asked) {
    const r = p.data[sym]
    if (!r) lost[sym] = why[sym] ? `TradingView: ${why[sym]}` : p.partial ? 'its market did not answer (partial)' : 'not answered'
    else if (!(r.close > 0)) lost[sym] = 'no price'
    else if (open) {
      if (!Number.isFinite(r.change_abs)) lost[sym] = 'session open and no change to take the previous close from'
      else rows[sym] = { ...keep(r, ['description', 'currency']), close: +(r.close - r.change_abs).toFixed(6), change: null, volume: null }
    } else if (!(r.volume > 0)) lost[sym] = 'no trade that session (volume 0)'
    else rows[sym] = keep(r, COLUMNS.filter((k) => k !== 'change_abs'))
  }
  return { rows, lost }
}

/**
 * compute.cjs's reader: every azq document of the export `store` (key -> document) folded into one saved-quote document
 * qsnap/azq, the newest row of a stock winning. A row newer than the stock's newest qsnap quote is laid over it: the batch
 * serves price columns only, so the saved fundamentals stay; a null in the row is a price field not known that session
 * and replaces the saved one; the saved close is kept as `saved_close`. A row not newer is dropped. The azq documents
 * leave the store. Changes `store` in place.
 */
export function layQuotes(store) {
  const best = {}, saved = {}
  for (const [k, d] of Object.entries(store)) if (k.startsWith('azq/')) for (const [sym, row] of Object.entries(d.rows ?? {})) if (row?.close > 0 && !(best[sym]?.at >= d.at)) best[sym] = { sym, at: d.at, row }
  for (const [k, d] of Object.entries(store)) if (k.startsWith('qsnap/')) for (const v of Object.values(d.rows ?? {})) if (v?.sym && !(saved[v.sym]?.at > v.at)) saved[v.sym] = v
  // POST-HOC 2026-12-08 (A4c): the saved quote's own close stays beside the new one (`saved_close`): its market value
  // and ratios were computed at that price, and with no P/E nothing else in the row says so (engine freshQuote, tv.px)
  for (const v of Object.values(best)) if (saved[v.sym]?.at >= v.at) delete best[v.sym]; else v.row = { ...saved[v.sym]?.row, ...v.row, ...(saved[v.sym]?.row?.close > 0 ? { saved_close: saved[v.sym].row.close } : {}) }
  for (const k of Object.keys(store)) if (k.startsWith('azq/')) delete store[k]
  if (Object.keys(best).length) store['qsnap/azq'] = { rows: Object.fromEntries(Object.values(best).map((v) => [v.sym.replace(/[^A-Za-z0-9_-]/g, '_'), v])) }
  return store
}

// ---- a saved quote on the split ledger's basis (POST-HOC 2026-12-06, header "split basis")
const PER_SHARE = ['earnings_per_share_diluted_ttm', 'earnings_per_share_fq', 'earnings_per_share_fy', 'earnings_per_share_forecast_fq', 'earnings_per_share_forecast_next_fq',
  'earnings_per_share_forecast_next_fy', 'price_target_1y', 'price_target_high', 'price_target_low', 'dividend_amount_upcoming']
const PRICES = ['close', 'saved_close', 'change_abs', 'price_52_week_high', 'price_52_week_low'] // (saved_close: layQuotes, A4c)
/** compute.cjs, after applyStatements: `sec` = { sym: { splits: [{ ratio, date }], shares } }. Changes `store` in place;
 *  returns [{ sym, f, prices }] for each saved row put on today's basis. */
export function splitBasis(store, sec) {
  const out = [], pos = (x) => Number.isFinite(x) && x > 0, prod = (xs) => xs.reduce((f, x) => f * x.ratio, 1)
  for (const [k, d] of Object.entries(store)) if (k.startsWith('qsnap/')) for (const v of Object.values(d.rows ?? {})) {
    const L = sec[v?.sym], r = v?.row, t = r?.total_shares_outstanding
    if (!L?.splits?.length || !pos(L.shares) || !pos(t)) continue
    const from = pos(r.fiscal_period_end_fq) ? r.fiscal_period_end_fq * 1000 : v.at, after = L.splits.filter((x) => Date.parse(x.date) > from), f = prod(after)
    const off = (n) => Math.abs(Math.log(n / L.shares))
    if (f === 1 || !(off(t * f) < off(t) && Math.abs((t * f) / L.shares - 1) <= 0.25)) continue
    const fp = prod(after.filter((x) => Date.parse(x.date) > v.at)), row = { ...r, total_shares_outstanding: t * f }
    for (const c of PER_SHARE) if (Number.isFinite(r[c])) row[c] = r[c] / f
    if (fp !== 1) for (const c of PRICES) if (Number.isFinite(r[c])) row[c] = r[c] / fp
    v.row = row
    out.push({ sym: v.sym, f, prices: fp })
  }
  return out
}

// ---- a foreign filer's newer filed share count (POST-HOC 2026-12-06, the C1 outside check; scripts/sec/foreign-statements.js
// sharesNowOf). TradingView gives no date for its share count, and a foreign filer's lags its 6-Ks by a quarter (a 20-F
// filer read its 30 June count, 7% under its 6-K's of 30 September). Its count is never newer than the
// quote's latest fiscal period (fiscal_period_end_fq), so a count the filings print dated on or after that day (or up to 8
// days before it: the same quarter) wins:
// total_shares_outstanding = that count, market value = that count x the price the quote's ratios were computed at
// (engine ratioPrice), so freshQuote then prices it at the close. `counts` = { sym: { v, asOf } } (shadow.js
// applyStatements). Changes `store` in place; returns [{ sym, was, now, asOf }] for each row changed.
export function newerCount(store, counts = {}) {
  const out = []
  for (const [k, d] of Object.entries(store)) if (k.startsWith('qsnap/')) for (const v of Object.values(d.rows ?? {})) {
    const c = counts[v?.sym], r = v?.row, fq = r?.fiscal_period_end_fq > 0 ? r.fiscal_period_end_fq : r?.fiscal_period_end_fy // POST-HOC 2026-12-06: a half-year reporter's quote names no quarter (Rio Tinto); its fiscal year then
    if (!(c?.v > 0) || !r || !(Date.parse(c.asOf) >= (fq > 0 ? fq * 1000 : v.at) - 8 * 864e5)) continue // (8 days: a 52/53-week quarter ends a few days before the calendar date TradingView gives it, as statements.js's fiscal-year day)
    const was = allShares(r), px = ratioPrice(r)
    if (!(px > 0)) continue
    // (A4c, POST-HOC 2026-12-08: a market value put at the row's own close is no longer at the saved close)
    v.row = { ...r, total_shares_outstanding: c.v, market_cap_basic: c.v * px, ...(px === r.close ? { saved_close: undefined } : {}) }
    out.push({ sym: v.sym, was, now: c.v, asOf: c.asOf })
  }
  return out
}

// ---- month bars from the month's last session (POST-HOC 2026-12-01, header)
const ymOf = (sec) => new Date(sec * 1000).toISOString().slice(0, 7)
const prevMonth = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 2, 1)).toISOString().slice(0, 7)
function sessions(ym, market) { // ponytail: Tadawul holidays not listed; a holiday on the last Sunday-Thursday only delays the bar
  const first = `${ym}-01`, last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10)
  if (market === 'us') return tradingDays(first, last)
  const out = []
  for (let t = Date.parse(first); t <= Date.parse(last); t += 864e5) if (new Date(t).getUTCDay() <= 4) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}
export const lastSession = (ym, market) => sessions(ym, market).at(-1)
/** The month's bar time as TradingView gives it: its first session's open, unix seconds. */
export function barOpen(ym, market) {
  const m = MARKETS[market], guess = Date.parse(`${sessions(ym, market)[0]}T${m.open}:00Z`)
  return (2 * guess - Date.parse(local(guess, m.tz).replace(' ', 'T') + 'Z')) / 1000
}

/** compute.cjs's reader, before layQuotes: month bars from month-end sessions (header). Changes `store` in place. */
export function fillMonths(store, now = Date.now()) {
  const added = {}, differ = [], replaced = [], gap = new Set(), basis = new Set(), quote = {}
  for (const [k, q] of Object.entries(store)) if (k.startsWith('qsnap/')) for (const v of Object.values(q.rows ?? {})) if (v?.sym && !(quote[v.sym]?.at > v.at)) quote[v.sym] = v
  const split = (sym, px, close, at) => { // split guard (header)
    const lo = quote[sym]?.row?.price_52_week_low, hi = quote[sym]?.row?.price_52_week_high
    return lo > 0 && hi > 0 && [close, ...px.c.filter((c, i) => px.t[i] > at / 1000 - 335 * 86400)].some((c) => c > 0 && (c < lo * 0.97 || c > hi * 1.03))
  }
  const ends = Object.entries(store).filter(([k, d]) => /^azq\/\d{4}-\d\d-\d\d-(us|sa)$/.test(k) && k.endsWith(`-${d.market}`) && d.at <= now && d.date === lastSession(d.date.slice(0, 7), d.market))
    .map(([, d]) => d).sort((a, b) => a.at - b.at)
  for (const d of ends) {
    const month = d.date.slice(0, 7)
    for (const [sym, row] of Object.entries(d.rows ?? {})) {
      const doc = store[`cache/${sym}`], px = doc?.px
      if (!(row?.close > 0) || !px?.t?.length) continue
      const k = px.t.findIndex((t) => ymOf(t) === month)
      if (k >= 0 && px.c[k] === row.close) continue
      if ((k >= 0 || ymOf(px.t.at(-1)) === prevMonth(month)) && split(sym, px, row.close, d.at)) { basis.add(sym); continue }
      if (k >= 0) {
        const pct = +((row.close / px.c[k] - 1) * 100).toFixed(3)
        if (!(doc.pxAt >= d.at)) { // saved before the month's last close (or when unknown): a forming value (POST-HOC 2026-12-01b)
          doc.px = { ...px, c: px.c.with(k, row.close) }
          replaced.push({ sym, month, old: px.c[k], new: row.close, pct })
        } else if (!(Math.abs(pct) <= 0.5)) differ.push({ sym, month, saved: px.c[k], close: row.close, pct })
      } else if (ymOf(px.t.at(-1)) === prevMonth(month)) {
        doc.px = { ...px, t: [...px.t, barOpen(month, d.market)], c: [...px.c, row.close] }
        ;(added[sym] ??= []).push(month)
      } else if (ymOf(px.t.at(-1)) < month) gap.add(sym)
    }
  }
  return { added, replaced, differ, gap: [...gap].sort(), basis: [...basis].sort() }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b, c] = process.argv.slice(2)
  if (cmd === 'plan' && MARKETS[b]) {
    const refFile = path.join(c, 'ref.json')
    if (!fs.existsSync(refFile)) { console.error(`first save the daily bars of ${MARKETS[b].ref} (mcp-tv-get-ohlcv, 1D, from 10 days back) as ${refFile}`); process.exit(1) }
    for (const f of fs.readdirSync(c)) if (/^(batch|resp)-\d\d\.json$|^plan\.json$/.test(f)) fs.rmSync(path.join(c, f))
    const { date, open } = sessionOf(JSON.parse(fs.readFileSync(refFile, 'utf8')), b)
    if (fs.existsSync(path.join(a, 'azq', `${date}-${b}.json`))) { console.log(`${b}: session ${date} is already saved as azq/${date}-${b}: nothing to call`); process.exit(0) }
    const symbols = [...new Set(body(path.join(a, `lists/${MARKETS[b].list}.json`)).symbols)]
    for (let i = 0; i < symbols.length; i += BATCH) fs.writeFileSync(path.join(c, `batch-${String(i / BATCH + 1).padStart(2, '0')}.json`), JSON.stringify({ symbols: symbols.slice(i, i + BATCH), columns: COLUMNS }))
    fs.writeFileSync(path.join(c, 'plan.json'), JSON.stringify({ market: b, date, open }))
    console.log(`${b}: session ${date}${open ? ' (still open: the previous session\'s closes will be kept)' : ''}; ${symbols.length} symbols = ${Math.ceil(symbols.length / BATCH)} batch calls`)
  } else if (cmd === 'ingest') {
    const { market, date, open } = JSON.parse(fs.readFileSync(path.join(a, 'plan.json'), 'utf8'))
    const rows = {}, lost = {}
    for (const f of fs.readdirSync(a).filter((x) => /^batch-\d\d\.json$/.test(x)).sort()) {
      const respFile = path.join(a, `resp-${f.slice(6, 8)}.json`), asked = JSON.parse(fs.readFileSync(path.join(a, f), 'utf8')).symbols
      let got
      try { got = rowsOf(JSON.parse(fs.readFileSync(respFile, 'utf8')), asked, open) } catch (e) { got = { rows: {}, lost: Object.fromEntries(asked.map((s) => [s, fs.existsSync(respFile) ? e.message : 'no answer saved (call not made or refused)'])) } }
      Object.assign(rows, got.rows); Object.assign(lost, got.lost)
    }
    const n = Object.keys(rows).length, out = path.join(a, 'azq', `${date}-${market}.json`)
    console.log(`${market}: session ${date}${open ? ' (the session was still open: previous closes kept, change and volume unknown)' : ''}; ${n} quotes, ${Object.keys(lost).length} not stored`)
    const by = {}
    for (const [s, w] of Object.entries(lost)) (by[w] ??= []).push(s)
    for (const [w, ss] of Object.entries(by)) console.log(`  ${ss.length} ${w}: ${ss.join(' ')}`)
    if (!n) process.exit(1)
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, JSON.stringify({ at: Date.parse(date + MARKETS[market].close), date, market, rows }))
    console.log(`saved ${out}: set it as the document azq/${date}-${market}`)
  } else if (cmd === 'months') {
    // the month bars fillMonths adds, as `px` updates for the database: <out dir>/<sym>.json = { px: { t, c } }, built on
    // the cache documents in [cache dir] (default <export dir>/cache: give a fresh read of the documents to be written)
    const store = {}, cdir = c ?? path.join(a, 'cache')
    for (const c of ['azq', 'qsnap']) for (const f of fs.readdirSync(path.join(a, c))) if (f.endsWith('.json')) store[`${c}/${f.slice(0, -5)}`] = body(path.join(a, c, f)) // qsnap: the split guard
    for (const f of fs.readdirSync(cdir)) if (f.endsWith('.json')) store[`cache/${f.slice(0, -5)}`] = body(path.join(cdir, f))
    const r = fillMonths(store)
    fs.mkdirSync(b, { recursive: true })
    for (const sym of new Set([...Object.keys(r.added), ...r.replaced.map((x) => x.sym)])) fs.writeFileSync(path.join(b, `${sym}.json`), JSON.stringify({ px: store[`cache/${sym}`].px }))
    fs.writeFileSync(path.join(b, 'report.json'), JSON.stringify(r, null, 1))
    const by = {}
    for (const ms of Object.values(r.added)) by[ms.join(',')] = (by[ms.join(',')] ?? 0) + 1
    console.log(`month bars added: ${Object.keys(r.added).length} stocks ${JSON.stringify(by)}; bars saved while forming replaced by their month's close: ${r.replaced.length}; a bar saved after the close differing over 0.5%: ${r.differ.length}; left for a split since (basis): ${r.basis.length}; series ending before the month before: ${r.gap.length}; files in ${b}`)
  } else { console.error('usage: quotes.js plan <export dir> <us|sa> <work dir> | ingest <work dir> | months <export dir> <out dir> [cache dir]'); process.exit(1) }
}
