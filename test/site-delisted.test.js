// scripts/site/delisted.js: the rules on hand-made submissions records, and the 8-K readers on excerpts of two public
// 8-Ks (Roku, Inc., 6 Nov 2026; Indivior Pharmaceuticals, Inc. renamed Supernus, Inc., 2 Nov 2026; text as on sec.gov).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slim, plain, defined, acquirerOf, partnerOf, termsOf, exchangeSym, eventOf, sentence, swapList } from '../scripts/site/delisted.js'

const ROKU = plain(`<p>Introductory Note</p><p>This Current Report on Form 8-K is being filed by Roku, Inc. (&#8220;<b>Roku</b>&#8221; or the &#8220;<b>Company</b>&#8221;) in connection with the completion on November 6, 2026 (the &#8220;<b>Closing Date</b>&#8221;), of the previously announced acquisition of Roku by Fox Corporation (&#8220;<b>FOX</b>&#8221;), pursuant to the Agreement and Plan of Merger, dated as of June 14, 2026.</p>
<p>Item 2.01 Completion of Acquisition or Disposition of Assets.</p><p>Merger Consideration</p><p>Pursuant to the terms of the Merger Agreement, at the effective time of the First Merger, each share of Class A common stock, par value $0.0001 per share, of the Company issued and outstanding as of immediately prior to the Effective Time was converted into the right to receive (i) 0.9799 (the &#8220;Exchange Ratio&#8221;) of a share of Class A common stock, par value $0.01 per share, of FOX (the &#8220;FOX Class A Common Stock&#8221;), together with cash in lieu of fractional shares of FOX Class A Common Stock in accordance with the Merger Agreement, without interest, and (ii) $95.30 in cash, without interest (the &#8220;Per Share Cash Amount&#8221;), subject to applicable withholding taxes. No fractional shares of FOX Class A Common Stock are being issued in the Mergers.</p>`)
const INDV = plain(`Introductory Note Effective at 8:18 a.m. Eastern Time on November 2, 2026 (the " Effective Time "), Indivior Pharmaceuticals, Inc., a Delaware corporation (" Indivior ") and Supernus Pharmaceuticals, Inc., a Delaware corporation (" Supernus ") completed the previously announced business combination. In connection with, and immediately upon completion of, the Merger, Indivior was renamed Supernus, Inc. Item 2.01 Completion of Acquisition or Disposition of Assets. Subject to the terms and conditions of the Merger Agreement, at the Effective Time, and as a result of the Merger, each share of common stock of Supernus, par value $0.001 per share, issued and outstanding immediately prior to the Effective Time (other than Excluded Shares, as defined in the Merger Agreement) was converted into the right to receive 1.5401 shares of Indivior common stock, par value $0.001 per share (such ratio, the " Exchange Ratio " and such shares, following the name change described in Item 5.03 below, " Indivior Shares "). No fractional shares were issued in the Merger.`)

test('the 8-K readers: the acquirer, the other company of a merger and the terms, from the filing\'s own words', () => {
  assert.equal(acquirerOf(ROKU), 'Fox Corporation')
  assert.equal(defined(ROKU, 'FOX'), 'Fox Corporation')
  assert.deepEqual(partnerOf(INDV), { short: 'Supernus', name: 'Supernus Pharmaceuticals, Inc.' })
  const r = termsOf(ROKU), i = termsOf(INDV)
  assert.equal(r.cash, 95.3); assert.equal(r.ratio, 0.9799); assert.match(r.quote, /^converted into the right to receive \(i\) 0\.9799/); assert.match(r.quote, /withholding taxes\.$/)
  assert.equal(i.cash, null); assert.equal(i.ratio, 1.5401)
  // a wholly-owned-subsidiary sentence with a defined short name; an all-cash deal; nothing to read
  const t = plain('Pursuant to the Merger Agreement, Acme Widgets, Inc., a Delaware corporation (the "Parent"), completed the merger, and the Company became a wholly owned subsidiary of Parent. Each share was converted into the right to receive an amount in cash equal to $1,250.00 per share. Other text.')
  assert.equal(acquirerOf(t), 'Acme Widgets, Inc.')
  assert.deepEqual(termsOf(t), { cash: 1250, ratio: null, quote: 'converted into the right to receive an amount in cash equal to $1,250.00 per share.' })
  assert.equal(termsOf('each share was converted into the right to receive 988 shares of Newco common stock.').ratio, null) // p3
  assert.equal(termsOf('No terms here.'), null); assert.equal(acquirerOf('No acquirer here.'), null); assert.equal(partnerOf('Nothing.'), null)
})

