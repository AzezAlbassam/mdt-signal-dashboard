// The Indicators tab (plan Part E, step E7): six US-market indicators, each with today's reading, every past signal with
// its result (failures included), and the chart marks of PROTOCOL-MARKET-SIGNALS-ADDENDUM-3.md.
// Rules: PROTOCOL-MARKET-SIGNALS.md (E1 curve, E2 $BKX, E3 $BPINFO, E4 $SPX ROC(1), E5 SPY BandWidth), addendum 1 (the
// variant search: none qualified), addendum 2 (Pring at -30), addendum 3 (POST-HOC: Pring's 12-month view, described not
// tested; the bottoms, lines and dots of every chart; the closed-market $SPX bar of 2001-09-11 removed).
// The records below are implementation A of the protocol (scratchpad signals/code/records.mjs and e3p.mjs, moved here
// unchanged in their arithmetic; on 2026-12-06 this file's output was checked equal to theirs, which the independent
// Python programs records_b.py and e3p_b.py also matched exactly).
// Data:
//  - Public (committed, scripts/site/data/indicators.json): FRED T10Y3M, DGS10, DGS3MO, DTB3, FEDFUNDS, USREC, SP500, and
//    TradingView's daily closes of SP:SPX, AMEX:SPY, AMEX:XLK, NASDAQ:BKX.
//  - StockCharts' ($BPINFO, Pring): NEVER in this repository. They come from the private database through compute.cjs:
//    `azbackfill` (the runs read once by pointing on the owner's Mac: $BPINFO at or under 15, Pring at or under -30, 3
//    days each side), `azbpinfo` and `azpring` (the exact daily readings, scripts/site/pring.js: 'h', 'hv', 'hp'). A day
//    of these two that is in neither is taken to be above its level (addendum 2 section 1; the Mac reads every run).
//    ponytail: after the backfill, a day the Mac missed and never re-read also counts as above the level; part B of
//    progress/PRING-DAILY.md warns the owner of every missing day, so the gap is found, not silently filled.
// Daily (progress/AZIZVALUE-SITE.md step 2f):
//   node scripts/site/indicators.js fred                 FRED's series, checked, into the data file
//   node scripts/site/indicators.js tv <ohlcv.json> ...  TradingView daily bars (format columns), checked, merged
//   node scripts/site/indicators.js show [<export dir>]  today's readings and every rule that fired on the last close
// A check that fails writes nothing and exits 1 with its reason (an odd value is never published).
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tradingDays } from './pring.js'

export const DATA = new URL('./data/indicators.json', import.meta.url)
const r4 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round(x * 1e4) / 1e4)
export const CLOSED = { SPX: ['2001-09-11'] } // addendum 3 section 3: the NYSE was closed; TradingView has a flat bar

