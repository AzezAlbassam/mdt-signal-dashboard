// scripts/site/pring.js: StockCharts' Pring Bottom Fisher read from its chart image. Synthetic fixtures only: a chart
// drawn here in StockCharts' layout (frame, axis labels in its font, month gridlines, one dash a trading day).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { decodePng, tradingDays, readChart, dateDashes, checkReading, dayUpdate, mergeSeries, fromColumns, pringPanel, toDocs, fromStore, GLYPHS } from '../scripts/site/pring.js'
import { buildSnapshot } from '../scripts/site/snapshot.js'
import { documentsOf } from '../scripts/site/upload.js'

// ---- a PNG writer for the fixtures (RGB, filter 0)
function png(w, h, px) {
  const chunk = (t, d) => { const len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(d.length); crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(t), d])) >>> 0); return Buffer.concat([len, Buffer.from(t), d, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) px.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const GLYPH = Object.fromEntries(Object.entries(GLYPHS).map(([g, c]) => [c, g.split('|')]))

/** A one-year chart in StockCharts' layout. `value(i)` gives trading day i's reading; `labels` the axis values to print. */
function chart({ last = '2026-11-30', value = (i) => 12 * Math.sin(i / 9) - 3, A = 49.5, B = -0.185, pitch = 2.52, labels = [25, 20, 15, 10, 5, 0, -5, -10, -15, -20], skewLabel = null } = {}) {
  const w = 700, h = 530, px = Buffer.alloc(w * h * 3, 255), set = (x, y, c) => { const o = (y * w + x) * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2] }
  const FRAME = [192, 192, 192], top = 125, bottom = 403, left = 16, right = 656
  for (const y of [28, top, bottom, 417, 514]) for (let x = 0; x < w; x++) set(x, y, FRAME)
  for (let y = top; y <= bottom; y++) { set(left, y, FRAME); set(right, y, FRAME) }
  const cal = tradingDays('2025-01-01', last), n = 251, days = cal.slice(-n), x0 = right - 6 - pitch * (n - 1), X = (i) => x0 + pitch * i
  // month gridlines on each month's first trading day, the year line darker
  days.forEach((d, i) => { if (i && d.slice(0, 7) !== days[i - 1].slice(0, 7)) for (let y = top + 1; y < bottom; y++) set(Math.round(X(i)), y, d.slice(5, 7) === '01' ? [208, 208, 208] : [232, 232, 232]) })
  // the axis: a tick and its label at each value's row
  for (const v of labels) {
    const row = Math.round((v - A) / B) + (v === skewLabel ? 3 : 0)
    set(right + 1, row, FRAME); set(right + 2, row, FRAME)
    let x = right + 5
    for (const ch of (v.toFixed(1)).replace('.0', '.0')) { const g = GLYPH[ch]; g.forEach((r, k) => [...r].forEach((c, j) => { if (c === '#') set(x + j, row - 4 + k, [0, 0, 0]) })); x += g[0].length + 1 }
  }
  // one dash a day, 2 or 3 px wide, black when up and red when down
  const truth = {}
  days.forEach((d, i) => {
    const v = value(i), y = Math.round((v - A) / B), c = i && v < value(i - 1) ? [208, 0, 48] : [0, 0, 0], xa = Math.floor(X(i) - 0.75), xb = Math.min(xa + 2, Math.floor(X(i + 1) - 0.75) - 1) // 2 or 3 px, never touching the next day's
    for (let x = xa; x <= xb; x++) set(x, y, c)
    truth[d] = +(A + B * y).toFixed(2)
  })
  return { buf: png(w, h, px), truth, days }
}

test('NYSE trading days by rule match the Nasdaq days TradingView counted, 2016 to 2026', () => {
  const tv = Object.keys(JSON.parse(fs.readFileSync(new URL('../scripts/site/data/breadth.json', import.meta.url), 'utf8')).days)
  // TradingView's counts also carry three 2025 holidays the exchange was closed on (Memorial Day, Juneteenth, 4 July)
  assert.deepEqual(tradingDays(tv[0], tv.at(-1)), tv.filter((d) => !['2025-05-26', '2025-06-19', '2025-07-04'].includes(d)))
  assert.deepEqual(tradingDays('2026-11-26', '2026-11-30'), ['2026-11-27', '2026-11-30']) // Thanksgiving, a weekend
})