const sub = (over = {}) => ({ cik: '1', name: 'Testco, Inc.', tickers: ['TSTC'], exchanges: ['Nasdaq'], formerNames: [], entityType: 'operating', rep: '10-Q 2026-08-01', f: [], ...over })
const k8 = (d, it, r = d) => ({ f: '8-K', d, r, it, acc: '0000000001-26-000001', doc: 'x8k.htm' })
const today = '2026-12-01'

test('R3 to R6: acquired, renamed, delisted, unknown and the cases left for a look', () => {
  // R3: 2.01 with 3.01, gone from the ticker list -> acquired, dated at the event; still on the list it is only looked at (p1, p2)
  const acq = sub({ f: [k8('2026-11-06', '1.02,2.01,3.01,5.01,9.01', '2026-11-05'), { f: '25-NSE', d: '2026-11-06' }, { f: '15-12G', d: '2026-11-16' }].map((x) => ({ r: null, it: '', ...x })) })
  const e = eventOf('TSTC', acq, false, today)
  assert.equal(e.kind, 'acquired'); assert.equal(e.date, '2026-11-05'); assert.deepEqual(e.forms.map((y) => y.form), ['25-NSE', '15-12G'])
  assert.equal(eventOf('TSTC', acq, true, today).kind, 'review')
  // a former blank-cheque company (5.06) is never taken over by its own shell; a reverse merger (2.01 + 5.01) that keeps trading is no news
  assert.equal(eventOf('TSTC', sub({ f: [k8('2026-11-06', '2.01,3.01,5.01,5.06'), { f: '25', d: '2026-11-06' }] }), false, today).kind, 'delisted')
  assert.equal(eventOf('TSTC', sub({ f: [k8('2026-11-06', '2.01,5.01')] }), true, today), null)
  assert.equal(eventOf('TSTC', sub({ f: [k8('2026-09-01', '2.01,3.01')] }), true, today), null) // over 60 days and still listed
  // older than 400 days: nothing
  assert.equal(eventOf('TSTC', sub({ f: [k8('2025-08-01', '2.01,3.01')] }), true, today), null)
  // R4: same company, new name and ticker; the 2.01 8-K within 10 days of the name's end is read
  const ren = sub({ name: 'Newco, Inc.', tickers: ['NEWC'], formerNames: [{ name: 'Testco, Inc.', from: '2020-01-01T05:00:00.000Z', to: '2026-11-02T05:00:00.000Z' }], f: [k8('2026-11-02', '1.01,2.01,5.03'), k8('2026-10-01', '2.01')] })
  const r = eventOf('TSTC', ren, false, today)
  assert.deepEqual([r.kind, r.date, r.was, r.now, r.successor, r.k8.d], ['renamed', '2026-11-02', 'Testco, Inc.', 'Newco, Inc.', 'NASDAQ:NEWC', '2026-11-02'])
  assert.equal(eventOf('TSTC', { ...ren, f: [] }, false, today).k8, null)
  // a new ticker over the counter is no successor; R5 then reads the Form 25
  assert.equal(eventOf('TSTC', { ...ren, exchanges: ['OTC'], f: [{ f: '25-NSE', d: '2026-10-20' }] }, false, today).kind, 'delisted')
  // R6: gone with nothing in the record; still listed with a Form 25 (a class of notes) is no news, with a Form 15 for its stock it is looked at
  assert.equal(eventOf('TSTC', sub(), false, today).kind, 'unknown')
  assert.equal(eventOf('TSTC', sub({ f: [{ f: '25-NSE', d: '2026-09-01' }, { f: '15-15D', d: '2026-09-02' }] }), true, today), null)
  assert.equal(eventOf('TSTC', sub({ f: [{ f: '15-12G', d: '2026-09-01' }] }), true, today).why, "Form 15-12G filed 2026-09-01; still on SEC's ticker list")
  assert.equal(eventOf('TSTC', sub(), true, today), null)
})