/** calendar month shift, clamped to the month's end */
export function shiftMonths(d, n) {
  let y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n
  const day = +d.slice(8, 10)
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`
}
/** a price series with lookups, from [[date, close], ...] in date order */
export function series(rows) {
  const dates = rows.map((r) => r[0]), c = rows.map((r) => r[1])
  const at = new Map(dates.map((d, i) => [d, i]))
  const firstOnOrAfter = (d) => { let lo = 0, hi = dates.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] < d) lo = m + 1; else hi = m } return lo < dates.length ? lo : -1 }
  const lastOnOrBefore = (d) => { const i = firstOnOrAfter(d); if (i === -1) return dates.length - 1; return dates[i] === d ? i : i - 1 }
  return { dates, c, at, firstOnOrAfter, lastOnOrBefore, n: dates.length }
}
const monthsLater = (P, d, n) => P.firstOnOrAfter(shiftMonths(d, n))
function rets(P, d, months, extraDays) {
  const i0 = P.lastOnOrBefore(d), c0 = P.c[i0], o = {}
  for (const n of months) { const j = monthsLater(P, d, n); o['m' + n] = j === -1 ? null : r4((P.c[j] / c0 - 1) * 100) }
  if (extraDays) { const j = i0 + extraDays; o['d' + extraDays] = j < P.c.length ? r4((P.c[j] / c0 - 1) * 100) : null }
  return o
}
function drawdown(P, d, jEnd) { // lowest close after d up to jEnd (or the data's end), % from d's close
  const i0 = P.lastOnOrBefore(d), c0 = P.c[i0], partial = jEnd === -1 || jEnd >= P.c.length, end = partial ? P.c.length - 1 : jEnd
  let best = null, bd = null
  for (let j = i0 + 1; j <= end; j++) if (best === null || P.c[j] < best) { best = P.c[j]; bd = P.dates[j] }
  return { pct: best === null ? null : r4((best / c0 - 1) * 100), date: bd, partial }
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null }
function summarize(events, horizonKey) {
  const counted = events.filter((e) => e.status === 'counted'), decided = counted.filter((e) => e.result === 'success' || e.result === 'fail')
  const succ = decided.filter((e) => e.result === 'success').length, hr = counted.map((e) => e.ret[horizonKey]).filter((x) => x !== null), dds = counted.map((e) => e.dd.pct).filter((x) => x !== null)
  return { events: counted.length, decided: decided.length, pending: counted.length - decided.length, successes: succ, rate: decided.length ? r4((succ / decided.length) * 100) : null, horizon: horizonKey,
    meanRet: hr.length ? r4(hr.reduce((a, b) => a + b, 0) / hr.length) : null, medianRet: r4(median(hr)), worstRet: hr.length ? r4(Math.min(...hr)) : null, worstDD: dds.length ? r4(Math.min(...dds)) : null, overlaps: events.length - counted.length }
}
function applyOverlap(events, windowEnd) { // the protocol's section 0
  let lastEnd = null
  for (const e of events) {
    if (lastEnd !== null && (lastEnd === 'open' || e.date <= lastEnd)) { e.status = 'overlap'; e.result = 'overlap'; continue }
    e.status = 'counted'; lastEnd = windowEnd(e)
  }
}
function nearest(events, today) { // the protocol's section 9
  return events.filter((e) => e.status === 'counted' && e.result !== 'pending' && Number.isFinite(e.value))
    .map((e) => ({ date: e.date, value: e.value, result: e.result, dist: Math.abs(e.value - today) }))
    .sort((a, b) => a.dist - b.dist || (a.date < b.date ? 1 : -1)).slice(0, 3).map(({ dist, ...x }) => x)
}
const active = (ev) => ev.some((e) => e.status === 'counted' && e.result === 'pending')

// ---------- E1: the 10-year minus 3-month curve (protocol section 3)
function e1(S, SPX) {
  const USREC = S.USREC, recStarts = []
  for (let i = 1; i < USREC.length; i++) if (USREC[i][1] === 1 && USREC[i - 1][1] === 0) recStarts.push(USREC[i][0].slice(0, 7))
  const recMonth = new Map(USREC.map((r) => [r[0].slice(0, 7), r[1]])), lastRecMonth = USREC.at(-1)[0].slice(0, 7)
  const diff = (b) => { const a = new Map(S.DGS10); return b.filter((r) => a.has(r[0])).map((r) => [r[0], Math.round((a.get(r[0]) - r[1]) * 1e6) / 1e6]) }
  const signals = (curve) => {
    const sig = []; let runStart = null, runLen = 0
    for (const [d, v] of curve) {
      if (v < 0) { if (runStart === null) { runStart = d; runLen = 0 } runLen++ } else if (v > 0) { if (runStart !== null && runLen > 63) sig.push({ date: d, value: v, runStart, runLen }); runStart = null; runLen = 0 }
    }
    return sig
  }
  const events = (curve, from, to) => {
    const ev = signals(curve).filter((s) => s.date >= from && s.date <= to).map((s) => {
      const sm = s.date.slice(0, 7), endM = shiftMonths(sm + '-01', 24).slice(0, 7), start = recStarts.find((m) => m >= sm && m <= endM)
      let result, lead = null
      if (recMonth.get(sm) === 1 && start !== sm) result = 'fail'
      else if (start) { result = 'success'; lead = (+start.slice(0, 4) - +sm.slice(0, 4)) * 12 + (+start.slice(5) - +sm.slice(5)) } else result = endM > lastRecMonth ? 'pending' : 'fail'
      return { date: s.date, value: r4(s.value), runStart: s.runStart, runLen: s.runLen, price: r4(SPX.c[SPX.lastOnOrBefore(s.date)]), ret: rets(SPX, s.date, [1, 3, 6, 12, 24]), dd: drawdown(SPX, s.date, monthsLater(SPX, s.date, 24)),
        result, recessionStart: start || null, leadMonths: lead, alreadyInRecession: recMonth.get(sm) === 1 && start !== sm }
    })
    applyOverlap(ev, (e) => { const j = monthsLater(SPX, e.date, 24); return j === -1 ? 'open' : SPX.dates[j] })
    return ev
  }
  const base = (curve, from, to) => {
    let n = 0, s = 0
    for (const [d] of curve) {
      if (d < from || d > to) continue
      const sm = d.slice(0, 7), endM = shiftMonths(sm + '-01', 24).slice(0, 7), start = recStarts.find((m) => m >= sm && m <= endM)
      if (!start && endM > lastRecMonth) continue
      n++; if (start && !(recMonth.get(sm) === 1 && start !== sm)) s++
    }
    return { days: n, rate: r4((s / n) * 100) }
  }
  const main = S.T10Y3M, from = main[0][0], to = main.at(-1)[0], ev = events(main, from, to), pre = diff(S.DTB3), preEv = events(pre, pre[0][0], '1982-01-03'), last = main.at(-1)
  return { series: 'FRED T10Y3M', period: { from, to }, events: ev, summary: summarize(ev, 'm24'), base: base(main, from, to),
    before: { series: 'FRED DGS10-DTB3', period: { from: pre[0][0], to: '1981-12-31' }, events: preEv, summary: summarize(preEv, 'm24') },
    crossCheck: { 'DGS10-DGS3MO': signals(diff(S.DGS3MO)).filter((s) => s.date >= from).map((s) => s.date), 'DGS10-DTB3': signals(pre).filter((s) => s.date >= from).map((s) => s.date) },
    today: { date: last[0], value: last[1], signalToday: ev.at(-1)?.date === last[0], active: active(ev) }, nearest: nearest(ev, last[1]) }
}

// ---------- E2: $BKX 120-135 (protocol section 4)
function e2(SPX, BKX) {
  const evs = (lo) => {
    const ev = []
    for (let i = 20; i < BKX.c.length; i++) {
      if (BKX.c[i] < lo) continue
      let ok = true; for (let k = i - 20; k < i; k++) if (BKX.c[k] >= lo) { ok = false; break }
      if (!ok) continue
      const d = BKX.dates[i], s0 = SPX.c[SPX.lastOnOrBefore(d)], dd = drawdown(SPX, d, monthsLater(SPX, d, 12))
      const hit = dd.pct !== null && SPX.c[SPX.lastOnOrBefore(dd.date)] <= 0.9 * s0
      ev.push({ date: d, value: r4(BKX.c[i]), price: r4(s0), ret: rets(SPX, d, [1, 3, 6, 12]), dd, bkxRet: rets(BKX, d, [12]), bkxDD: drawdown(BKX, d, monthsLater(BKX, d, 12)), result: hit ? 'success' : dd.partial ? 'pending' : 'fail' })
    }
    applyOverlap(ev, (e) => { const j = monthsLater(SPX, e.date, 12); return j === -1 ? 'open' : SPX.dates[j] })
    return ev
  }
  let n = 0, s = 0
  for (let i = SPX.firstOnOrAfter(BKX.dates[0]); i < SPX.c.length; i++) {
    const j = monthsLater(SPX, SPX.dates[i], 12), end = j === -1 ? SPX.c.length - 1 : j
    let mn = Infinity; for (let k = i + 1; k <= end; k++) mn = Math.min(mn, SPX.c[k])
    const hit = mn <= 0.9 * SPX.c[i]
    if (!hit && j === -1) continue
    n++; if (hit) s++
  }
  const peakIn = (a, b) => { let best = -1; for (let i = 0; i < BKX.c.length; i++) if (BKX.dates[i] >= a && BKX.dates[i] <= b && (best === -1 || BKX.c[i] > BKX.c[best])) best = i; return { date: BKX.dates[best], close: r4(BKX.c[best]), reached120: BKX.c[best] >= 120 } }
  const peaks = { 2007: peakIn('2007-01-01', '2007-12-31'), 2018: peakIn('2018-01-01', '2018-12-31'), 2020: peakIn('2020-01-01', '2020-03-31'), 2022: peakIn('2022-01-01', '2022-12-31'), 2025: peakIn('2024-04-05', '2025-04-04') }
  const pv = Object.values(peaks).map((p) => p.close), altLo = Math.min(...pv), altHi = Math.max(...pv), ev = evs(120), alt = evs(altLo), L = BKX.c.length - 1
  return { series: 'TradingView NASDAQ:BKX', period: { from: BKX.dates[0], to: BKX.dates[L] }, zone: [120, 135], events: ev, summary: summarize(ev, 'm12'), base: { days: n, rate: r4((s / n) * 100) }, peaks,
    alt: { zone: [altLo, altHi], events: alt, summary: summarize(alt, 'm12') },
    today: { date: BKX.dates[L], value: r4(BKX.c[L]), inZone: BKX.c[L] >= 120 && BKX.c[L] <= 135, above: BKX.c[L] > 135, signalToday: ev.at(-1)?.date === BKX.dates[L], active: active(ev) }, nearest: nearest(ev, BKX.c[L]) }
}

// ---------- E4: $SPX ROC(1) (protocol section 6)
function e4(SPX) {
  const roc = SPX.c.map((c, i) => (i === 0 ? null : (c / SPX.c[i - 1] - 1) * 100))
  const evs = (from, to) => {
    const ev = []
    for (let i = 61; i < roc.length; i++) {
      const d = SPX.dates[i]
      if (d < from || d > to || !(roc[i] <= -4)) continue
      let clean = true; for (let k = i - 60; k < i; k++) if (roc[k] <= -4) { clean = false; break }
      if (!clean) continue
      const j = monthsLater(SPX, d, 12)
      ev.push({ date: d, value: r4(roc[i]), price: r4(SPX.c[i]), ret: rets(SPX, d, [1, 3, 6, 12]), dd: drawdown(SPX, d, j), result: j === -1 ? 'pending' : SPX.c[j] > SPX.c[i] ? 'success' : 'fail' })
    }
    applyOverlap(ev, (e) => { const j = monthsLater(SPX, e.date, 12); return j === -1 ? 'open' : SPX.dates[j] })
    return ev
  }
  const base = (from, to) => { let n = 0, s = 0; for (let i = SPX.firstOnOrAfter(from); i < SPX.c.length && SPX.dates[i] <= to; i++) { const j = monthsLater(SPX, SPX.dates[i], 12); if (j === -1) continue; n++; if (SPX.c[j] > SPX.c[i]) s++ } return { days: n, rate: r4((s / n) * 100) } }
  const on = SPX.c.map(() => false)
  for (let i = 63; i < roc.length; i++) {
    let m = 0; for (let k = i - 62; k <= i; k++) m += roc[k]; m /= 63
    let v = 0; for (let k = i - 62; k <= i; k++) v += (roc[k] - m) ** 2
    on[i] = Math.sqrt(v / 63) >= 1.5
  }
  const spans = []
  for (let i = 0; i < on.length; i++) if (on[i]) { if (spans.length && spans.at(-1).e === i - 1) spans.at(-1).e = i; else spans.push({ s: i, e: i }) }
  const merged = []
  for (const sp of spans) { const L = merged.at(-1); if (L && sp.s - L.e - 1 < 21) L.e = sp.e; else merged.push({ ...sp }) }
  const n = SPX.c.length - 1, ev = evs('1976-01-02', SPX.dates[n]), pre = evs(SPX.dates[0], '1975-12-31')
  return { series: 'TradingView SP:SPX', period: { from: '1976-01-02', to: SPX.dates[n] }, events: ev, summary: summarize(ev, 'm12'), base: base('1976-01-02', SPX.dates[n]),
    before: { period: { from: SPX.dates[0], to: '1975-12-31' }, events: pre, summary: summarize(pre, 'm12'), base: base(SPX.dates[0], '1975-12-31') },
    shading: merged.filter((sp) => sp.e - sp.s + 1 >= 5).map((sp) => ({ from: SPX.dates[sp.s], to: SPX.dates[sp.e], days: sp.e - sp.s + 1 })), roc,
    today: { date: SPX.dates[n], value: r4(roc[n]), signalToday: ev.at(-1)?.date === SPX.dates[n], active: active(ev) }, nearest: nearest(ev, roc[n]) }
}

// ---------- E5: SPY BandWidth (20, 2) (protocol section 7)
function e5(SPY) {
  const W = SPY.c.map((_, i) => {
    if (i < 19) return null
    let m = 0; for (let k = i - 19; k <= i; k++) m += SPY.c[k]; m /= 20
    let v = 0; for (let k = i - 19; k <= i; k++) v += (SPY.c[k] - m) ** 2
    return (4 * Math.sqrt(v / 20) / m) * 100
  })
  const cond = W.map((w, i) => {
    if (w === null) return null
    if (w <= 2.4) return true
    if (i - 249 < 19) return false
    let mn = Infinity; for (let k = i - 249; k <= i; k++) mn = Math.min(mn, W[k])
    return w <= mn
  })
  const ev = []
  for (let i = 20; i < W.length; i++) {
    if (!cond[i] || cond[i - 1] !== false) continue
    const d = SPY.dates[i], c0 = SPY.c[i]
    let res = null, dir = null
    for (let k = i + 1; k <= Math.min(i + 40, SPY.c.length - 1); k++) {
      if (SPY.c[k] >= 1.05 * c0) { res = 'success'; dir = 'up'; break }
      if (SPY.c[k] <= 0.95 * c0) { res = 'success'; dir = 'down'; break }
    }
    if (!res) res = i + 40 <= SPY.c.length - 1 ? 'fail' : 'pending'
    ev.push({ date: d, idx: i, value: r4(W[i]), price: r4(c0), ret: rets(SPY, d, [1, 3, 6, 12], 40), dd: drawdown(SPY, d, i + 40), result: res, firstMove: dir, why: W[i] <= 2.4 ? 'le2.4' : 'low250' })
  }
  let lastEnd = null
  for (const e of ev) { if (lastEnd !== null && e.idx <= lastEnd) { e.status = 'overlap'; e.result = 'overlap' } else { e.status = 'counted'; lastEnd = e.idx + 40 } }
  ev.forEach((e) => delete e.idx)
  let n = 0, s = 0
  for (let i = 0; i + 40 < SPY.c.length; i++) { n++; for (let k = i + 1; k <= i + 40; k++) if (SPY.c[k] >= 1.05 * SPY.c[i] || SPY.c[k] <= 0.95 * SPY.c[i]) { s++; break } }
  const L = SPY.c.length - 1
  return { series: 'TradingView AMEX:SPY', period: { from: SPY.dates[0], to: SPY.dates[L] }, events: ev, summary: summarize(ev, 'd40'), base: { days: n, rate: r4((s / n) * 100) }, W,
    today: { date: SPY.dates[L], value: r4(W[L]), condition: cond[L], signalToday: ev.at(-1)?.date === SPY.dates[L], active: active(ev) }, nearest: nearest(ev, W[L]) }
}

// ---------- E3 and Pring: StockCharts' runs (protocol section 5, addenda 1, 2 and 3)
function measure(P, i) { // one signal's figures on P at index i (e3p.mjs)
  const c0 = P.c[i], ret = (j) => (j === -1 || j >= P.n ? null : r4((P.c[j] / c0 - 1) * 100)), j3 = monthsLater(P, P.dates[i], 3), j12 = monthsLater(P, P.dates[i], 12)
  let lo = null, loD = null; const e3 = j3 === -1 ? P.n - 1 : j3
  for (let k = i + 1; k <= e3; k++) if (lo === null || P.c[k] < lo) { lo = P.c[k]; loD = P.dates[k] }
  const eR = j12 === -1 ? P.n - 1 : j12; let rb = -1, m = c0, mD = null
  for (let k = i + 1; k <= eR; k++) { if (P.c[k] >= c0) { rb = k; break } if (P.c[k] < m) { m = P.c[k]; mD = P.dates[k] } }
  return { price: r4(c0), ret: { w1: ret(i + 5), m1: ret(monthsLater(P, P.dates[i], 1)), m3: ret(j3), m6: ret(monthsLater(P, P.dates[i], 6)), m12: ret(j12) },
    dd: { pct: lo === null ? null : r4((lo / c0 - 1) * 100), date: loD, partial: j3 === -1 },
    ddRebound: { pct: r4((m / c0 - 1) * 100), low: mD, rebound: rb === -1 ? null : P.dates[rb], days: rb === -1 ? null : rb - i, note: rb !== -1 ? null : j12 === -1 ? 'so far' : 'no rebound in 12 months' },
    result: j3 === -1 ? 'pending' : P.c[j3] > c0 ? 'success' : 'fail', end: j3 === -1 ? 'open' : P.dates[j3] }
}
function period(P, sigs, from, to, embargo) {
  const ev = []; let lastEnd = null
  for (const s of sigs) {
    if (s.date < from || s.date > to) continue
    const i = P.at.get(s.date)
    // ponytail: a StockCharts reading newer than the saved price waits as pending, without figures, until the price is saved
    const m = i === undefined ? { price: null, ret: {}, dd: { pct: null, date: null, partial: true }, ddRebound: { pct: null }, result: 'pending', end: 'open' } : measure(P, i)
    const e = { date: s.date, value: s.value, ...m, status: 'counted' }
    if (lastEnd !== null && (lastEnd === 'open' || s.date <= lastEnd)) { e.status = 'overlap'; e.result = 'overlap' } else { lastEnd = m.end; if (embargo && (m.end === 'open' || m.end > to)) e.status = 'embargoed' }
    delete e.end; ev.push(e)
  }
  const c = ev.filter((e) => e.status === 'counted'), dec = c.filter((e) => e.result !== 'pending'), s = dec.filter((e) => e.result === 'success').length
  const h = c.map((e) => e.ret.m3).filter((x) => x != null), min = (a) => (a.length ? r4(Math.min(...a)) : null)
  return { events: ev, summary: { counted: c.length, events: c.length, decided: dec.length, successes: s, rate: dec.length ? r4((100 * s) / dec.length) : null, pending: c.length - dec.length,
    embargoed: ev.filter((e) => e.status === 'embargoed').length, overlaps: ev.filter((e) => e.status === 'overlap').length, meanRet: h.length ? r4(h.reduce((a, b) => a + b, 0) / h.length) : null,
    medianRet: r4(median(h)), worstRet: min(h), worstDD: min(c.map((e) => e.dd.pct).filter((x) => x != null)), worstDDRebound: min(c.map((e) => e.ddRebound.pct).filter((x) => x != null)) } }
}
function base3(P, from, to, embargo) {
  let n = 0, s = 0
  for (let i = P.firstOnOrAfter(from); i !== -1 && i < P.n && P.dates[i] <= to; i++) { const j = monthsLater(P, P.dates[i], 3); if (j === -1 || (embargo && P.dates[j] > to)) continue; n++; if (P.c[j] > P.c[i]) s++ }
  return { days: n, successes: s, rate: r4((100 * s) / n) }
}
function binomTail(n, k, p) { let t = 0; for (let x = k; x <= n; x++) { let c = 1; for (let j = 1; j <= x; j++) c = (c * (n - x + j)) / j; t += c * p ** x * (1 - p) ** (n - x) } return t }
function label(o, b) {
  const p = o.decided ? binomTail(o.decided, o.successes, b.rate / 100) : null, better = o.decided >= 5 && o.rate > b.rate, strong = better && o.rate >= b.rate + 10 && p <= 0.05
  return { p: r4(p), label: strong ? 'strong' : better ? 'better' : 'none qualified' }
}
const EXACT = ['h', 'hv', 'hp']
/** StockCharts' known closes of one symbol: the backfill runs (a day saved twice must agree) and the exact daily readings.
 *  Returns { known: Map, warn: [...] }; a daily reading that disagrees with the backfill keeps the backfill and is warned. */
export function knownCloses(backfill, prefix, daily) {
  const m = new Map(), warn = []
  for (const [k, doc] of Object.entries(backfill ?? {})) if (k.startsWith(prefix)) for (const ep of doc.episodes ?? []) for (const r of ep.rows ?? []) {
    if (m.has(r.date) && m.get(r.date) !== r.close) throw new Error(`azbackfill ${prefix}: ${r.date} saved twice with different closes`)
    m.set(r.date, r.close)
  }
  for (const [d, r] of Object.entries(daily ?? {})) {
    if (!EXACT.includes(r?.s) || !Number.isFinite(r.v)) continue
    if (m.has(d)) { if (Math.abs(m.get(d) - r.v) > 0.05) warn.push(`${prefix}${d}: daily reading ${r.v} differs from the backfill's ${m.get(d)}; the backfill is kept`) } else m.set(d, r.v)
  }
  return { known: new Map([...m].sort(([a], [b]) => (a < b ? -1 : 1))), warn }
}
function e3(SPX, XLK, known) {
  const lastX = XLK.dates.at(-1), first = XLK.dates[0], days = [...known.keys()]
  // the trading day before: $SPX's calendar (it knows the NYSE's special closures), else the NYSE rules for a day newer than it
  const prevDay = (d) => { const i = SPX.at.get(d); return i !== undefined ? SPX.dates[i - 1] : tradingDays(new Date(Date.parse(d) - 14 * 864e5).toISOString().slice(0, 10), d).at(-2) }
  const prevClose = (d) => { const v = known.get(prevDay(d)); return v === undefined ? Infinity : v } // an unknown day is above 15
  const sig = (kind, T) => days.filter((d) => { const v = known.get(d), p = prevClose(d); return kind === 'down' ? v <= T && p > T : v > T && p <= T }).map((d) => ({ date: d, value: known.get(d) }))
  const to = days.at(-1) > lastX ? days.at(-1) : lastX, full = { from: first, to }, IS = { from: first, to: '2012-12-31' }, OOS = { from: '2013-01-01', to }
  const B = { full: base3(XLK, full.from, full.to, false), IS: base3(XLK, IS.from, IS.to, true), OOS: base3(XLK, OOS.from, OOS.to, false) }
  const grid = []
  for (const kind of ['down', 'up']) for (const T of [5, 7, 8, 10, 15]) { const s = sig(kind, T); grid.push({ name: `${kind}-${T}`, IS: period(XLK, s, IS.from, IS.to, true).summary, OOS: period(XLK, s, OOS.from, OOS.to, false).summary }) }
  let best = null
  for (const v of grid) { const s = v.IS; if (s.decided < 5) continue; if (!best || s.rate > best.IS.rate || (s.rate === best.IS.rate && s.decided > best.IS.decided)) best = v }
  const rule = period(XLK, sig('down', 7), full.from, full.to, false), alt = period(XLK, sig('down', 8), full.from, full.to, false), last = days.at(-1)
  return { periods: { full, IS, OOS }, base: B, rule, alt, grid, chosen: best?.name ?? null, ...(best ? { ...label(best.OOS, B.OOS), chosenIS: best.IS, chosenOOS: best.OOS } : { p: null, label: 'none qualified' }),
    since2000: sig('down', 7).filter((x) => x.date >= '2000-01-01').map((x) => x.date),
    today: { date: last, value: known.get(last), signalToday: rule.events.at(-1)?.date === last, active: active(rule.events) }, nearest: nearest(rule.events, known.get(last)) }
}
// Addenda 4 (section 4) and 5: three composites frozen on 2026-12-06 and tracked from 2026-12-07, never re-tuned. A Pring
// signal day d (addendum 2) fires a composite on d when its filter held on d or any of the 10 trading days before, else on
// the first of the 10 trading days after d on which it holds, else not at all. Their past record is description only.
export const LIVE_FROM = '2026-12-07'
const fredOn = (rows = []) => (d) => { // the FRED close of day d, or the latest earlier one at most 5 calendar days old
  let lo = 0, hi = rows.length - 1, k = -1
  while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m][0] <= d) { k = m; lo = m + 1 } else hi = m - 1 }
  return k >= 0 && (Date.parse(d) - Date.parse(rows[k][0])) / 864e5 <= 5 ? rows[k][1] : null
}
/** cal: the trading days (SPX's, extended past its last day); sig: Pring's signal days [{date}]. */
export function liveComposites(S, SPX, cal, sig, from = LIVE_FROM) {
  const curve = fredOn(S.T10Y3M), vix = fredOn(S.VIXCLS), at = new Map(cal.map((d, i) => [d, i]))
  const dd10 = (d) => { const i = SPX.at.get(d); if (i === undefined || i < 251) return false; let h = -Infinity; for (let k = i - 251; k <= i; k++) h = Math.max(h, SPX.c[k]); return SPX.c[i] <= 0.9 * h }
  const F = { 'A-CURVE': (d) => curve(d) > 0, 'A-DD10': dd10, 'A-VIX30': (d) => vix(d) >= 30 }
  return { from, rules: Object.entries(F).map(([name, f]) => {
    const signals = [], waiting = []
    for (const s of sig) {
      const i = at.get(s.date); if (s.date < from || i === undefined) continue
      let day = null
      for (let k = Math.max(0, i - 10); k <= i && !day; k++) if (f(cal[k])) day = s.date
      for (let k = i + 1; k <= i + 10 && k < cal.length && !day; k++) if (f(cal[k])) day = cal[k]
      if (day) signals.push({ date: day, pring: s.date, spx: SPX.at.has(day) ? r4(SPX.c[SPX.at.get(day)]) : null })
      else if (i + 10 >= cal.length) waiting.push(s.date) // its 10 days after are not all known yet
    }
    return { name, signals, waiting }
  }) }
}
function pringRec(SPX, known, S = {}) {
  const first = '2008-06-09', i0 = SPX.firstOnOrAfter(first), last = SPX.dates.at(-1), lastK = [...known.keys()].at(-1)
  const val = (d) => (known.has(d) ? known.get(d) : 0) // ponytail: a day outside the saved runs is above -30 (0 stands for that)
  const cal = [...SPX.dates.slice(i0), ...(lastK > last ? tradingDays(last, lastK).slice(1) : [])], sig = []
  for (let i = 20; i < cal.length; i++) {
    if (!(val(cal[i]) <= -30)) continue
    let ok = true; for (let k = i - 20; k < i; k++) if (val(cal[k]) <= -30) { ok = false; break }
    if (ok) sig.push({ date: cal[i], value: val(cal[i]) })
  }
  const to = cal.at(-1), IS = { from: first, to: '2016-12-31' }, OOS = { from: '2017-01-01', to }, full = { from: first, to }
  const B = { full: base3(SPX, full.from, full.to, false), IS: base3(SPX, IS.from, IS.to, true), OOS: base3(SPX, OOS.from, OOS.to, false) }
  const R = { IS: period(SPX, sig, IS.from, IS.to, true), OOS: period(SPX, sig, OOS.from, OOS.to, false), full: period(SPX, sig, full.from, full.to, false) }
  // addendum 3 section 1: what $SPX did 12 months after every signal day (descriptive), with its base rate
  const r12 = sig.map((s) => { const i = SPX.at.get(s.date), j = i === undefined ? -1 : monthsLater(SPX, s.date, 12); return { date: s.date, value: s.value, price: i === undefined ? null : r4(SPX.c[i]), r12: j === -1 ? null : r4((SPX.c[j] / SPX.c[i] - 1) * 100), at12: j === -1 ? null : SPX.dates[j] } })
  const got = r12.filter((x) => x.r12 !== null).map((x) => x.r12)
  let lastEnd = null; const counted12 = []
  for (const x of r12) { if (lastEnd && (lastEnd === 'open' || x.date <= lastEnd)) continue; counted12.push(x); lastEnd = x.at12 ?? 'open' }
  const c12 = counted12.filter((x) => x.r12 !== null)
  const all = []; let worst = null
  for (let i = i0; i < SPX.n; i++) { const j = monthsLater(SPX, SPX.dates[i], 12); if (j === -1) break; const r = (SPX.c[j] / SPX.c[i] - 1) * 100; all.push(r); if (!worst || r < worst[1]) worst = [SPX.dates[i], r] }
  const m12 = { signals: r12, n: got.length, pending: r12.length - got.length, higher: got.filter((x) => x > 0).length, mean: got.length ? r4(got.reduce((a, b) => a + b, 0) / got.length) : null, median: r4(median(got)), worst: got.length ? r4(Math.min(...got)) : null,
    counted12: { n: c12.length, higher: c12.filter((x) => x.r12 > 0).length }, base: { days: all.length, rate: r4((100 * all.filter((x) => x > 0).length) / all.length), mean: r4(all.reduce((a, b) => a + b, 0) / all.length), median: r4(median(all)), worst: r4(worst?.[1]), worstDate: worst?.[0] ?? null } }
  return { periods: { full, IS, OOS }, base: B, ...R, ...label(R.OOS.summary, B.OOS), m12, signals: sig.map((s) => s.date), live: liveComposites(S, SPX, cal, sig),
    today: { date: lastK, value: known.get(lastK), signalToday: sig.at(-1)?.date === lastK, active: active(R.full.events) }, nearest: nearest(R.full.events, known.get(lastK)) }
}