test('the PNG decoder reads back what was written', () => {
  const px = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]), img = decodePng(png(2, 2, px))
  assert.equal(img.w, 2); assert.deepEqual([...img.px], [...px])
})

test('the digitizer scales from the printed axis labels and dates each dash from the month gridlines', () => {
  const { buf, truth, days } = chart(), c = readChart(decodePng(buf))
  assert.equal(c.scale.labels.length, 10)
  assert.ok(Math.abs(c.scale.b + 0.185) < 0.002 && Math.abs(c.scale.a - 49.5) < 0.3, JSON.stringify(c.scale))
  const d = dateDashes(c, days.at(-1))
  assert.ok(Math.abs(d.pitch - 2.52) < 0.02, String(d.pitch))
  assert.equal(d.days.length, days.length)
  for (const [day, v] of d.days) assert.ok(Math.abs(v - truth[day]) <= 0.3, `${day}: ${v} against ${truth[day]}`)
  assert.equal(d.days.at(-1)[0], '2026-11-30')
  // a header date one trading day off moves every gridline by a day's width: refused
  assert.throws(() => dateDashes(c, '2026-11-27'), /gridlines do not sit/)
  assert.throws(() => dateDashes(c, '2026-11-29'), /not an NYSE trading day/)
})

test('a chart whose labels are not on one straight scale, or that has too few, is refused', () => {
  assert.throws(() => readChart(decodePng(chart({ skewLabel: 10 }).buf)), /not on one straight scale/)
  assert.throws(() => readChart(decodePng(chart({ labels: [0, 10] }).buf)), /only 2 axis labels/)
})

test('a header reading is checked against the image, the calendar and the saved readings', () => {
  const { buf, days } = chart(), dated = dateDashes(readChart(decodePng(buf)), days.at(-1)), lastV = dated.days.at(-1)[1]
  const r = { date: '2026-11-30', close: lastV + 0.4, ma50: -1.3, ma200: -1.3, macd: -3.6, signal: -2.7, hist: -0.9, rsi: 23 }
  const saved = { '2026-11-27': { v: dated.days.at(-2)[1], s: 'h' } }
  assert.deepEqual(checkReading(r, dated, saved), [])
  assert.match(checkReading({ ...r, close: lastV + 1.5 }, dated, saved).join(), /more than 1 point apart/)
  assert.match(checkReading({ ...r, rsi: undefined }, dated, saved).join(), /rsi is missing/)
  assert.match(checkReading({ ...r, date: '2026-11-29' }, dated, saved).join(), /not an NYSE trading day/)
  assert.match(checkReading(r, dated, { '2026-11-30': { v: lastV, s: 'h' } }).join(), /not newer than the last header reading/)
  assert.match(checkReading(r, dated, { '2026-11-27': { v: dated.days.at(-2)[1] + 3, s: 'h' } }).join(), /on 2026-11-27 the image reads/)
  // the day's update: the header for the day, the last 60 days digitized, an older header untouched
  const next = dayUpdate(r, dated, { ...saved, '2026-01-02': { v: 1, s: 'd10' } })
  assert.equal(next['2026-11-30'].s, 'h'); assert.equal(next['2026-11-30'].v, r.close); assert.equal(next['2026-11-30'].rsi, 23)
  assert.equal(next['2026-11-27'].s, 'h'); assert.equal(next['2026-01-02'].s, 'd10')
  assert.equal(Object.values(next).filter((x) => x.s === 'd1').length, dated.days.slice(-60).length - 2)
})

