// Pring Bottom Fisher (StockCharts !PRBFISH) on the Market page, read from StockCharts' own chart, once a day after
// the US close (the owner, 2026-12-01: our rebuild from the Dow stocks failed its test, progress/AZIZVALUE-HANDOFF.md W3).
// Source: StockCharts' public chart image (no login; at most a few fetches a day; a refused fetch stops the run):
//   https://stockcharts.com/c-sc/sc?s=%21PRBFISH&p=D&yr=1&mn=0&dy=0&i=t   (700x530 PNG, one year of daily dashes)
// The series is StockCharts' proprietary data: it is kept in the stocks database (collection `azpring`, one document per
// year, `y2026` …) and in the sealed snapshot, NEVER in this public repository. Only this code is public.
// Rules, written before the first run:
//  - A day's value is, in order of trust: 'h' the close printed in the image's header and typed back by Claude, who read
//    the image (exact); 'd1' digitized from the one-year image (about 2.5 px a day, 0.19 points a pixel: ±0.3);
//    'd10' digitized from the owner's ten-year screenshot of 30 Nov 2026 (0.74 px a day; its error, measured against
//    'd1' over the 12 months both cover, is saved in azpring/meta and printed on the page). A finer source replaces a coarser one; nothing replaces a header reading.
//  - The y scale comes from the axis labels the image prints (their digits read off the pixels, their rows from the tick
//    marks): at least 3 labels on one straight line within half a pixel, or the image is refused.
//  - The x scale comes from the month gridlines (first trading day of each month, the year line darker); the image's last
//    dash is the header's date. The gridlines must sit within 2 px of their days, or the image is refused.
//  - A header reading is refused when: its date is not an NYSE trading day, or not newer than the newest saved header
//    reading; any figure is missing; the image's last dash differs from its close by more than 1 point; or the re-read
//    year disagrees with an earlier header reading by more than 1 point.
//  - Each day, the last 60 trading days are read again from the new image and replace older digitized values.
//  - The panel's lines are the owner's own, from his cards of 20 Nov 2026 (scripts/cards/annotate-chart.html, "pring" and
//    "pring10": under -10 a bottom zone begins, under -30 a strong bottom): ZONE and STRONG. (2026-12-01, the coordinator's
//    decision: they replace the -20 and +20 lines first drawn; there is no upper line.) The title names the last month
//    under -30, or under -10 when the saved history was never under -30, and the caption says which.
// Steps (progress/AZIZVALUE-SITE.md, "Pring Bottom Fisher, every trading day"):
//   node scripts/site/pring.js fetch <dir>                      saves today's image as <dir>/prbfish-<UTC date>.png, prints the path
//   node scripts/site/pring.js add <export> <out> date=YYYY-MM-DD close= chg= sc3Last= ma50= ma200= macd= signal= hist= rsi=
//                                                               checks the header (checkHeader), writes the changed year documents to <out>
//   node scripts/site/pring.js seed <image2.json> <png> <out> date=… (same figures)   the history, once (2026-12-01)
// The same code reads StockCharts' Nasdaq Record High Percent ($RHCOMPQ, the owner 2026-12-01: «مع حق قمم الناسداق او
// قيعانه») with `series=rhcompq` on add and backfill: header figures close, prev, ema20; collection `azrhcompq`, one document
// a year, StockCharts' data like Pring's (never in this repository). Its own rules on top of Pring's: the header's previous
// close must sit within 1 point of the image's dash for the previous trading day, and within 0.1 of a saved exact reading
// of that day. Its first reading keeps every day of the image ('d1'), later ones the last 60. Its lines are the owner's
// (scripts/site/breadth.js): under 20 heavy selling, under 5 an episode. The layout is assumed to be Pring's: the image could
// not be fetched from the cloud on 2026-12-01 (StockCharts answered 404, not retried), so a different layout is refused
// with its reason and the png waits in `azpringin` for the reader to be fixed from it.
// 2026-12-06 (plan E7, the Indicators tab): `series=bpinfo` reads StockCharts' technology bullish percent ($BPINFO) the same
// way as Pring (no image; a header close tied to the saved day before by its change): collection `azbpinfo`, one document a
// year, StockCharts' data (never in this repository). Its own rules: a close must lie within 0 to 100; it is saved as 'h'
// like Pring's (no revision of the day before is known for it); its line is the protocol's 7 (PROTOCOL-MARKET-SIGNALS.md
// section 5: a close at or under 7). scripts/site/indicators.js reads it with the runs of azbackfill.
// POST-HOC 2026-12-06 (progress/PRING-DAILY.md, "Why no image"): the daily `add` takes NO image. 3 of the Mac's 4 images
// arrived broken, the one valid one was the day before's chart (Chrome's cache), and the real $RHCOMPQ chart is a log-scale
// line this reader cannot scale. A header reading is tied to the saved day before by exact arithmetic instead (checkHeader):
// Pring's MACD signal is the 9-day EMA of the MACD, so it follows yesterday's signal to 0.01; or the header's change gives
// the previous close, which must equal the saved exact reading of that day. $RHCOMPQ: StockCharts revises each day once, at
// the next day's update (1 Dec printed 32.93, then 36.96), so a day's own header is saved as 'hp' (first print), and the
// next header's previous close replaces it as 'h', tied by the EMA(20), which follows only with the revised close.
import fs from 'node:fs'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { LINE, DEEP } from './breadth.js'