/** Addendum 3 (a): the lowest close between one record close and the next, when 20% or more under that record. */
export function bottoms(dates, c) {
  const out = []; let hi = c[0], hiD = dates[0], lo = Infinity, loD = null
  for (let i = 1; i < c.length; i++) {
    if (c[i] > hi) { if (lo <= 0.8 * hi) out.push({ date: loD, close: r4(lo), high: r4(hi), highDate: hiD, pct: r4((lo / hi - 1) * 100) }); hi = c[i]; hiD = dates[i]; lo = Infinity; loD = null } else if (c[i] < lo) { lo = c[i]; loD = dates[i] }
  }
  return { bottoms: out, lowSoFar: lo <= 0.8 * hi ? { date: loD, close: r4(lo), high: r4(hi), highDate: hiD, pct: r4((lo / hi - 1) * 100) } : null }
}

/** Every record, from the saved series (the data file's `s`) and StockCharts' private rows ({ backfill, bpinfo, pring }). */
export function records(S, sc = {}) {
  const SPX = series(S.SPX.filter(([d]) => !CLOSED.SPX.includes(d))), SPY = series(S.SPY), XLK = series(S.XLK), BKX = series(S.BKX)
  const out = { E1: e1(S, SPX), E2: e2(SPX, BKX), E4: e4(SPX), E5: e5(SPY), warn: [] }
  const bp = sc.backfill ? knownCloses(sc.backfill, 'bpinfo-', sc.bpinfo) : null, pf = sc.backfill ? knownCloses(sc.backfill, 'prbfish-', sc.pring) : null
  if (bp?.known.size) { out.E3 = e3(SPX, XLK, bp.known); out.E3.known = [...bp.known]; out.warn.push(...bp.warn) }
  if (pf?.known.size) { out.PRING = pringRec(SPX, pf.known, S); out.PRING.known = [...pf.known]; out.warn.push(...pf.warn) }
  out.marks = bottoms(SPX.dates, SPX.c)
  out.SPX = SPX
  return out
}