test('merging: a finer source replaces a coarser one, nothing replaces a header reading, a new header does', () => {
  const old = { a: { v: 1, s: 'd10' }, b: { v: 2, s: 'd1' }, c: { v: 3, s: 'h' }, d: { v: 4, s: 'd1' } }
  const m = mergeSeries(old, { a: { v: 1.5, s: 'd1' }, b: { v: 9, s: 'd10' }, c: { v: 9, s: 'd1' }, d: { v: 4.2, s: 'd1' }, e: { v: 5, s: 'd10' } })
  assert.deepEqual(Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x.v])), { a: 1.5, b: 2, c: 3, d: 4.2, e: 5 })
  assert.equal(mergeSeries(old, { c: { v: 3.1, s: 'h' } }).c.v, 3.1)
  // year documents and back
  const rows = { '2025-12-31': { v: 1, s: 'd1' }, '2026-01-02': { v: 2, s: 'h' } }, docs = toDocs(rows)
  assert.deepEqual(Object.keys(docs), ['y2025', 'y2026'])
  assert.deepEqual(fromStore({ 'azpring/y2026': docs.y2026, 'azpring/y2025': docs.y2025, 'azpring/meta': { x: 1 } }), rows)
})

test('the ten-year columns become days, the red 200-day line dropped from a column', () => {
  const days = tradingDays('2017-01-03', '2018-03-01'), cols = days.map((d, i) => ({ x: 34 + i, date: d, vals: i % 7 === 3 ? [] : [10 * Math.sin(i / 20), 0.1] }))
  const out = fromColumns(cols, days)
  assert.equal(Object.keys(out).length, days.length) // a day with an empty column takes its neighbours' mean
  assert.ok(Math.abs(out[days[260]] - 10 * Math.sin(260 / 20)) < 0.01) // after 200 days the line near 0 is dropped
})

test('the panel: today against its averages, the owner\'s lines (-10 a bottom zone, -30 a strong bottom) and the year\'s low', () => {
  const days = tradingDays('2025-01-02', '2026-11-30'), rows = {}
  days.forEach((d, i) => { if (i % 13 !== 5 || d === '2025-03-03') rows[d] = { v: d === '2026-04-01' ? -24 : d === '2025-03-03' ? -35 : 5 * Math.sin(i / 10), s: i > days.length - 250 ? 'd1' : 'd10' } })
  rows['2026-11-30'] = { v: -11.5, s: 'h', ma50: -1.33, ma200: -1.3 }
  const p = pringPanel(rows)
  assert.equal(p.last, -11.5); assert.equal(p.ma50, -1.33); assert.equal(p.maSrc, 'h')
  assert.deepEqual(p.line, [-10, -30])
  assert.equal(p.lastStrong, '2025-03-03'); assert.equal(p.lastZone, '2026-11-30'); assert.equal(p.since, 0) // under -10 today
  assert.deepEqual(p.low, ['2026-04-01', -24]) // the -35 is older than 12 months
  assert.deepEqual(p.strongYears, ['2025']); assert.deepEqual(p.zoneYears, ['2025', '2026'])
  delete rows['2025-03-03']; rows['2026-11-30'].v = -8
  const q = pringPanel(rows)
  assert.equal(q.lastStrong, null); assert.equal(q.lastZone, '2026-04-01')
  assert.equal(q.since, Object.keys(rows).filter((d) => rows[d].v != null).length - 1 - Object.keys(rows).indexOf('2026-04-01'))
  rows['2026-11-30'].v = -11.5
  assert.equal(p.p.at(-1)[4], 1); assert.ok(p.p.at(-1)[2] != null && p.p.at(-1)[3] != null)
  assert.match(pringPanel({}).none, /Fewer than 250/)
  // into the snapshot's market part and the uploaded list document
  const snap = buildSnapshot({ stocks: [{ sym: 'NASDAQ:TEST', market: 'us', q: { close: 10 }, fair: null }], pring: { rows, meta: { d10err: { n: 5, median: 0.8, p90: 3, max: 7 } } } }, Date.UTC(2026, 11, 1))
  assert.equal(snap.pring.last, -11.5); assert.equal(snap.pring.err.median, 0.8)
  assert.equal(JSON.parse(Object.fromEntries(documentsOf(snap))['site/market'].json).pring.to, '2026-11-30') // its own document since 2026-12-08 (plan A4d)
})