export const URL1Y = 'https://stockcharts.com/c-sc/sc?s=%21PRBFISH&p=D&yr=1&mn=0&dy=0&i=t'
export const SRC = {
  h: "read from the header of StockCharts' chart",
  d1: "digitized from StockCharts' one-year chart image, ±0.3",
  d10: "digitized from StockCharts' ten-year chart image (the owner's screenshot of 30 Nov 2026); its error is measured against the one-year image (azpring/meta)",
  hv: "read for that day from StockCharts' chart in the owner's browser (the value shown when pointing at the day)",
  hp: "read from the header of StockCharts' chart on the day itself, its first print: StockCharts revises it at the next day's update, and that day's header replaces it",
}
const RANK = { d10: 1, d1: 2, hv: 3, h: 3, hp: 3 }

/** A missed day read later from the chart (2026-12-01, the owner: «ولا يتاخر يوم واحد»). Exact like 'h', but only for a
 *  past NYSE trading day that has no exact reading yet; refused when it is more than 1 point from the day's 'd1' dash. */
export function checkBackfill(date, close, saved, before) { // before: the day being read in the same run (POST-HOC 2026-12-06)
  const bad = []
  if (!Number.isFinite(close)) bad.push('close is missing or not a number')
  if (!/^\d{4}-\d\d-\d\d$/.test(date ?? '') || tradingDays(date, date).length !== 1) bad.push(`${date} is not an NYSE trading day`)
  const lastH = [before, ...Object.keys(saved).filter((d) => ['h', 'hp'].includes(saved[d].s))].filter(Boolean).sort().at(-1)
  if (!lastH || !(date < lastH)) bad.push(`${date} is not before the last header reading or the day being read (${lastH ?? 'none'}): use add`)
  if (['h', 'hv'].includes(saved[date]?.s)) bad.push(`${date} already has an exact reading (${saved[date].v})`)
  if (saved[date]?.s === 'd1' && Math.abs(saved[date].v - close) > 1) bad.push(`${date}: the one-year image reads ${saved[date].v}, more than 1 point from ${close}`)
  return bad
}
export const ZONE = -10, STRONG = -30 // the owner's cards of 20 Nov 2026: a bottom zone, a strong bottom

// ---- PNG (8-bit palette, grey, RGB or RGBA, not interlaced: what StockCharts serves) -> { w, h, px: RGB bytes }
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let i = 8, w, h, depth, type, inter, pal, idat = []
  while (i < buf.length) {
    const n = buf.readUInt32BE(i), t = buf.toString('latin1', i + 4, i + 8), d = buf.subarray(i + 8, i + 8 + n)
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; inter = d[12] } else if (t === 'PLTE') pal = d; else if (t === 'IDAT') idat.push(d)
    i += 12 + n
  }
  const bpp = { 0: 1, 2: 3, 3: 1, 6: 4 }[type]
  if (depth !== 8 || inter || !bpp || (type === 3 && !pal)) throw new Error(`unsupported PNG (depth ${depth}, type ${type}, interlace ${inter})`)
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, cur = Buffer.alloc(stride), prev = Buffer.alloc(stride), px = Buffer.alloc(w * h * 3)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0, p = a + b - c
      const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c
      cur[x] = (row[x] + [0, a, b, (a + b) >> 1, pr][f]) & 255
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3
      if (type === 3) pal.copy(px, o, cur[x] * 3, cur[x] * 3 + 3)
      else if (type === 0) px[o] = px[o + 1] = px[o + 2] = cur[x]
      else cur.copy(px, o, x * bpp, x * bpp + 3)
    }
    cur.copy(prev)
  }
  return { w, h, px }
}

// ---- NYSE trading days, by the exchange's holiday rules (the tests check them against TradingView's Nasdaq days 2016-2026,
// which match except for three 2025 holidays TradingView has bars on)
const iso = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
const nth = (y, m, wd, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return iso(y, m, 1 + ((wd - first + 7) % 7) + 7 * (n - 1)) }
const lastWd = (y, m, wd) => { const last = new Date(Date.UTC(y, m, 0)); return iso(y, m, last.getUTCDate() - ((last.getUTCDay() - wd + 7) % 7)) }
const observed = (y, m, d) => { const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return wd === 6 ? iso(y, m, d - 1) : wd === 0 ? iso(y, m, d + 1) : iso(y, m, d) }
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114; return Date.UTC(y, Math.floor(f / 31) - 1, (f % 31) + 1) }
const SPECIAL = ['2018-12-05', '2025-01-09'] // national days of mourning (Presidents Bush and Carter)
export function holidays(y) {
  const ny = new Date(Date.UTC(y, 0, 1)).getUTCDay() === 0 ? iso(y, 1, 2) : new Date(Date.UTC(y, 0, 1)).getUTCDay() === 6 ? null : iso(y, 1, 1) // a Saturday New Year is not moved to Friday
  return new Set([ny, nth(y, 1, 1, 3), nth(y, 2, 1, 3), new Date(easter(y) - 2 * 864e5).toISOString().slice(0, 10), lastWd(y, 5, 1), y >= 2022 ? observed(y, 6, 19) : null,
    observed(y, 7, 4), nth(y, 9, 1, 1), nth(y, 11, 4, 4), observed(y, 12, 25), ...SPECIAL.filter((d) => +d.slice(0, 4) === y)].filter(Boolean))
}
export function tradingDays(from, to) {
  const out = [], hol = {}
  for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) {
    const d = new Date(t), s = d.toISOString().slice(0, 10), y = d.getUTCFullYear()
    if (d.getUTCDay() % 6 && !(hol[y] ??= holidays(y)).has(s)) out.push(s)
  }
  return out
}