const weekly = (rows, from, nd = 2) => { const w = new Map(); for (const [d, v] of rows) { if (d < from || v == null) continue; const t = Date.parse(d), k = Math.floor((t / 864e5 + 3) / 7); w.set(k, [d, +v.toFixed(nd)]) } return [...w.values()] }
/** What the Indicators tab draws (the snapshot's `signals`; Firestore document site/signals). */
export function indicatorsPanel(S, sc = {}) {
  const R = records(S, sc), SPX = R.SPX, spx = SPX.dates.map((d, i) => [d, SPX.c[i]]), rocW = new Map()
  for (let i = 1; i < SPX.n; i++) { const d = SPX.dates[i]; if (d < '1976-01-01') continue; const k = Math.floor((Date.parse(d) / 864e5 + 3) / 7), v = R.E4.roc[i], a = rocW.get(k); if (!a) rocW.set(k, [d, v, v]); else { a[0] = d; a[1] = Math.min(a[1], v); a[2] = Math.max(a[2], v) } }
  const rec = []; let st = null
  for (const [d, v] of S.USREC) { if (v === 1 && st === null) st = d; if (v === 0 && st !== null) { rec.push([st, d]); st = null } }
  const { roc, ...E4 } = R.E4, { W, ...E5 } = R.E5
  const keep = (x, ...ks) => Object.fromEntries(ks.filter((k) => k in x).map((k) => [k, x[k]]))
  const out = {
    v: 1, asof: SPX.dates.at(-1), fred: S.fetched?.fred ?? null, tv: S.fetched?.tv ?? null, rec: rec.filter((r) => r[1] >= '1960'),
    marks: { bottoms: R.marks.bottoms.filter((b) => b.date >= '1976'), lowSoFar: R.marks.lowSoFar },
    spx: weekly(spx, '1976-01-01'),
    E1: { curve: weekly(S.T10Y3M, '1982-01-01'), ...keep(R.E1, 'events', 'summary', 'base', 'today', 'nearest', 'before', 'crossCheck') },
    E2: { bkx: weekly(S.BKX, '1995-01-01'), ff: S.FEDFUNDS.filter(([d]) => d >= '1995').map(([d, v]) => [d, +v.toFixed(2)]), ...keep(R.E2, 'events', 'summary', 'base', 'today', 'nearest', 'peaks', 'alt') },
    E4: { roc: [...rocW.values()].map(([d, a, b]) => [d, +a.toFixed(2), +b.toFixed(2)]), shading: E4.shading.filter((s) => s.to >= '1976'), ...keep(E4, 'events', 'summary', 'base', 'today', 'nearest', 'before') },
    E5: { bbw: SPY_BBW(S.SPY, W), ...keep(E5, 'events', 'summary', 'base', 'today', 'nearest') },
    warn: R.warn,
  }
  if (R.E3) out.E3 = { xlk: weekly(S.XLK, '1998-01-01'), known: R.E3.known, rule: { events: R.E3.rule.events, summary: R.E3.rule.summary }, alt: { events: R.E3.alt.events, summary: R.E3.alt.summary },
    ...keep(R.E3, 'base', 'chosen', 'label', 'p', 'chosenIS', 'chosenOOS', 'since2000', 'today', 'nearest', 'periods'), daily: Object.values(sc.bpinfo ?? {}).some((r) => EXACT.includes(r?.s)) }
  else out.E3 = { none: 'The $BPINFO runs read from StockCharts (azbackfill) are not in this build' }
  if (R.PRING) out.PRING = { known: R.PRING.known, full: { events: R.PRING.full.events, summary: R.PRING.full.summary }, IS: R.PRING.IS.summary, OOS: R.PRING.OOS.summary,
    ...keep(R.PRING, 'base', 'label', 'p', 'm12', 'today', 'nearest', 'periods', 'live') }
  else out.PRING = { none: 'The Pring runs read from StockCharts (azbackfill) are not in this build' }
  return out
}
const SPY_BBW = (spy, W) => spy.map(([d], i) => [d, W[i] == null ? null : +W[i].toFixed(3)]).filter(([, v]) => v != null)