test('backfill: a missed past day takes an exact reading, guarded', async () => {
  const { checkBackfill } = await import('../scripts/site/pring.js')
  const saved = { '2026-11-25': { v: -8.4, s: 'd1' }, '2026-11-27': { v: -9.1, s: 'hv' }, '2026-11-30': { v: -11.5, s: 'h' } }
  assert.deepEqual(checkBackfill('2026-11-25', -8.2, saved), [])
  assert.match(checkBackfill('2026-11-25', -10, saved).join(), /more than 1 point/)
  assert.match(checkBackfill('2026-11-27', -9.1, saved).join(), /already has an exact reading/)
  assert.match(checkBackfill('2026-11-26', -9, saved).join(), /not an NYSE trading day/) // Thanksgiving
  assert.match(checkBackfill('2026-12-01', -9, saved).join(), /use add/)
  // a later one-year image never overwrites the exact reading; a header reading does
  const m = mergeSeries(saved, { '2026-11-27': { v: -7, s: 'd1' } })
  assert.equal(m['2026-11-27'].s, 'hv')
  assert.equal(mergeSeries(saved, { '2026-11-27': { v: -9.0, s: 'h' } })['2026-11-27'].s, 'h')
})

// ---- StockCharts' Nasdaq Record High Percent ($RHCOMPQ), the same reader and rules (series=rhcompq)
test('$RHCOMPQ: a 0-100 chart in the same layout is read, its header checked with the previous close, its lines warned', async () => {
  const { SERIES, crossedUnder } = await import('../scripts/site/pring.js')
  const S = SERIES.rhcompq, value = (i) => 40 + 35 * Math.sin(i / 15) // 5 to 75; the legend's corner (over 90) is left empty
  const { buf, truth, days } = chart({ value, A: 158, B: -0.4, labels: [90, 80, 70, 50, 30, 20, 10, 0] }) // 4 and 6 are not in the font: 40 and 60 left out
  const dated = dateDashes(readChart(decodePng(buf)), days.at(-1))
  assert.equal(dated.days.length, days.length)
  for (const [d, v] of dated.days) assert.ok(Math.abs(v - truth[d]) <= 0.4, `${d}: ${v} against ${truth[d]}`)
  const [pd, pv] = dated.days.at(-2), lastV = dated.days.at(-1)[1]
  const r = { date: '2026-11-30', close: lastV + 0.3, prev: pv - 0.2, ema20: 30 }
  assert.deepEqual(checkReading(r, dated, {}, S.fields), [])
  assert.match(checkReading({ ...r, ema20: undefined }, dated, {}, S.fields).join(), /ema20 is missing/)
  assert.match(checkReading({ ...r, prev: pv + 2 }, dated, {}, S.fields).join(), new RegExp(`dash for ${pd} reads .* previous close`))
  assert.match(checkReading(r, dated, { [pd]: { v: pv + 0.5, s: 'hv' } }, S.fields).join(), /not the saved exact reading/)
  assert.deepEqual(checkReading(r, dated, { [pd]: { v: r.prev, s: 'h' } }, S.fields), [])
  // the first reading keeps the whole image; the header's figures are saved with the day
  const next = dayUpdate(r, dated, {}, Infinity, S.fields)
  assert.equal(Object.keys(next).length, days.length)
  assert.deepEqual(next['2026-11-30'], { v: r.close, s: 'h', prev: r.prev, ema20: 30 })
  // the owner's lines: under 20 heavy selling, under 5
  assert.deepEqual(S.lines, [20, 5])
  assert.deepEqual(crossedUnder({ '2026-11-27': { v: 22, s: 'd1' } }, '2026-11-30', 4, S.lines), [20, 5]) // across Thanksgiving's weekend
  assert.deepEqual(crossedUnder({ '2026-11-27': { v: 19, s: 'h' } }, '2026-11-30', 18, S.lines), [])
  assert.deepEqual(crossedUnder({}, '2026-11-30', 1, S.lines), [])
  // its year documents are told apart from Pring's
  assert.deepEqual(fromStore({ 'azrhcompq/y2026': { rows: { a: 1 } }, 'azpring/y2026': { rows: { b: 2 } } }, 'azrhcompq'), { a: 1 })
})

// (its command-line test of `add <png> …` was replaced on 2026-12-06, POST-HOC: `add` takes no image; see below)