// ---- reading the chart image
// The axis font, 7 rows a glyph, taken from StockCharts' own labels in the image of 2026-12-01 (4 and 6 did not appear
// there: a label with them is skipped, the others are enough for the scale).
export const GLYPHS = {
  '.###.|#...#|#...#|#...#|#...#|#...#|.###.': '0', '..#|.##|#.#|..#|..#|..#|..#': '1', '.###.|#...#|....#|...#.|..#..|.#...|#####': '2',
  '.###.|#...#|....#|..##.|....#|#...#|.###.': '3', '.####|.#...|####.|#...#|....#|#...#|.###.': '5', '#####|...#.|...#.|..#..|..#..|.#...|.#...': '7',
  '.###.|#...#|#...#|.###.|#...#|#...#|.###.': '8', '.###.|#...#|#...#|#...#|.####|#...#|.###.': '9', '.|.|.|.|.|.|#': '.', '..|..|..|..|##|..|..': '-',
}
export function readLabel(img, x0, y0) { // the text in the 7 rows from y0, from x0 to the image's edge; null if any glyph is unknown
  const dark = (x, y) => Math.max(img.px[(y * img.w + x) * 3], img.px[(y * img.w + x) * 3 + 1], img.px[(y * img.w + x) * 3 + 2]) < 100
  const col = (x) => [0, 1, 2, 3, 4, 5, 6].some((r) => dark(x, y0 + r))
  let s = '', x = x0
  while (x < img.w) {
    if (!col(x)) { x++; continue }
    let e = x; while (e < img.w && col(e)) e++
    const g = [0, 1, 2, 3, 4, 5, 6].map((r) => Array.from({ length: e - x }, (_, k) => (dark(x + k, y0 + r) ? '#' : '.')).join('')).join('|')
    if (!GLYPHS[g]) return null
    s += GLYPHS[g]; x = e
  }
  return s
}

/** The dashes of the tallest panel with their values: { panel, scale: { a, b, labels }, dashes: [{ x, y, v }], grids: [{ x, year }] }.
 *  Throws when the y axis cannot be read. */
export function readChart(img) {
  const { w, h, px } = img, at = (x, y) => { const o = (y * w + x) * 3; return [px[o], px[o + 1], px[o + 2]] }
  const isFrame = (c) => c[0] === 192 && c[1] === 192 && c[2] === 192
  const rows = []; for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) n += isFrame(at(x, y)); if (n > 0.8 * w) rows.push(y) }
  let top = 0, bottom = 0; for (let k = 1; k < rows.length; k++) if (rows[k] - rows[k - 1] > bottom - top) [top, bottom] = [rows[k - 1], rows[k]]
  if (bottom - top < 100) throw new Error('no chart panel found')
  const cols = []; for (let x = 0; x < w; x++) { let n = 0; for (let y = top; y < bottom; y++) n += isFrame(at(x, y)); if (n > 0.8 * (bottom - top)) cols.push(x) }
  if (cols.length < 2) throw new Error('no panel edges found')
  const left = cols[0], right = cols.at(-1)
  // y: the tick marks right of the axis, each with the label printed beside it (its 7 rows start 4 above the tick)
  const labels = []
  for (let y = top + 4; y < bottom - 3; y++) if (isFrame(at(right + 1, y)) && isFrame(at(right + 2, y))) {
    const t = readLabel(img, right + 3, y - 4)
    if (t && /^-?\d+(\.\d+)?$/.test(t)) labels.push([y, +t])
  }
  if (labels.length < 3) throw new Error(`only ${labels.length} axis labels could be read`)
  const n = labels.length, my = labels.reduce((s, l) => s + l[0], 0) / n, mv = labels.reduce((s, l) => s + l[1], 0) / n
  const b = labels.reduce((s, l) => s + (l[0] - my) * (l[1] - mv), 0) / labels.reduce((s, l) => s + (l[0] - my) ** 2, 0), a = mv - b * my
  const off = Math.max(...labels.map(([y, v]) => Math.abs((v - a) / b - y)))
  if (!(b < 0) || off > 0.5) throw new Error(`the axis labels are not on one straight scale (${off.toFixed(2)} px off)`)
  // the dashes: 2-14 px runs of the up colour (black) or the down colour (StockCharts' red), on background all around
  // (or, at an end, a dash of the other colour: two days on one row)
  const dash = (c) => (c[0] === 0 && c[1] === 0 && c[2] === 0) || (c[0] === 208 && c[1] === 0 && c[2] === 48), light = (c) => Math.min(...c) > 200
  const dashes = []
  for (let y = top + 2; y < bottom - 1; y++) for (let x = left + 1; x < right; x++) {
    if (!dash(at(x, y)) || String(at(x - 1, y)) === String(at(x, y))) continue
    let e = x; while (e < right && dash(at(e, y)) && String(at(e, y)) === String(at(x, y))) e++
    const len = e - x, end = (c) => light(c) || (dash(c) && String(c) !== String(at(x, y))), ok = len >= 2 && len <= 14 && end(at(x - 1, y)) && end(at(e, y)) && Array.from({ length: len }, (_, k) => x + k).every((xx) => light(at(xx, y - 1)) && light(at(xx, y + 1)))
    // ponytail: the legend (title and three lines of text in the top-left, 145 x 40 px in the image of 2026-12-01) is cut out
    // as a box; a dash under it is lost and keeps its older value. Detect the text's extent if StockCharts moves it.
    if (ok && !(y < top + 45 && x < left + 160)) dashes.push({ x0: x, x1: e - 1, y, v: +(a + b * y).toFixed(2) }) // a long run is several days at the same value
    x = e - 1
  }
  // the month gridlines: columns of light grey through most of the panel; the darkest of them are the year lines
  const grids = []
  for (let x = left + 1; x < right; x++) {
    const cnt = {}; for (let y = top + 1; y < bottom; y++) { const c = at(x, y); if (c[0] === c[1] && c[1] === c[2] && c[0] >= 200 && c[0] < 245) cnt[c[0]] = (cnt[c[0]] ?? 0) + 1 }
    const [g, k] = Object.entries(cnt).sort((p, q) => q[1] - p[1])[0] ?? []
    if (k > 0.6 * (bottom - top)) grids.push({ x, g: +g })
  }
  const gmin = Math.min(...grids.map((q) => q.g))
  return { panel: { top, bottom, left, right }, scale: { a, b, labels }, dashes, grids: grids.map((q) => ({ x: q.x, year: q.g === gmin && grids.some((r) => r.g !== gmin) })) }
}