// ---------- the daily ingest: checks before anything is written
const TV = { 'SP:SPX': 'SPX', 'AMEX:SPY': 'SPY', 'AMEX:XLK': 'XLK', 'NASDAQ:BKX': 'BKX' }
/** Merges one mcp-tv-get-ohlcv answer (format columns, interval 1D) into rows [[date, close]]. A bar counts once its
 *  day is finished (22:00 UTC). Throws, writing nothing, when: the answer is not a daily bar file of a known symbol; a
 *  saved day's close moved by more than 0.5% (a split or a revision: re-fetch the whole history by hand); a new day is
 *  not an NYSE trading day, leaves an NYSE trading day out after the last saved one, or moved more than 25% in a day;
 *  or an $SPX day differs from FRED's SP500 of that day by more than 0.05%. */
export function mergeTv(rows, res, { now = Date.now(), sp500 = null } = {}) {
  const a = res?.answer ?? res, key = TV[a?.symbol]
  if (!key || a?.interval !== '1D' || !a?.bars?.t?.length) throw new Error(`expected a daily bar file of ${Object.keys(TV).join(', ')}, got ${a?.symbol} ${a?.interval}`)
  const saved = new Map(rows), last = rows.at(-1)?.[0] ?? null, fresh = []
  a.bars.t.forEach((t, i) => {
    const d = new Date(t * 1000).toISOString().slice(0, 10), c = a.bars.c[i]
    if (Date.parse(`${d}T22:00:00Z`) > now || (CLOSED[key] ?? []).includes(d)) return
    if (!(Number.isFinite(c) && c > 0)) throw new Error(`${key} ${d}: close ${c} is not a price`)
    if (saved.has(d)) { if (Math.abs(c / saved.get(d) - 1) > 0.005) throw new Error(`${key} ${d}: TradingView now says ${c}, saved ${saved.get(d)} (over 0.5%: a split or a revision; nothing written)`) } else fresh.push([d, c])
  })
  const newer = fresh.filter(([d]) => !last || d > last).sort(([x], [y]) => (x < y ? -1 : 1))
  if (last && newer.length) {
    const want = tradingDays(last, newer.at(-1)[0]).slice(1), got = new Set(newer.map(([d]) => d))
    const miss = want.filter((d) => !got.has(d)), extra = newer.filter(([d]) => !want.includes(d)).map(([d]) => d)
    if (extra.length) throw new Error(`${key}: ${extra.join(', ')} not an NYSE trading day`)
    if (miss.length) throw new Error(`${key}: the answer leaves out ${miss.join(', ')} (ask from an earlier date_from)`)
    let p = saved.get(last)
    for (const [d, c] of newer) { if (Math.abs(c / p - 1) > 0.25) throw new Error(`${key} ${d}: ${c} is ${((c / p - 1) * 100).toFixed(1)}% from the day before`); p = c }
  }
  if (key === 'SPX' && sp500) { const f = new Map(sp500); for (const [d, c] of newer) if (f.has(d) && Math.abs(c / f.get(d) - 1) > 0.0005) throw new Error(`SPX ${d}: TradingView ${c} against FRED SP500 ${f.get(d)}`) }
  return { key, rows: [...rows, ...fresh].sort(([x], [y]) => (x < y ? -1 : 1)), added: fresh.map(([d]) => d) }
}
export const FRED_IDS = { T10Y3M: [1982, -6, 6], DGS10: [1962, -1, 25], DGS3MO: [1981, -1, 25], DTB3: [1954, -1, 25], FEDFUNDS: [1954, -1, 25], USREC: [1950, 0, 1], SP500: [2016, 100, 1e5], VIXCLS: [1990, 5, 150] }
/** A FRED series fetched fresh against the saved one: every value in range, not shorter than the saved one, and no
 *  saved day older than 10 days moved by more than 0.05 (a revision of history is reported, not taken). */