test('the sentence names who, when, what holders got and the filing; what was not read is left out', () => {
  const src = { form: '8-K', filed: '2026-11-06' }
  assert.deepEqual(sentence('ROKU', { kind: 'acquired', date: '2026-11-06', by: 'Fox Corporation', terms: { cash: 95.3, ratio: 0.9799 }, successor: 'NASDAQ:FOXA', src, forms: [] }),
    { line: 'Acquired by Fox Corporation on 6 Nov 2026 ($95.30 in cash and 0.9799 FOXA shares for each ROKU share); its shares no longer trade. Source: 8-K filed 6 Nov 2026.', short: 'No longer trades: acquired by Fox Corporation on 6 Nov 2026' })
  assert.equal(sentence('TSTC', { kind: 'acquired', date: '2026-11-06', by: null, terms: null, successor: null, src, forms: [] }).line, 'Taken over in an acquisition on 6 Nov 2026; its shares no longer trade. Source: 8-K filed 6 Nov 2026.')
  assert.deepEqual(sentence('INDV', { kind: 'renamed', date: '2026-11-02', by: 'Supernus Pharmaceuticals, Inc.', byShort: 'Supernus', now: 'Supernus, Inc.', was: 'Indivior Pharmaceuticals, Inc.', terms: { cash: null, ratio: 1.5401 }, successor: 'NASDAQ:SUPN', src: { form: '8-K', filed: '2026-11-02' }, forms: [] }),
    { line: 'Merged with Supernus Pharmaceuticals, Inc. on 2 Nov 2026 (each Supernus share became 1.5401 shares of this company) and renamed Supernus, Inc.; the company now trades as $SUPN. Source: 8-K filed 2 Nov 2026.', short: 'No longer trades as $INDV: merged with Supernus Pharmaceuticals, Inc., now $SUPN' })
  assert.equal(sentence('TSTC', { kind: 'renamed', date: '2026-11-02', by: null, now: 'NEWCO INC', was: 'TESTCO INC', successor: 'NYSE:NEWC', forms: [] }).line, "Renamed Newco Inc on 2 Nov 2026; the company now trades as $NEWC. Source: SEC's record of the company (its name Testco Inc ended 2 Nov 2026).")
  assert.equal(sentence('TSTC', { kind: 'delisted', date: '2026-10-20', forms: [{ form: '25-NSE', d: '2026-10-20' }, { form: '15-12G', d: '2026-10-30' }] }).line, "Its shares were removed from listing (Form 25-NSE filed 20 Oct 2026) and its SEC registration ended (Form 15-12G filed 30 Oct 2026). Source: SEC's record of the company.")
})