/** Gives each dash its trading day. The last dash is the header's date; the pitch comes from the month gridlines.
 *  Returns { days: [[date, value]], pitch, gridOff } or throws when the gridlines do not sit on their months. */
export function dateDashes(chart, lastDate) {
  const { dashes, grids } = chart
  if (!dashes.length || grids.length < 3) throw new Error('too few dashes or gridlines in the image')
  const cal = tradingDays(`${+lastDate.slice(0, 4) - 2}-01-01`, lastDate), ix = Object.fromEntries(cal.map((d, i) => [d, i]))
  if (cal.at(-1) !== lastDate) throw new Error(`${lastDate} is not an NYSE trading day`)
  const firstOf = (y, m) => { const k = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 7); return cal.find((d) => d.startsWith(k)) }
  const yi = grids.map((g) => g.year).lastIndexOf(true)
  if (yi < 0) throw new Error('no year line in the image')
  const last = dashes.reduce((m, d) => (d.x1 > m.x1 ? d : m))
  let Y = +lastDate.slice(0, 4)
  if (grids[yi].x > last.x1 + 2) Y -= 1
  const pts = grids.map((g, k) => { const d = firstOf(Y, 1 + k - yi); return d ? [g.x, ix[d]] : null }).filter(Boolean)
  const n = pts.length, mx = pts.reduce((s, p) => s + p[1], 0) / n, mxx = pts.reduce((s, p) => s + p[0], 0) / n
  const pitch = pts.reduce((s, p) => s + (p[1] - mx) * (p[0] - mxx), 0) / pts.reduce((s, p) => s + (p[1] - mx) ** 2, 0)
  const a = last.x1 - 0.75 - pitch * ix[lastDate] // a dash is 2 or 3 px wide: its centre is about 0.75 px in from its right end
  const offs = pts.map(([x, i]) => x - (a + pitch * i)), gridOff = Math.max(...offs.map(Math.abs))
  if (!(pitch > 1) || gridOff > 2) throw new Error(`the month gridlines do not sit on their first trading days when the last dash is ${lastDate} (${gridOff.toFixed(1)} px off): wrong date, or the image is not the day's`)
  // each day whose centre falls on a run (within 0.3 px) takes its value; a day two runs claim goes to the nearer centre
  const best = {}
  for (const d of dashes) for (let i = Math.ceil((d.x0 - 0.3 - a) / pitch); i <= Math.floor((d.x1 + 0.3 - a) / pitch); i++) {
    const miss = Math.abs(a + pitch * i - (d.x0 + d.x1) / 2) / (d.x1 - d.x0 + 1)
    if (i >= 0 && i < cal.length && !(best[i]?.miss <= miss)) best[i] = { miss, v: d.v }
  }
  return { days: Object.keys(best).map(Number).sort((p, q) => p - q).map((i) => [cal[i], best[i].v]), pitch, gridOff }
}