test('$RHCOMPQ on the Market page: StockCharts\' series replaces the TradingView counts once 30 days are saved', async () => {
  const { rhPanel } = await import('../scripts/site/breadth.js')
  const days = tradingDays('2026-01-02', '2026-11-30'), rows = Object.fromEntries(days.map((d, i) => [d, { v: i % 50 === 7 ? 2 : 30 + (i % 20), s: 'd1' }]))
  rows['2026-11-30'] = { v: 2.88, s: 'h', prev: 3.1, ema20: 12 }; rows['2026-11-27'].s = 'hv'
  const p = rhPanel(rows)
  assert.equal(p.sc, true); assert.equal(p.last, 2.88); assert.equal(p.headerAt, '2026-11-30'); assert.equal(p.ema20, 12)
  assert.deepEqual(p.p.at(-1), ['2026-11-30', 2.88, 1]); assert.equal(p.p.at(-2)[2], 1); assert.equal(p.p[0][2], 2)
  assert.equal(p.line, 20); assert.ok(p.episodes.length > 1)
  assert.match(rhPanel({}).none, /Fewer than 30/)
  const tv = { src: 'test counts', fetched: '2026-11-28', days: Object.fromEntries(days.slice(-40).map((d) => [d, [10, 40]])) }
  const stocks = [{ sym: 'NASDAQ:TEST', market: 'us', q: { close: 10 }, fair: null }]
  assert.equal(buildSnapshot({ stocks, rhcompq: { rows } }, Date.UTC(2026, 11, 1), { breadth: tv }).breadth.sc, true)
  assert.equal(buildSnapshot({ stocks, rhcompq: { rows: { '2026-11-30': rows['2026-11-30'] } } }, Date.UTC(2026, 11, 1), { breadth: tv }).breadth.src, 'test counts')
})

// ---- POST-HOC 2026-12-06: the header reading saved without the image (progress/PRING-DAILY.md, "Why no image").
// Evidence: 3 of 4 images from the owner's Mac arrived broken (CRC, re-encoded to 64 colours); the one valid image, filed
// under 3 Dec, was 2 Dec's chart (Chrome's cache: its header reads 2-Dec-2026 and its last dash sits on 2 Dec); the real
// $RHCOMPQ chart is a log-scale line the reader cannot scale; and StockCharts revises each $RHCOMPQ day once, at the next
// day's update (1 Dec printed 32.93, then 36.96 in 2 Dec's header; the EMA(20)s of 1, 2 and 3 Dec follow only with the
// revision). A reading is now tied to the saved day before by exact arithmetic instead. Synthetic figures only.
test('POST-HOC 2026-12-06 Pring: a header reading is saved when it follows the day before exactly', async () => {
  const { checkHeader, headerUpdate } = await import('../scripts/site/pring.js')
  const saved = { '2026-11-27': { v: -4.1, s: 'hv' }, '2026-11-30': { v: -5.2, s: 'h', ma50: 1, ma200: 1, macd: -2, signal: -1, hist: -1, rsi: 30 } }
  // signal = -1 + 0.2 * (-2.5 + 1) = -1.3; hist = macd - signal
  const r = { date: '2026-12-01', close: -6, ma50: 0.9, ma200: 1, macd: -2.5, signal: -1.3, hist: -1.2, rsi: 28, sc3Last: -6 }
  assert.deepEqual(checkHeader(r, saved), [])
  const next = headerUpdate(r, saved)
  assert.deepEqual(next['2026-12-01'], { v: -6, s: 'h', ma50: 0.9, ma200: 1, macd: -2.5, signal: -1.3, hist: -1.2, rsi: 28 })
  // yesterday's figures filed under today: the signal does not move as the MACD says
  assert.match(checkHeader({ ...saved['2026-11-30'], close: -5.2, date: '2026-12-01', sc3Last: -5.2 }, saved).join(), /signal -1 does not follow 2026-11-30/)
  assert.match(checkHeader({ ...r, hist: -1 }, saved).join(), /hist -1 is not macd − signal/)
  assert.match(checkHeader({ ...r, sc3Last: -6.1 }, saved).join(), /SC3's Last -6.1 is not the header's close -6/)
  assert.match(checkHeader({ ...r, rsi: undefined }, saved).join(), /rsi is missing/)
  assert.match(checkHeader({ ...r, date: '2026-11-30' }, saved).join(), /not newer than the newest exact reading/)
  assert.match(checkHeader({ ...r, date: '2026-11-26' }, saved).join(), /not an NYSE trading day/)
  // a signal that barely moves cannot tell today from yesterday: then the header's change must tie it
  const flat = { '2026-11-30': { ...saved['2026-11-30'], macd: -1, signal: -1, hist: 0 } }, f = { ...r, macd: -1.05, signal: -1.01, hist: -0.04 }
  assert.match(checkHeader(f, flat).join(), /nothing ties this reading to 2026-11-30/)
  assert.deepEqual(checkHeader({ ...f, chg: -0.8 }, flat), []) // -6 - (-0.8) = -5.2, the saved close
  // after a missed day (read back as 'hv', no signal) the header's change ties it, and a wrong one is refused
  const gap = { '2026-11-30': { v: -5.2, s: 'hv' } }
  assert.match(checkHeader(r, gap).join(), /nothing ties/)
  assert.deepEqual(checkHeader({ ...r, chg: -0.8 }, gap), [])
  assert.match(checkHeader({ ...r, chg: -0.5 }, gap).join(), /previous close -5.5 is not the saved exact reading of 2026-11-30 \(-5.2\)/)
})