test('the successor\'s exchange, the list swap, and the extract kept of a submissions record', () => {
  assert.equal(exchangeSym({ tickers: ['FOXA', 'FOX'], exchanges: ['Nasdaq', 'Nasdaq'] }), 'NASDAQ:FOXA')
  assert.equal(exchangeSym({ tickers: ['ABC'], exchanges: ['NYSE American'] }), 'AMEX:ABC')
  assert.equal(exchangeSym({ tickers: ['ABC'], exchanges: ['OTC'] }), null)
  const rows = { 'NASDAQ:AAA': { successor: 'NASDAQ:BBB' }, 'NYSE:CCC': { successor: null }, 'NASDAQ:DDD': { successor: 'NASDAQ:EEE' } }
  assert.deepEqual(swapList(['NASDAQ:X', 'NASDAQ:AAA', 'NYSE:CCC', 'NASDAQ:DDD', 'NASDAQ:EEE'], rows), { symbols: ['NASDAQ:X', 'NASDAQ:BBB', 'NASDAQ:EEE'], changes: ['NASDAQ:AAA -> NASDAQ:BBB', 'NYSE:CCC removed', 'NASDAQ:DDD removed (NASDAQ:EEE is already on the list)'] })
  const j = { cik: 1, name: 'Testco', tickers: ['T'], exchanges: ['NYSE'], formerNames: [], filings: { recent: { form: ['8-K', '4', '25-NSE', '10-Q', '8-K'], filingDate: ['2026-11-06', '2026-11-05', '2026-11-06', '2026-10-30', '2025-01-01'], reportDate: ['2026-11-05', '', '', '2026-09-30', ''], items: ['2.01,3.01', '', '', '', '2.02'], accessionNumber: ['a', 'b', 'c', 'd', 'e'], primaryDocument: ['x.htm', 'f4.xml', 'p.xml', 'q.htm', 'y.htm'] } } }
  assert.deepEqual(slim(j, '2026-12-01'), { cik: '1', name: 'Testco', tickers: ['T'], exchanges: ['NYSE'], formerNames: [], entityType: null, rep: '10-Q 2026-10-30', f: [{ f: '8-K', d: '2026-11-06', r: '2026-11-05', it: '2.01,3.01', acc: 'a', doc: 'x.htm' }, { f: '25-NSE', d: '2026-11-06', r: null, it: '', acc: 'c', doc: 'p.xml' }] })
})

test('the snapshot: a stock still listed with an event has no Aziz Value and no signals, its reason as the note; one swapped out is kept in `gone` and uploaded', async () => {
  const { buildSnapshot, bucketOf } = await import('../scripts/site/snapshot.js')
  const { documentsOf } = await import('../scripts/site/upload.js')
  const stock = (sym, over = {}) => ({ sym, fav: false, market: 'us', hasFin: true, quoteAt: Date.UTC(2026, 10, 27), months: 60, peNow: 20, q: { description: 'Aaa Inc', close: 100, currency: 'USD', net_income_ttm: 5e9, total_revenue_ttm: 2e10, earnings_per_share_diluted_ttm: 5 },
    in: { eps: 5, rev: 2e10, ebitda: 8e9, fcf: 4e9, epsNorm: 4, g: 0.2 }, years: [], fair: { profile: 'Growth / tech', blend: 118, capped: [], values: { pe: 120, pen: 110, peg: 100, dcf: 130, ev: 125, ps: 115 } }, ...over })
  const row = (kind, successor) => ({ kind, date: '2026-11-06', by: 'Testbuyer Corporation', successor, line: 'Acquired by Testbuyer Corporation on 6 Nov 2026; its shares no longer trade. Source: 8-K filed 6 Nov 2026.', short: 'No longer trades: acquired by Testbuyer Corporation on 6 Nov 2026', src: { form: '8-K', filed: '2026-11-06', items: '2.01,3.01', url: 'https://www.sec.gov/x', acc: 'a' }, terms: { quote: 'long' }, cik: '1', forms: [] })
  const snap = buildSnapshot({ stocks: [stock('NASDAQ:AAA'), stock('NASDAQ:TGTZ', { delist: row('acquired', null) })], gone: [{ sym: 'NYSE:OLDZ', name: 'Oldz Inc', ...row('acquired', 'NASDAQ:AAA') }] }, Date.UTC(2026, 10, 29))
  const [a, t] = snap.stocks
  assert.ok(a.az > 0 && !a.dl)
  assert.deepEqual([t.az, t.note, t.sg, t.dl.line, t.dl.src.url], [null, 'No longer trades: acquired by Testbuyer Corporation on 6 Nov 2026', {}, row().line, 'https://www.sec.gov/x'])
  assert.equal(snap.details[bucketOf('NASDAQ:TGTZ')]['NASDAQ:TGTZ'].dl.kind, 'acquired')
  assert.deepEqual(snap.gone, [{ sym: 'NYSE:OLDZ', s: 'OLDZ', x: 'NYSE', m: 'us', n: 'Oldz Inc', note: row().short, dl: { kind: 'acquired', date: '2026-11-06', by: 'Testbuyer Corporation', line: row().line, short: row().short, successor: 'NASDAQ:AAA', src: { form: '8-K', filed: '2026-11-06', items: '2.01,3.01', url: 'https://www.sec.gov/x' } } }])
  assert.equal(JSON.parse(documentsOf(snap)[0][1].json).gone.length, 1)
  assert.ok(!('gone' in JSON.parse(documentsOf(buildSnapshot({ stocks: [stock('NASDAQ:AAA')] }, Date.UTC(2026, 10, 29)))[0][1].json)))
})