export function checkFred(id, fresh, old) {
  const [, lo, hi] = FRED_IDS[id], bad = fresh.filter(([, v]) => v < lo || v > hi)
  if (bad.length) throw new Error(`FRED ${id}: ${bad.length} values out of ${lo}..${hi} (first ${bad[0].join(' ')})`)
  if (old?.length && fresh.length < old.length - 5) throw new Error(`FRED ${id}: ${fresh.length} values, ${old.length} saved`)
  const f = new Map(fresh), cut = new Date(Date.parse(fresh.at(-1)?.[0] ?? '2000-01-01') - 10 * 864e5).toISOString().slice(0, 10)
  const moved = (old ?? []).filter(([d, v]) => d < cut && f.has(d) && Math.abs(f.get(d) - v) > 0.05 * (id === 'SP500' ? 100 : 1))
  if (moved.length) throw new Error(`FRED ${id}: ${moved.length} saved values changed (first ${moved[0][0]}: ${moved[0][1]} -> ${f.get(moved[0][0])})`)
  return fresh
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2)
  const D = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : { s: {}, fetched: {} }
  const save = () => fs.writeFileSync(DATA, JSON.stringify(D))
  try {
    if (cmd === 'fred') {
      const get = (q) => execFileSync('curl', ['-s', '--fail', '--max-time', '60', `https://fred.stlouisfed.org/graph/fredgraph.csv?${q}`], { maxBuffer: 1 << 26 }).toString()
      const next = {}
      for (const [id, [y]] of Object.entries(FRED_IDS)) next[id] = checkFred(id, get(`id=${id}&cosd=${y}-01-01`).trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && v !== '' && v !== '.' && Number.isFinite(+v)).map(([d, v]) => [d, +v]), D.s[id])
      Object.assign(D.s, next); D.fetched.fred = new Date().toISOString().slice(0, 10); save()
      console.log(Object.entries(next).map(([k, x]) => `${k} ${x[0][0]}..${x.at(-1)[0]} ${x.at(-1)[1]}`).join(' | '))
    } else if (cmd === 'tv') {
      const next = { ...D.s }, notes = []
      for (const f of a) { const r = mergeTv(next[TV[(JSON.parse(fs.readFileSync(f, 'utf8')).answer ?? JSON.parse(fs.readFileSync(f, 'utf8'))).symbol]] ?? [], JSON.parse(fs.readFileSync(f, 'utf8')), { sp500: D.s.SP500 }); next[r.key] = r.rows; notes.push(`${r.key} +${r.added.length} (to ${r.rows.at(-1)[0]} ${r.rows.at(-1)[1]})`) }
      D.s = next; D.fetched.tv = new Date().toISOString().slice(0, 10); save()
      console.log(notes.join(' | '))
    } else if (cmd === 'show') {
      const sc = {}
      if (a[0]) { // an export folder: azbackfill/*.json, azbpinfo/y*.json, azpring/y*.json
        const docs = (c) => { const d = `${a[0]}/${c}`; return fs.existsSync(d) ? Object.fromEntries(fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => { const j = JSON.parse(fs.readFileSync(`${d}/${f}`, 'utf8')); return [f.slice(0, -5), j.data ?? j] })) : {} }
        sc.backfill = docs('azbackfill'); sc.bpinfo = Object.assign({}, ...Object.entries(docs('azbpinfo')).filter(([k]) => /^y\d{4}$/.test(k)).map(([, v]) => v.rows ?? {})); sc.pring = Object.assign({}, ...Object.entries(docs('azpring')).filter(([k]) => /^y\d{4}$/.test(k)).map(([, v]) => v.rows ?? {}))
      }
      const R = records(D.s, sc), name = { E1: 'curve', E2: '$BKX', E3: '$BPINFO', E4: '$SPX ROC(1)', E5: 'SPY BBW', PRING: 'Pring' }
      for (const k of ['E1', 'E2', 'E3', 'E4', 'E5', 'PRING']) {
        const x = R[k]; if (!x) { console.log(`${name[k]}: not in this build`); continue }
        const S = x.summary ?? x.rule?.summary ?? x.full?.summary
        console.log(`${name[k]}: ${x.today.date} ${x.today.value} | record ${S.successes}/${S.decided}${S.pending ? ` +${S.pending} pending` : ''}`)
        if (x.today.signalToday) console.log(`SIGNAL: ${name[k]} fired on ${x.today.date} (${x.today.value})`)
      }
      for (const r of R.PRING?.live.rules ?? []) {
        for (const s of r.signals) console.log(`LIVE: ${r.name} ${s.date} pring=${s.pring} spx=${s.spx}`)
        for (const d of r.waiting) console.log(`LIVE-WAIT: ${r.name} Pring signal ${d}: its filter has not held yet; up to 10 trading days after it`)
      }
      for (const w of R.warn) console.log(`WARN: ${w}`)
    } else { console.error('usage: node scripts/site/indicators.js fred | tv <ohlcv.json> ... | show [<export dir>]'); process.exit(1) }
  } catch (e) { console.error(`REFUSED, nothing written: ${e.message}`); process.exit(1) }
}