// ---- the saved series: { 'YYYY-MM-DD': { v, s, ...header figures } }, split into year documents for the database
export const FIELDS = ['close', 'ma50', 'ma200', 'macd', 'signal', 'hist', 'rsi']
/** What each StockCharts series reads from its header, where it is saved, and the owner's lines that warn when crossed. */
export const SERIES = {
  pring: { name: 'Pring', coll: 'azpring', fields: FIELDS, lines: [ZONE, STRONG] },
  rhcompq: { name: '$RHCOMPQ', coll: 'azrhcompq', fields: ['close', 'prev', 'ema20'], lines: [LINE, DEEP] },
  bpinfo: { name: '$BPINFO', coll: 'azbpinfo', fields: ['close'], lines: [7], range: [0, 100] }, // ponytail: PUSH says "under 7"; a close of exactly 7.00 fires the rule (<= 7) without a PUSH line, and indicators.js show prints its SIGNAL line
}
/** Puts fresh values in, a value of the same or a finer source replacing a coarser one; a header reading is never replaced. */
export function mergeSeries(old, fresh) {
  const out = { ...old }
  for (const [d, r] of Object.entries(fresh)) if (!out[d] || r.s === 'h' || (out[d].s !== 'h' && RANK[r.s] >= RANK[out[d].s])) out[d] = r
  return Object.fromEntries(Object.entries(out).sort(([p], [q]) => (p < q ? -1 : 1)))
}
export const toDocs = (rows) => { const docs = {}; for (const [d, r] of Object.entries(rows)) ((docs[`y${d.slice(0, 4)}`] ??= { rows: {} }).rows[d] = r); return docs }
export const fromStore = (store, coll = 'azpring') => Object.assign({}, ...Object.keys(store).filter((k) => k.startsWith(`${coll}/`) && /^y\d{4}$/.test(k.slice(coll.length + 1))).sort().map((k) => store[k].rows ?? {}))
const dayBefore = (date) => tradingDays(new Date(Date.parse(date) - 14 * 864e5).toISOString().slice(0, 10), date).at(-2)
/** The owner's lines the new reading went under, against the previous trading day's saved value (any source). */
export function crossedUnder(saved, date, v, lines) {
  const p = saved[dayBefore(date)]?.v
  return Number.isFinite(p) ? lines.filter((l) => p >= l && v < l) : []
}

/** Checks a header reading typed back by Claude against the image and the saved series; returns the problems (none = good). */
export function checkReading(r, dated, saved, fields = FIELDS) {
  const bad = []
  for (const f of fields) if (!Number.isFinite(r[f])) bad.push(`${f} is missing or not a number`)
  if (!/^\d{4}-\d\d-\d\d$/.test(r.date ?? '') || tradingDays(r.date, r.date).length !== 1) bad.push(`${r.date} is not an NYSE trading day`)
  const lastH = Object.keys(saved).filter((d) => saved[d].s === 'h').sort().at(-1)
  if (lastH && !(r.date > lastH)) bad.push(`${r.date} is not newer than the last header reading (${lastH})`)
  const lastDash = dated.days.at(-1)
  if (!lastDash || lastDash[0] !== r.date) bad.push(`the image's last dash is not on ${r.date}`)
  else if (Math.abs(lastDash[1] - r.close) > 1) bad.push(`the image's last dash reads ${lastDash[1]}, the header close ${r.close}: more than 1 point apart`)
  for (const [d, v] of dated.days) if (saved[d]?.s === 'h' && Math.abs(saved[d].v - v) > 1) bad.push(`on ${d} the image reads ${v} where the header read ${saved[d].v}`)
  if (fields.includes('prev') && Number.isFinite(r.prev)) { // $RHCOMPQ: the header's previous close
    const pd = dayBefore(r.date), img = dated.days.find(([d]) => d === pd)?.[1]
    if (img != null && Math.abs(img - r.prev) > 1) bad.push(`the image's dash for ${pd} reads ${img}, the header's previous close ${r.prev}: more than 1 point apart`)
    if (['h', 'hv'].includes(saved[pd]?.s) && Math.abs(saved[pd].v - r.prev) > 0.1) bad.push(`the header's previous close ${r.prev} is not the saved exact reading of ${pd} (${saved[pd].v})`)
  }
  return bad
}

/** POST-HOC 2026-12-06. Checks a header reading with no image: every figure, an NYSE day newer than every exact reading,
 *  SC3's Last equal to the close, Pring's hist = macd − signal, and at least one exact tie to the saved day before (pd):
 *  - the previous close (given, or close − chg) equals pd's saved 'h'/'hv' (0.02 for Pring, 0.1 for $RHCOMPQ: the rule of
 *    2026-12-01); a $RHCOMPQ first print ('hp') is not compared: StockCharts revises it, and the EMA tie below decides;
 *  - Pring: signal = pd's signal + 0.2 (macd − pd's signal) within 0.01, counted only when that step is over 0.02;
 *  - $RHCOMPQ: ema20 = e + (2/21)(close − e), e = pd's ema20 + (2/21)(prev − pd's first print), within 0.015, counted only
 *    when the step is over 0.03.
 *  A step too small to tell the day from the one before does not tie it. Returns the problems (none = good). */