test('POST-HOC 2026-12-06 $RHCOMPQ: the day before takes its revised close from the header, tied by the EMA(20)', async () => {
  const { checkHeader, headerUpdate, mergeSeries } = await import('../scripts/site/pring.js')
  const k = 2 / 21, saved = { '2026-11-27': { v: 30, s: 'hv' }, '2026-11-30': { v: 20, s: 'hp', prev: 30, ema20: 25 } }
  // 30 Nov first printed 20, revised to 24; its EMA becomes 25 + k*4; 1 Dec closes at 40
  const pe = 25 + k * 4, ema20 = +(pe + k * (40 - pe)).toFixed(2), r = { date: '2026-12-01', close: 40, prev: 24, ema20, chg: 16 }
  assert.deepEqual(checkHeader(r, saved, 'rhcompq'), [])
  const next = headerUpdate(r, saved, 'rhcompq')
  assert.deepEqual(next['2026-11-30'], { v: 24, s: 'h', first: 20 })
  assert.deepEqual(next['2026-12-01'], { v: 40, s: 'hp', prev: 24, ema20 })
  // the day before read as today (off by one), or a wrong previous close: the EMA does not follow
  assert.match(checkHeader({ ...r, close: 24, prev: 30, chg: -6 }, saved, 'rhcompq').join(), /ema20 .* does not follow 2026-11-30/)
  assert.match(checkHeader({ ...r, prev: 28, chg: 12 }, saved, 'rhcompq').join(), /does not follow/)
  assert.match(checkHeader({ ...r, chg: 15 }, saved, 'rhcompq').join(), /close 40 − change 15 is not the previous close 24/)
  // a settled day (read back by pointing) is not revised: the previous close must match it within 0.1
  const hv = { '2026-11-30': { v: 24.05, s: 'hv' } }
  assert.deepEqual(checkHeader(r, hv, 'rhcompq'), [])
  assert.match(checkHeader({ ...r, prev: 24.3, chg: 15.7 }, hv, 'rhcompq').join(), /not the saved exact reading of 2026-11-30/)
  assert.match(checkHeader(r, {}, 'rhcompq').join(), /nothing ties this reading to 2026-11-30/)
  // a first print is replaced by a later exact reading of the day, never by a digitized one
  assert.equal(mergeSeries(saved, { '2026-11-30': { v: 23, s: 'd1' } })['2026-11-30'].s, 'hp')
  assert.equal(mergeSeries(saved, { '2026-11-30': { v: 24, s: 'hv' } })['2026-11-30'].v, 24)
})

test('POST-HOC 2026-12-06 backfill: missed days before the day being read are taken first; a first print is re-read', async () => {
  const { checkBackfill } = await import('../scripts/site/pring.js')
  const saved = { '2026-11-30': { v: -5, s: 'h' }, '2026-12-03': { v: 20, s: 'hp' } }
  assert.match(checkBackfill('2026-12-02', -6, { '2026-11-30': saved['2026-11-30'] }).join(), /use add/)
  assert.deepEqual(checkBackfill('2026-12-02', -6, { '2026-11-30': saved['2026-11-30'] }, '2026-12-07'), [])
  assert.match(checkBackfill('2026-12-07', -6, saved, '2026-12-07').join(), /use add/)
  assert.deepEqual(checkBackfill('2026-12-03', 22, saved, '2026-12-07'), []) // a first print ('hp') is re-read as 'hv' once settled
})