// R10, R11 (POST-HOC 2026-12-01): synthetic records shaped like General Motors' move from the NYSE to Nasdaq and
// Datavault AI's suspension by Nasdaq (item 3.01 texts shortened from their 8-Ks of 27 Oct and 13 Nov 2026).
test('R10 a move between exchanges swaps the prefix and keeps the stock; R11 over the counter keeps it with its reason', async () => {
  const { item301, moveDate, otcOf } = await import('../scripts/site/delisted.js')
  const GM8K = plain('Item 3.01. Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Standard; Transfer of Listing. On October 26, 2026, the Board authorized the Company to voluntarily withdraw the listing of its Common Stock from the New York Stock Exchange ("NYSE") and transfer the listing of the Common Stock to the Nasdaq Global Select Market. The Company expects the Common Stock to begin trading on Nasdaq on November 17, 2026. Item 5.03. Amendments to Articles of Incorporation or Bylaws. On October 26, 2026, ...')
  const DV8K = plain('Item 3.01 Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Standard; Transfer of Listing. On November 10, 2026, the Company received a letter from Nasdaq notifying it that its common stock was subject to delisting due to non-compliance with the $1.00 bid price requirement, unless the Company timely requests a hearing. Nasdaq will suspend trading in the Company\'s securities on Nasdaq effective with the open of the market on November 17, 2026. The Company plans to timely request a hearing before the Panel. Item 8.01. Other Events.')
  assert.equal(moveDate(item301(GM8K)), '2026-11-17'); assert.ok(!/Item 5\.03/.test(item301(GM8K)))
  assert.deepEqual(otcOf(item301(DV8K)), { why: "it failed the exchange's minimum bid price rule", suspended: '2026-11-17', hearing: true })
  assert.equal(otcOf('').why, null); assert.equal(otcOf('the Company decided to voluntarily delist').why, 'a voluntary withdrawal')
  // R10: same CIK, still on SEC's ticker list, SEC's record puts the ticker on Nasdaq; the list says NYSE
  const gm = sub({ tickers: ['TSTC'], exchanges: ['Nasdaq'], f: [{ ...k8('2026-10-27', '3.01,5.03,7.01,9.01', '2026-10-26') }, { f: '25', d: '2026-11-16', r: null, it: '' }] })
  const m = eventOf('TSTC', gm, true, today, 'NYSE')
  assert.deepEqual([m.kind, m.from, m.to, m.fam, m.date, m.k8.d], ['moved', 'NYSE', 'NASDAQ', false, '2026-11-16', '2026-10-27'])
  assert.equal(eventOf('TSTC', gm, true, today, 'NASDAQ'), null) // already on the right exchange
  assert.equal(eventOf('TSTC', { ...gm, f: [] }, true, today, 'NYSE').k8, null) // SEC's exchange alone is enough outside the NYSE family
  // AMEX and NYSE: SEC writing "NYSE" for an AMEX stock is no move; with an item-3.01 8-K it is kept for the text check
  assert.equal(eventOf('TSTC', sub({ exchanges: ['NYSE'] }), true, today, 'AMEX'), null)
  assert.equal(eventOf('TSTC', sub({ exchanges: ['NYSE'], f: [{ f: '25', d: '2026-11-16', r: null, it: '' }] }), true, today, 'AMEX'), null)
  assert.equal(eventOf('TSTC', sub({ exchanges: ['NYSE'], f: [k8('2026-10-27', '3.01')] }), true, today, 'AMEX').fam, true)
  assert.equal(eventOf('TSTC', sub({ exchanges: ['NYSE American'] }), true, today, 'AMEX'), null)
  // a ticker with a class letter: TradingView's "." is SEC's "-"
  assert.equal(eventOf('TST.B', sub({ tickers: ['TST-B'], exchanges: ['Nasdaq'] }), true, today, 'NYSE').kind, 'moved')
  const line = sentence('GM', { kind: 'moved', from: 'NYSE', to: 'NASDAQ', date: '2026-11-17', src: { form: '8-K', filed: '2026-10-27' } })
  assert.deepEqual(line, { line: 'Moved its listing from the NYSE to Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026).', short: 'Moved from the NYSE to Nasdaq on 17 Nov 2026' })
  assert.equal(sentence('GM', { kind: 'moved', from: 'AMEX', to: 'NYSE', date: null }).line, "Moved its listing from NYSE American to the NYSE (SEC's record of the company).")
  // R11: SEC's record puts the ticker over the counter
  const dv = sub({ exchanges: ['OTC'], f: [k8('2026-11-13', '3.01,8.01,9.01', '2026-11-10'), k8('2026-08-25', '3.01')] })
  const o = eventOf('TSTC', dv, true, today, 'NASDAQ')
  assert.deepEqual([o.kind, o.from, o.k8.d, o.date], ['otc', 'NASDAQ', '2026-11-13', '2026-11-10'])
  assert.equal(eventOf('TSTC', dv, true, today, 'OTC'), null) // already listed as over the counter
  assert.deepEqual(sentence('DVLT', { kind: 'otc', from: 'NASDAQ', date: '2026-11-10', otc: otcOf(item301(DV8K)), src: { form: '8-K', filed: '2026-11-13' }, forms: [] }),
    { line: "Suspended from trading on Nasdaq on 17 Nov 2026 (it failed the exchange's minimum bid price rule; the company is seeking a hearing to keep its listing); it now trades over the counter. Source: 8-K filed 13 Nov 2026.", short: 'No longer trades on Nasdaq: suspended on 17 Nov 2026, now over the counter' })
  assert.equal(sentence('DVLT', { kind: 'otc', from: 'NASDAQ', date: '2026-11-10', otc: otcOf(item301(DV8K)), src: { form: '8-K', filed: '2026-11-13' }, forms: [{ form: '25-NSE', d: '2026-11-27' }] }).line,
    "Delisted from Nasdaq on 27 Nov 2026 (it failed the exchange's minimum bid price rule); it now trades over the counter. Source: 8-K filed 13 Nov 2026.")
  // R9 with R10, R11: a move swaps the prefix, an over-the-counter stock stays
  assert.deepEqual(swapList(['NYSE:GM', 'NASDAQ:DVLT', 'NASDAQ:X'], { 'NYSE:GM': { successor: 'NASDAQ:GM' }, 'NASDAQ:DVLT': { kind: 'otc', successor: null } }),
    { symbols: ['NASDAQ:GM', 'NASDAQ:DVLT', 'NASDAQ:X'], changes: ['NYSE:GM -> NASDAQ:GM'] })
})