export function checkHeader(r, saved, series = 'pring') {
  const S = SERIES[series], bad = [], ties = [], near = (a, b, t) => Math.abs(a - b) <= t + 1e-9, k = 2 / 21
  for (const f of S.fields) if (!Number.isFinite(r[f])) bad.push(`${f} is missing or not a number`)
  if (!/^\d{4}-\d\d-\d\d$/.test(r.date ?? '') || tradingDays(r.date, r.date).length !== 1) bad.push(`${r.date} is not an NYSE trading day`)
  if (S.range && !(r.close >= S.range[0] && r.close <= S.range[1])) bad.push(`close ${r.close} is outside ${S.range[0]} to ${S.range[1]}`)
  if (bad.length) return bad
  const newest = Object.keys(saved).filter((d) => ['h', 'hp', 'hv'].includes(saved[d].s)).sort().at(-1)
  if (newest && !(r.date > newest)) bad.push(`${r.date} is not newer than the newest exact reading (${newest})`)
  if (r.sc3Last != null && r.sc3Last !== r.close) bad.push(`SC3's Last ${r.sc3Last} is not the header's close ${r.close}`)
  let prev = r.prev
  if (Number.isFinite(r.chg)) {
    if (!Number.isFinite(prev)) prev = +(r.close - r.chg).toFixed(2)
    else if (!near(r.close - r.chg, prev, 0.015)) bad.push(`close ${r.close} − change ${r.chg} is not the previous close ${prev}`)
  }
  const pd = dayBefore(r.date), p = saved[pd]
  if (Number.isFinite(prev) && ['h', 'hv'].includes(p?.s)) {
    if (near(p.v, prev, series === 'rhcompq' ? 0.1 : 0.02)) ties.push('previous close')
    else bad.push(`the header's previous close ${prev} is not the saved exact reading of ${pd} (${p.v})`)
  }
  if (series === 'pring') {
    if (!near(r.hist, r.macd - r.signal, 0.01)) bad.push(`hist ${r.hist} is not macd − signal (${(r.macd - r.signal).toFixed(3)})`)
    if (Number.isFinite(p?.signal)) {
      const step = 0.2 * (r.macd - p.signal)
      if (!near(r.signal, p.signal + step, 0.01)) bad.push(`signal ${r.signal} does not follow ${pd}'s (${p.signal}) with macd ${r.macd}: expected ${(p.signal + step).toFixed(3)}`)
      else if (Math.abs(step) > 0.02) ties.push('signal')
    }
  } else if (Number.isFinite(p?.ema20)) {
    const e = p.ema20 + k * (prev - p.v), step = k * (r.close - e)
    if (!near(r.ema20, e + step, 0.015)) bad.push(`ema20 ${r.ema20} does not follow ${pd}'s (${p.ema20}, first print ${p.v}) with previous close ${prev} and close ${r.close}: expected ${(e + step).toFixed(3)}`)
    else if (Math.abs(step) > 0.03) ties.push('ema20')
  }
  if (!bad.length && !ties.length) bad.push(`nothing ties this reading to ${pd}: read ${pd} first (a missed day) or give the header's change (chg=)`)
  return bad
}

/** POST-HOC 2026-12-06. The day's update from a checked header: Pring's day as 'h'; $RHCOMPQ's day as 'hp' (first print),
 *  and the day before, when it was a first print, as 'h' with the header's previous close (its first print kept in `first`). */
export function headerUpdate(r, saved, series = 'pring') {
  const S = SERIES[series], rest = Object.fromEntries(S.fields.filter((f) => f !== 'close').map((f) => [f, r[f]]))
  if (series !== 'rhcompq') return mergeSeries(saved, { [r.date]: { v: r.close, s: 'h', ...rest } })
  const pd = dayBefore(r.date), fresh = { [r.date]: { v: r.close, s: 'hp', ...rest } }
  if (saved[pd]?.s === 'hp') fresh[pd] = { v: r.prev, s: 'h', first: saved[pd].v }
  return mergeSeries(saved, fresh)
}

/** The day's update: the last 60 trading days of the image as 'd1', the header reading as 'h'. */
export function dayUpdate(r, dated, saved, keep = 60, fields = FIELDS) {
  const fresh = Object.fromEntries(dated.days.slice(-keep).filter(([d]) => d !== r.date).map(([d, v]) => [d, { v, s: 'd1' }]))
  fresh[r.date] = { v: r.close, s: 'h', ...Object.fromEntries(fields.filter((f) => f !== 'close').map((f) => [f, r[f]])) }
  return mergeSeries(saved, fresh)
}

/** The ten-year columns (pring/digitize2.py: per pixel column its nearest trading day and the dash values in it) as days.
 *  That image is 0.74 px a day, so a column holds several days' dashes and bits of the red 200-day line. A day takes the
 *  middle of its column's values after dropping those within 0.8 of a 200-day mean of a first pass (the red line); a day
 *  with no column of its own takes the mean of its two neighbours' when they are at most 2 px apart. Measured against the
 *  one-year image (dayUpdate's 'd1') when seeding: see the seed's output and azpring/meta. */