test('POST-HOC 2026-12-06 from the command line: add takes no image; backfill takes before=', async () => {
  const { execFileSync, spawnSync } = await import('node:child_process'), os = await import('node:os'), path = await import('node:path')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pringh-')), cli = new URL('../scripts/site/pring.js', import.meta.url).pathname, run = (...a) => execFileSync('node', [cli, ...a], { encoding: 'utf8' })
  const copy = (from, coll) => { fs.mkdirSync(`${dir}/sdb/${coll}`, { recursive: true }); for (const f of fs.readdirSync(from)) fs.copyFileSync(`${from}/${f}`, `${dir}/sdb/${coll}/${f}`) }
  // $RHCOMPQ from nothing: the missed days, then the header
  for (const [d, v] of [['2026-11-25', 9], ['2026-11-27', 30]]) { run('backfill', `${dir}/sdb`, `${dir}/o`, 'series=rhcompq', `date=${d}`, `close=${v}`, 'before=2026-11-30'); copy(`${dir}/o`, 'azrhcompq') }
  const bad = spawnSync('node', [cli, 'add', `${dir}/sdb`, `${dir}/o`, 'series=rhcompq', 'date=2026-11-30', 'close=19', 'prev=31', 'ema20=25'], { encoding: 'utf8' })
  assert.equal(bad.status, 1); assert.match(bad.stderr, /REFUSED[\s\S]*previous close 31 is not the saved exact reading of 2026-11-27/)
  const ok = run('add', `${dir}/sdb`, `${dir}/o`, 'series=rhcompq', 'date=2026-11-30', 'close=19', 'prev=30', 'ema20=25', 'chg=-11')
  assert.match(ok, /PUSH: \$RHCOMPQ went under 20 on 2026-11-30/); assert.match(ok, /collection azrhcompq: .*y2026\.json -> y2026/)
  assert.deepEqual(JSON.parse(fs.readFileSync(`${dir}/o/y2026.json`, 'utf8')).rows['2026-11-30'], { v: 19, s: 'hp', prev: 30, ema20: 25 })
  // Pring: a header with its change after a missed day
  fs.mkdirSync(`${dir}/sdb/azpring`, { recursive: true }); fs.writeFileSync(`${dir}/sdb/azpring/y2026.json`, JSON.stringify({ rows: { '2026-11-27': { v: -9.5, s: 'hv' } } }))
  const p = run('add', `${dir}/sdb`, `${dir}/p`, 'date=2026-11-30', 'close=-10.5', 'chg=-1', 'sc3Last=-10.5', 'ma50=1', 'ma200=1', 'macd=-2', 'signal=-1', 'hist=-1', 'rsi=25')
  assert.match(p, /PUSH: Pring went under -10 on 2026-11-30 \(-10.5\)/)
  assert.equal(JSON.parse(fs.readFileSync(`${dir}/p/y2026.json`, 'utf8')).rows['2026-11-30'].s, 'h')
  fs.rmSync(dir, { recursive: true })
})

test('POST-HOC 2026-12-06 $RHCOMPQ on the Market page: a first print is exact and carries the EMA(20)', async () => {
  const { rhPanel } = await import('../scripts/site/breadth.js')
  const days = tradingDays('2026-10-01', '2026-11-30'), rows = Object.fromEntries(days.map((d) => [d, { v: 30, s: 'hv' }]))
  rows['2026-11-27'] = { v: 31, s: 'h', first: 29 }; rows['2026-11-30'] = { v: 12, s: 'hp', prev: 31, ema20: 22 }
  const p = rhPanel(rows)
  assert.equal(p.headerAt, '2026-11-30'); assert.equal(p.ema20, 22); assert.deepEqual(p.p.at(-1), ['2026-11-30', 12, 1])
})