// R10 on the page: the move is kept under the OLD symbol and compute.cjs attaches it to the stock under the NEW one
// (s.moved); a synthetic stock shaped like General Motors' move keeps its value and signals and gets the one line.
test('R10 on the page: a moved stock keeps its Aziz Value and signals, and its row carries the line and the filing', async () => {
  const { buildSnapshot, mvOf } = await import('../scripts/site/snapshot.js')
  const { documentsOf } = await import('../scripts/site/upload.js')
  const mv = { kind: 'moved', from: 'NYSE:TSTM', to: 'NASDAQ:TSTM', date: '2026-11-17', cik: '1', name: 'Testmove Co', forms: [{ form: '25', d: '2026-11-16' }], at: '2026-12-01',
    src: { form: '8-K', filed: '2026-10-27', acc: '0000000001-26-000002', items: '3.01,9.01', url: 'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/x8k.htm' },
    line: 'Moved its listing from the NYSE to Nasdaq on 17 Nov 2026 (8-K of 27 Oct 2026).', short: 'Moved from the NYSE to Nasdaq on 17 Nov 2026' }
  const stock = (over = {}) => ({ sym: 'NASDAQ:TSTM', fav: false, market: 'us', hasFin: true, quoteAt: Date.UTC(2026, 10, 27), months: 60, peNow: 20, q: { description: 'Testmove Co', close: 100, currency: 'USD', net_income_ttm: 5e9, total_revenue_ttm: 2e10, earnings_per_share_diluted_ttm: 5 },
    in: { eps: 5, rev: 2e10, ebitda: 8e9, fcf: 4e9, epsNorm: 4, g: 0.2 }, years: [], fair: { profile: 'Growth / tech', blend: 118, capped: [], values: { pe: 120, pen: 110, peg: 100, dcf: 130, ev: 125, ps: 115 } }, ...over })
  const [plain] = buildSnapshot({ stocks: [stock()] }, Date.UTC(2026, 10, 29)).stocks, [moved] = buildSnapshot({ stocks: [stock({ moved: mv })] }, Date.UTC(2026, 10, 29)).stocks
  assert.ok(moved.az > 0 && !moved.dl); assert.equal(moved.az, plain.az); assert.deepEqual(moved.sg, plain.sg); assert.equal(moved.note, plain.note)
  assert.deepEqual(moved.mv, { from: 'NYSE:TSTM', to: 'NASDAQ:TSTM', date: '2026-11-17', line: mv.line, src: { form: '8-K', filed: '2026-10-27', url: mv.src.url } })
  assert.ok(!('mv' in plain))
  assert.equal(mvOf({ ...mv, src: undefined }).src, null)
  assert.equal(JSON.parse(documentsOf(buildSnapshot({ stocks: [stock({ moved: mv })] }, Date.UTC(2026, 10, 29)))[0][1].json).stocks[0].mv.line, mv.line)
})