export function fromColumns(cols, days) {
  const med = (a) => { const s = [...a].sort((p, q) => p - q); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
  const xs = cols.filter((c) => c.vals?.length), byDay = {}
  for (const c of xs) (byDay[c.date] ??= []).push(c)
  const own = days.filter((d) => byDay[d]), first = own.map((d) => med(byDay[d].flatMap((c) => c.vals)))
  const out = {}
  own.forEach((d, i) => {
    const m = i >= 199 ? first.slice(i - 199, i + 1).reduce((s, x) => s + x, 0) / 200 : null, all = byDay[d].flatMap((c) => c.vals)
    const far = m == null ? all : all.filter((v) => Math.abs(v - m) > 0.8)
    out[d] = +med(far.length ? far : all).toFixed(2)
  })
  for (const d of days) if (out[d] == null) {
    const near = xs.filter((c) => c.date < d).at(-1), next = xs.find((c) => c.date > d)
    if (near && next && next.x - near.x <= 2 && out[near.date] != null && out[next.date] != null) out[d] = +((out[near.date] + out[next.date]) / 2).toFixed(2)
  }
  return Object.fromEntries(days.filter((d) => out[d] != null).map((d) => [d, out[d]]))
}

/** How far one reading is from another on the days both hold: { n, median, p90, max } of the absolute gaps. */
export function gaps(a, b) {
  const g = Object.keys(a).filter((d) => b[d] != null).map((d) => Math.abs(a[d] - b[d])).sort((p, q) => p - q)
  return g.length ? { n: g.length, median: +g[g.length >> 1].toFixed(2), p90: +g[Math.floor(0.9 * g.length)].toFixed(2), max: +g.at(-1).toFixed(2) } : null
}

// ---- what the page draws
const sma = (v, n) => v.map((_, i) => (i + 1 >= n ? +(v.slice(i + 1 - n, i + 1).reduce((s, x) => s + x, 0) / n).toFixed(2) : null))
export function pringPanel(rows) {
  const all = Object.entries(rows ?? {}).filter(([, r]) => Number.isFinite(r?.v))
  if (all.length < 250) return { none: 'Fewer than 250 trading days of the Pring Bottom Fisher are saved' }
  const days = all.map(([d]) => d), v = all.map(([, r]) => r.v)
  // the averages run over trading days, a day the image could not read taking the straight line between its neighbours
  // (on 30 Nov 2026 this gave -1.32 and -1.29 against the -1.33 and -1.30 StockCharts printed)
  const cal = tradingDays(days[0], days.at(-1)), at = new Map(all.map(([d, r]) => [d, r.v])), full = []
  cal.forEach((d, i) => { if (at.has(d)) return full.push(at.get(d)); let j = i + 1; while (!at.has(cal[j])) j++; full.push(full[i - 1] + (at.get(cal[j]) - full[i - 1]) / (j - i + 1)) })
  const ci = new Map(cal.map((d, i) => [d, i])), f50 = sma(full, 50), f200 = sma(full, 200), m50 = days.map((d) => f50[ci.get(d)]), m200 = days.map((d) => f200[ci.get(d)])
  const lastH = all.filter(([, r]) => r.s === 'h').at(-1), [to, last] = all.at(-1)
  const yAgo = `${+to.slice(0, 4) - 1}${to.slice(4)}`, year = all.filter(([d]) => d > yAgo)
  const low = year.reduce((m, x) => (x[1].v < m[1].v ? x : m))
  const under = (x) => all.filter(([, r]) => r.v < x), years = (a) => [...new Set(a.map(([d]) => d.slice(0, 4)))]
  const lastZone = under(ZONE).at(-1)?.[0] ?? null, lastStrong = under(STRONG).at(-1)?.[0] ?? null
  const since = lastZone ? days.length - 1 - days.indexOf(lastZone) : null // trading days since its last reading under -10
  const src = Object.fromEntries(Object.keys(SRC).map((k) => [k, all.filter(([, r]) => r.s === k).length]))
  const first1 = all.find(([, r]) => r.s !== 'd10')?.[0] ?? null
  return { from: days[0], to, last: last.v, lastSrc: last.s, ma50: last.s === 'h' ? last.ma50 : m50.at(-1), ma200: last.s === 'h' ? last.ma200 : m200.at(-1), maSrc: last.s === 'h' ? 'h' : 'computed',
    headerAt: lastH?.[0] ?? null, p: all.map(([d, r], i) => [d, r.v, m50[i], m200[i], r.s === 'h' ? 1 : r.s === 'd1' ? 2 : 3]), low: [low[0], low[1].v],
    lastZone, lastStrong, since, zoneYears: years(under(ZONE)), strongYears: years(under(STRONG)), line: [ZONE, STRONG], src, first1 }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2)
  const kv = Object.fromEntries(a.filter((x) => x.includes('=')).map((x) => x.split('=')).map(([k, v]) => [k, ['date', 'series', 'before'].includes(k) ? v : +v])), pos = a.filter((x) => !x.includes('='))
  const S = SERIES[kv.series ?? 'pring']
  if (!S) { console.error(`unknown series ${kv.series}: ${Object.keys(SERIES).join(' or ')}`); process.exit(1) }
  const readDir = (dir) => { const st = {}; const d = `${dir}/${S.coll}`; if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) { const j = JSON.parse(fs.readFileSync(`${d}/${f}`, 'utf8')); st[`${S.coll}/${f.slice(0, -5)}`] = j.data ?? j } return fromStore(st, S.coll) }
  const push = (date, v, saved) => { for (const l of crossedUnder(saved, date, v, S.lines)) console.log(`PUSH: ${S.name} went under ${l} on ${date} (${v})`) }
  // a document counts as changed only when its content differs: the database returns keys in its own order
  const write = (out, next, prev) => { fs.mkdirSync(out, { recursive: true }); const nd = toDocs(next), od = toDocs(prev), canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => (p < q ? -1 : 1))) : v)), changed = Object.keys(nd).filter((k) => canon(nd[k]) !== canon(od[k])); for (const k of changed) fs.writeFileSync(`${out}/${k}.json`, JSON.stringify(nd[k])); return changed }
  if (cmd === 'fetch') {
    const file = `${pos[0]}/prbfish-${new Date().toISOString().slice(0, 10)}.png`
    fs.mkdirSync(pos[0], { recursive: true })
    try { execFileSync('curl', ['-s', '--fail', '--max-time', '60', '-o', file, URL1Y]) } catch (e) { console.error(`StockCharts refused or did not answer (${e.status}): stop and report, do not retry another way`); process.exit(2) }
    const img = decodePng(fs.readFileSync(file))
    if (img.w !== 700 || img.h !== 530) { console.error(`unexpected image size ${img.w}x${img.h}: stop and report`); process.exit(2) }
    console.log(file)
  } else if (cmd === 'add') { // POST-HOC 2026-12-06: no image
    const r = { ...kv }, saved = readDir(pos[0]), bad = checkHeader(r, saved, kv.series ?? 'pring')
    if (bad.length) { console.error(`REFUSED, nothing written:\n- ${bad.join('\n- ')}`); process.exit(1) }
    const next = headerUpdate(r, saved, kv.series ?? 'pring'), changed = write(pos[1], next, saved)
    console.log(`${r.date}: close ${r.close} (${next[r.date].s})${next[dayBefore(r.date)]?.first != null ? `; ${dayBefore(r.date)} revised from ${next[dayBefore(r.date)].first} to ${r.prev}` : ''}`)
    push(r.date, r.close, next)
    console.log(`write with ArtifactData to collection ${S.coll}: ${changed.map((k) => `${pos[1]}/${k}.json -> ${k}`).join(', ') || 'nothing changed'}`)
  } else if (cmd === 'seed') {
    const r = { date: kv.date, ...Object.fromEntries(S.fields.map((f) => [f, kv[f]])) }
    const [png, out] = [pos[1], pos[2]]
    let dated
    try { dated = dateDashes(readChart(decodePng(fs.readFileSync(png))), r.date) } catch (e) { console.error(`REFUSED, nothing written:\n- ${e.message}`); process.exit(1) }
    let saved
    {
      const cols = JSON.parse(fs.readFileSync(pos[0], 'utf8')), ten = fromColumns(cols, tradingDays('2017-01-01', r.date))
      const err = gaps(ten, Object.fromEntries(dated.days)); console.log('ten-year reading against the one-year image:', err)
      fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/meta.json`, JSON.stringify({ seeded: r.date, d10err: err, d10src: 'the owner\'s screenshot prbfish-2017-2026-11-30.webp, read by pring/digitize2.py' }))
      // inside the one-year image's span a day it could not read (a dash under an average line) stays empty: the ten-year
      // reading there is the coarser one, and the measured gaps show it is off most on exactly such days
      saved = Object.fromEntries(Object.entries(ten).filter(([d]) => d < dated.days[0][0]).map(([d, v]) => [d, { v, s: 'd10' }]))
      saved = mergeSeries(saved, Object.fromEntries(dated.days.map(([d, v]) => [d, { v, s: 'd1' }])))
    }
    const bad = checkReading(r, dated, saved, S.fields)
    if (bad.length) { console.error(`REFUSED, nothing written:\n- ${bad.join('\n- ')}`); process.exit(1) }
    const next = dayUpdate(r, dated, saved, Infinity, S.fields), changed = write(out, next, {})
    const p = S === SERIES.pring ? pringPanel(next) : { none: true }
    console.log(`${r.date}: close ${r.close}, image's last dash ${dated.days.at(-1)[1]}; ${dated.days.length} dashes dated (pitch ${dated.pitch.toFixed(3)} px/day, gridlines within ${dated.gridOff.toFixed(2)} px)`)
    push(r.date, r.close, next)
    if (!p.none) console.log(`MA50 from the series ${p.p.at(-1)[2]} (header ${r.ma50}), MA200 ${p.p.at(-1)[3]} (header ${r.ma200}); ${Object.keys(next).length} days ${p.from}..${p.to}`)
    console.log(`write with ArtifactData to collection ${S.coll}: ${changed.map((k) => `${out}/${k}.json -> ${k}`).join(', ') || 'nothing changed'}`)
  } else if (cmd === 'backfill') {
    const saved = readDir(pos[0]), bad = [...checkBackfill(kv.date, kv.close, saved, kv.before), ...(S.range && !(kv.close >= S.range[0] && kv.close <= S.range[1]) ? [`close ${kv.close} is outside ${S.range[0]} to ${S.range[1]}`] : [])]
    if (bad.length) { console.error(`REFUSED, nothing written:\n- ${bad.join('\n- ')}`); process.exit(1) }
    const changed = write(pos[1], mergeSeries(saved, { [kv.date]: { v: kv.close, s: 'hv' } }), saved)
    push(kv.date, kv.close, saved)
    console.log(`${kv.date}: ${kv.close} (hv); write with ArtifactData to collection ${S.coll}: ${changed.map((k) => `${pos[1]}/${k}.json -> ${k}`).join(', ')}`)
  } else { console.error('usage: node scripts/site/pring.js fetch <dir> | add <export> <out> date=… close=… chg=… sc3Last=… ma50=… ma200=… macd=… signal=… hist=… rsi=… | backfill <export> <out> date=… close=… [before=<day being read>]  (add series=rhcompq for $RHCOMPQ: close= prev= ema20= chg=; series=bpinfo for $BPINFO: close= chg=)'); process.exit(1) }
}