test('R10 on the site: until the new symbol has saves of its own, the old symbol\'s saves are read for it', async () => {
  const { carryMoves } = await import('../scripts/site/delisted.js')
  const { bucketOf } = await import('../scripts/site/snapshot.js')
  const mv = { from: 'NYSE:TSTM', to: 'NASDAQ:TSTM' }, bo = bucketOf('NYSE:TSTM'), bn = bucketOf('NASDAQ:TSTM')
  const store = () => ({ 'azdelist/rows': { moves: { 'NYSE:TSTM': mv } }, 'cache/NYSE:TSTM': { fin: [1], px: { t: [1], c: [2] } }, 'q/NYSE:TSTM': { sym: 'NYSE:TSTM', fq: { labels: ['Q3 2026'] } },
    [`qsnap/${bo}`]: { rows: { NYSE_TSTM: { sym: 'NYSE:TSTM', at: 5, row: { close: 86 } }, NYSE_OTHR: { sym: 'NYSE:OTHR', at: 5, row: {} } } }, [`fvlog/${bo}`]: { m2026_11: { NYSE_TSTM: { sym: 'NYSE:TSTM', close: 88.69, fair: 51.77, day: '2026-11-10' } } },
    'azdebt/b01': { rows: { 'NYSE:TSTM': { at: 'd' } } }, 'aztang/b02': { rows: { 'NYSE:TSTM': { at: 't' } } }, 'azfwd/m2026_11': { rows: { 'NYSE:TSTM': { '2026-11-16': [86] } } }, 'azlogo/map': { m: { 'NYSE:TSTM': 'testmove' } }, 'meta/azlisted': { map: {} } })
  const s = store()
  assert.deepEqual(carryMoves(s, bucketOf), ['NYSE:TSTM -> NASDAQ:TSTM'])
  assert.deepEqual(s['cache/NASDAQ:TSTM'], s['cache/NYSE:TSTM']); assert.equal(s['q/NASDAQ:TSTM'].sym, 'NASDAQ:TSTM'); assert.deepEqual(s['q/NASDAQ:TSTM'].fq, { labels: ['Q3 2026'] })
  assert.deepEqual(s[`qsnap/${bn}`].rows.NASDAQ_TSTM, { sym: 'NASDAQ:TSTM', at: 5, row: { close: 86 } }); assert.ok(!(`NASDAQ_OTHR` in s[`qsnap/${bn}`].rows))
  assert.deepEqual(s[`fvlog/${bn}`].m2026_11.NASDAQ_TSTM, { sym: 'NASDAQ:TSTM', close: 88.69, fair: 51.77, day: '2026-11-10' })
  assert.deepEqual([s['azdebt/b01'].rows['NASDAQ:TSTM'], s['aztang/b02'].rows['NASDAQ:TSTM'], s['azfwd/m2026_11'].rows['NASDAQ:TSTM'], s['azlogo/map'].m['NASDAQ:TSTM']], [{ at: 'd' }, { at: 't' }, { '2026-11-16': [86] }, 'testmove'])
  assert.ok(s['cache/NYSE:TSTM'] && s['q/NYSE:TSTM'].sym === 'NYSE:TSTM') // the old saves stay as they are
  // once the new symbol has its own saves, nothing is carried
  const t = { ...store(), 'cache/NASDAQ:TSTM': { fin: [9] } }
  assert.deepEqual(carryMoves(t, bucketOf), []); assert.deepEqual(t['cache/NASDAQ:TSTM'], { fin: [9] }); assert.equal(t['q/NASDAQ:TSTM'], undefined)
  // POST-HOC 2026-12-06: its own save with prices only (`missing`) keeps its prices and takes the rest from the old symbol
  const u = { ...store(), 'cache/NASDAQ:TSTM': { sym: 'NASDAQ:TSTM', missing: true, px: { t: [1, 2], c: [2, 3] }, pxAt: 7 } }
  u[`qsnap/${bn}`] = { rows: { ...(u[`qsnap/${bn}`]?.rows ?? {}), NASDAQ_TSTM: { sym: 'NASDAQ:TSTM', at: 9, row: { close: 90, beta: 1 } } } }
  assert.deepEqual(carryMoves(u, bucketOf), ['NYSE:TSTM -> NASDAQ:TSTM'])
  assert.deepEqual(u[`qsnap/${bn}`].rows.NASDAQ_TSTM, { sym: 'NASDAQ:TSTM', at: 9, row: { close: 90, beta: 1 } })
  assert.deepEqual(u['cache/NASDAQ:TSTM'], { fin: [1], px: { t: [1, 2], c: [2, 3] }, pxAt: 7 }); assert.equal(u['q/NASDAQ:TSTM'].sym, 'NASDAQ:TSTM')
  assert.deepEqual(u['azdebt/b01'].rows['NASDAQ:TSTM'], { at: 'd' })
})
