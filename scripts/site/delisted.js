// Delisted, acquired and renamed companies, read from the SEC's own filings (the owner, 2026-12-01: «ايه بدلهم مدام تم
// الاستحواذ عليهم او احذفهم وتسوي مع اي سهم يصير كذا تكتب وش صارله او تم الاستحواذ عليه من الشركه الثانيه»: swap them, or
// delete them, for any stock that goes this way, and write what happened to it and who bought it).
//   node scripts/site/delisted.js <export dir> <cache dir> [work dir]
// Reads <export>/lists/us.json, <export>/meta/favorites.json and the last <export>/azdelist/rows.json; writes
// <export>/azdelist/rows.json (saved as the document azdelist/rows of the stocks database: it names his stocks, never
// committed; since 2026-12-01 it also holds `moves`, R10), <work>/report.json, and <work>/us.json (the US list with each
// event's swap made) when the list changes.
// SEC_USER_AGENT goes to sec.gov hosts only, through scripts/sec/fetch.js (never printed).
//
// RULES, written before the first run on the owner's list (two cases were known beforehand from sec.gov: an acquisition
// closed 2026-11-06 and a merger with a change of name and ticker closed 2026-11-02; nothing was tuned on the list).
// R1 Which stocks: every US symbol of his lists (lists/us and the US favourites). Its company number (CIK) is SEC's
//    company_tickers.json of today (the TradingView ticker as is, then "." or "/" as "-"); for a ticker no longer there,
//    the number this file recorded on an earlier run (`ciks`), else the company whose 10-K/10-Q filings EDGAR's
//    full-text search lists with that ticker in brackets ("NAME (T) (CIK n)"), the most recent filing first. When the
//    recorded number and today's list differ (a ticker taken by another company), the recorded one is read.
// R2 Each company's submissions record (data.sec.gov), read fresh each day (a small extract is kept per day in the
//    cache: subs-<date>.json). Filings count from 400 days before today.
// R3 ACQUIRED: an 8-K (or 8-K/A) with item 2.01 (completion of an acquisition) and item 3.01 (notice of delisting) or
//    5.01 (change in control), when the ticker is gone from company_tickers.json, or a Form 25 or 25-NSE was filed
//    within 30 days of that 8-K. The newest such 8-K is the event; its "date of earliest event reported" is the date.
// R4 RENAMED: the ticker is gone from company_tickers.json, the same company now has another ticker on an exchange in
//    its submissions record, and one of its former SEC names ended within the 400 days. The event is that end date; an
//    8-K with item 2.01 filed within 10 days of it is read for the merger (the other company and the terms).
// R5 DELISTED: the ticker is gone from company_tickers.json, neither R3 nor R4 holds, and a Form 25/25-NSE or a Form
//    15 (15-12G, 15-12B, 15-15D, or the 15F forms of a foreign filer) was filed: the date is the first of them.
// R6 Anything else gone from company_tickers.json is reported with what the record shows (a fund, a foreign filer, no
//    record): not marked on the site. A stock still listed with an R3 8-K but no Form 25, or with a Form 25 or 15 (a
//    class of notes, a move between exchanges), is reported for a look, not marked.
// R7 From the 8-K text (its primary document, tags removed): the acquirer is the name in "acquisition of ... by NAME (";
//    else "wholly owned subsidiary of NAME", a defined short name ("FOX") read back to its definition ("Fox
//    Corporation (“FOX”)"). The other company of a merger (R4) is the issuer in "each share of ... common stock of NAME".
//    The terms are read from the text after "converted into the right to receive", up to the end of its sentence: the
//    cash a share ("$95.30 in cash") and the shares a share ("0.9799 ... of a share of", "1.5401 shares of"). What is
//    not read is left out of the sentence, never guessed; the quote is kept with the row.
// R8 The successor: for R4 the same company's new ticker; for R3 the acquirer when its name (without the legal ending)
//    matches exactly one company of company_tickers.json and the holders did not get cash alone; its first ticker on an
//    exchange in its own submissions record (Nasdaq -> NASDAQ, NYSE -> NYSE, NYSE American or Arca -> AMEX, Cboe ->
//    CBOE). An over-the-counter quote is not a successor.
// R9 The list: an event with a successor puts it in the stock's place (once: when it is already on the list, the old
//    symbol is just removed); an event without one removes the stock. The old symbol and its event stay in
//    azdelist/rows for good, so its page can still explain it.
// POST-HOC, after the first run on the full list (2026-12-01: 703 stocks, 3 events, 67 to look at), three fixes, each
// answering what that run showed; the two known events came out as above before and after:
//   p1 R3 only for a ticker gone from company_tickers.json, and never for an 8-K with item 5.06 (change in shell company
//      status): the "Form 25 within 30 days" arm marked a former blank-cheque company that still trades (its 8-K had
//      2.01, 5.01 and 5.06; the Form 25 was for the shell's units) as acquired by its own shell.
//   p2 a still-listed stock is reported for a look only for an 8-K with 2.01 and 3.01 (no 5.06) filed in the last 60
//      days, or a Form 15 for its stock (15-12G, 15-12B, 15F-12G, 15F-12B): 56 of the 67 were Forms 25 for notes or
//      moves between exchanges and 10 were 8-Ks of companies that kept trading (reverse mergers, a combination of two
//      listed lines), months old.
//   p3 a share ratio of 100 or more is not read as terms: the same 8-K's "988" came from another number of shares.
// POST-HOC, 2026-12-01, two rules added for two cases R1-R9 missed, both found that day in SEC's own records: General
// Motors moved its listing from the NYSE to Nasdaq (8-K of 27 Oct 2026, items 3.01, 5.03, 7.01, 9.01; Form 25 of 16 Nov
// 2026; SEC's record now shows Nasdaq for GM, and TradingView answers "invalid symbol" for NYSE:GM), and Datavault AI
// (NASDAQ:DVLT) was suspended by Nasdaq and trades over the counter (8-K of 13 Nov 2026, item 3.01; SEC's record shows
// OTC). Both are still on SEC's ticker list under the same CIK, so R3-R6 never looked at their exchange.
// R10 MOVED: a stock still on SEC's ticker list (same CIK) whose ticker the company's submissions record now puts on
//    another exchange (R8's mapping) than its list prefix (NASDAQ, NYSE, AMEX or CBOE). TradingView's AMEX is SEC's
//    "NYSE American", which SEC also writes as "NYSE" (14 AMEX symbols of the list on 2026-12-01, none moved): between
//    AMEX and NYSE it is a move only when an 8-K with item 3.01 within the 400 days names the new exchange in its item
//    3.01 text (a Form 25 alone can be for notes, p2). The newest item-3.01 8-K within the 400 days is read: its "begin
//    trading on ... on <date>" is the date, else the newest Form 25's filing date, else the 8-K's event date. It is not a
//    delisting: the list swaps the prefix (NYSE:GM -> NASDAQ:GM), the stock keeps its value and signals, and the move is
//    kept in azdelist/rows `moves` under the old symbol (date, 8-K, from, to, the line for the new symbol's page).
// R11 OVER THE COUNTER: a stock still on SEC's ticker list whose ticker the submissions record puts on "OTC", with a list
//    prefix of an exchange. It gets the delisted treatment (no Aziz Value, no signals, its page says why) but stays in
//    the list. The newest item-3.01 8-K within the 400 days is read for the reason (the exchange's minimum bid price, a
//    voluntary withdrawal, else "a notice of delisting") and the date: the first Form 25 within the 400 days ("Delisted
//    from"), else the date in its "suspend trading ... <date>" sentence ("Suspended from trading on"), else the 8-K's
//    event date. Without such an 8-K the line names only the Form 25, or SEC's record.
// POST-HOC 2026-12-01, R10 on the site (found by the first build with NASDAQ:GM on the list: it came out with no saved
// price and no value, because every save of the stocks database is still under NYSE:GM): until the new symbol has saves
// of its own (no cache/<new>), compute.cjs reads the old symbol's saves for it (carryMoves below): its statements
// (cache, q), its last quotes (qsnap), its monthly log (fvlog), and the rows keyed by symbol (azdebt, aztang, azfwd,
// azlogo, meta/azlisted). The same company, so the same value; nothing in the database is changed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { secGet } from '../sec/fetch.js'
import { stem, nice } from './change.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dmy = (d) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`
const days = (a, b) => Math.abs(new Date(b) - new Date(a)) / 864e5
const has = (items, it) => items.split(',').includes(it)
const DEREG = /^(25|25-NSE|15|15-12G|15-12B|15-15D|15F-12G|15F-12B|15F-15D)$/
const KEEP = /^(8-K|8-K\/A|10-K|10-Q|20-F|40-F|6-K)$/
export const EXCHANGE = { Nasdaq: 'NASDAQ', NYSE: 'NYSE', 'NYSE American': 'AMEX', 'NYSE MKT': 'AMEX', 'NYSE Arca': 'AMEX', CBOE: 'CBOE', Cboe: 'CBOE', BATS: 'CBOE' }
/** The exchange's name in a sentence, and how its 8-K text names it (R10, R11). */
export const XNAME = { NASDAQ: 'Nasdaq', NYSE: 'the NYSE', AMEX: 'NYSE American', CBOE: 'Cboe' }
const XTEXT = { NASDAQ: /Nasdaq/, NYSE: /New York Stock Exchange|NYSE(?! American)/, AMEX: /NYSE American/, CBOE: /Cboe|CBOE/ }
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const iso = (m) => (m ? `${m[3]}-${String(FULL.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null)
const DATE = '(' + FULL.join('|') + ') (\\d{1,2}), (\\d{4})'

/** The part of a submissions record this file reads (R2): names, tickers and the filings of the last 400 days. */
export function slim(j, today) {
  const r = j?.filings?.recent ?? {}, f = []
  for (let i = 0; i < (r.form ?? []).length; i += 1) {
    if (days(r.filingDate[i], today) > 400) continue
    if (DEREG.test(r.form[i]) || (KEEP.test(r.form[i]) && /^8-K/.test(r.form[i]))) f.push({ f: r.form[i], d: r.filingDate[i], r: r.reportDate?.[i] || null, it: r.items?.[i] ?? '', acc: r.accessionNumber[i], doc: r.primaryDocument?.[i] ?? null })
  }
  const rep = (r.form ?? []).map((x, i) => (/^(10-K|10-Q|20-F|40-F)$/.test(x) ? `${x} ${r.filingDate[i]}` : null)).find(Boolean) ?? null
  return { cik: String(+j.cik), name: j.name, tickers: j.tickers ?? [], exchanges: j.exchanges ?? [], formerNames: j.formerNames ?? [], entityType: j.entityType ?? null, rep, f }
}

/** A filing's text: tags and entities out, quotes made plain, spaces folded. */
export const plain = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&#8217;|&rsquo;|&#x2019;/gi, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;|&#x201[cd];|[“”]/gi, '"').replace(/&amp;/g, '&').replace(/&#\d+;|&[a-z]+;/gi, ' ').replace(/\s+/g, ' ')

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The full name a short defined name stands for: 'Fox Corporation ("FOX")' -> 'Fox Corporation' (R7). */
export function defined(t, short) {
  const m = t.match(new RegExp(`([A-Z][\\w.,&' -]{1,120}?)\\s*\\(\\s*(?:the\\s+)?"\\s*${escRe(short)}\\s*"`))
  // the capture can start too early ("Pursuant to the Merger Agreement, Acme Widgets, Inc."): keep what follows the last
  // " by / of / and / with" and the last comma that is not before a legal ending
  return m ? m[1].replace(/,\s+an?\s+[^,]*$/, '').replace(/,$/, '').split(/ (?:by|of|and|with|between) (?=[A-Z])/).pop().split(/, (?!(?:Inc|Corp|Ltd|LLC|L\.P|N\.V|plc|S\.A|Co|Limited|Incorporated)\b)/).pop().trim() : null
}
const full = (t, n) => (n && n === n.toUpperCase() || n?.split(' ').length === 1 ? defined(t, n) ?? n : n)

/** The acquirer named in an 8-K's text (R7), or null. */
export function acquirerOf(t) {
  const a = t.match(/acquisition of .{0,120}? by ([A-Z][\w.,&' -]{1,120}?)\s*\(/)
  if (a) return full(t, a[1].replace(/,$/, '').trim())
  const b = t.match(/wholly[ -]owned subsidiary of ([A-Z][\w.&' -]{1,80}?)\s*[(,.;]/)
  return b ? full(t, b[1].trim()) : null
}
/** The other company of a merger, from "each share of ... common stock of NAME" (R7): { name, short } or null. */
export function partnerOf(t) {
  const m = t.match(/each (?:issued and outstanding |outstanding )?share of (?:[\w ]{0,30}?)common stock of ([A-Z][\w.&' -]{1,80}?)\s*[,(]/)
  return m ? { short: m[1].trim(), name: full(t, m[1].trim()) } : null
}
/** What a holder received a share (R7): { cash, ratio, quote } (a part not read is null), or null with no such text. */
export function termsOf(t) {
  const i = t.search(/converted into the right to receive/)
  if (i < 0) return null
  const rest = t.slice(i), end = rest.search(/\.\s+(?=[A-Z])/), w = end > 0 ? rest.slice(0, end + 1) : rest.slice(0, 900)
  const cash = w.match(/\$\s?([\d,]+(?:\.\d+)?)\s+(?:in cash|per share in cash|in cash per share)|cash (?:equal to|of) \$\s?([\d,]+(?:\.\d+)?)/)
  const sh = w.match(/(\d+(?:\.\d+)?)\s*(?:\([^)]*\)\s*)?(?:of a share|of one share|shares?|ordinary shares?) of\b/)
  const num = (x) => (x == null ? null : +x.replace(/,/g, ''))
  return { cash: num(cash?.[1] ?? cash?.[2] ?? null), ratio: sh && num(sh[1]) < 100 ? num(sh[1]) : null, quote: w.slice(0, 1200) }
}

/** An 8-K's item 3.01 text (R10, R11): from its heading to the next item, or ''. */
export const item301 = (t) => { const i = t.search(/Item 3\.01/i); if (i < 0) return ''; const r = t.slice(i + 9), j = r.search(/Item \d\.\d\d/i); return j < 0 ? r.slice(0, 4000) : r.slice(0, j) }
/** R10: the day trading began on the new exchange, from "begin trading on ... on <date>", or null. */
export const moveDate = (t) => iso(t.match(new RegExp(`begin trading on [^.]{0,80}? on ${DATE}`)))
/** R11: why the exchange let it go, and the suspension date, from the item 3.01 text. */
export function otcOf(t) {
  const why = /bid price/i.test(t) ? "it failed the exchange's minimum bid price rule" : /voluntar/i.test(t) ? 'a voluntary withdrawal' : t ? 'a notice of delisting' : null
  return { why, suspended: iso(t.match(new RegExp(`suspend(?:ed)? trading[^.]{0,200}? ${DATE}`))), hearing: /request(?:s|ed)? a hearing/i.test(t) }
}

/** The ticker a company trades under on an exchange (R8): 'NASDAQ:FOXA', or null. */
export function exchangeSym(sub, not = null) {
  for (let i = 0; i < (sub?.tickers ?? []).length; i += 1) if (sub.tickers[i] !== not && EXCHANGE[sub.exchanges?.[i]]) return `${EXCHANGE[sub.exchanges[i]]}:${sub.tickers[i]}`
  return null
}

/** R3 to R6 for one stock: { kind: 'acquired' | 'renamed' | 'delisted', k8, forms, ... }, { kind: 'unknown' } (gone,
 *  unexplained), { kind: 'review', why } (still listed, a filing to look at) or null. */
export function eventOf(T, sub, listed, today, ex = null) {
  const f = (sub?.f ?? []).filter((x) => days(x.d, today) <= 400)
  const forms = f.filter((x) => DEREG.test(x.f)).map((x) => ({ form: x.f, d: x.d })).sort((a, b) => (a.d < b.d ? -1 : 1))
  const acq = f.filter((x) => /^8-K(\/A)?$/.test(x.f) && has(x.it, '2.01') && (has(x.it, '3.01') || has(x.it, '5.01')) && !has(x.it, '5.06')).sort((a, b) => (a.d < b.d ? 1 : -1))[0]
  if (acq && !listed) return { kind: 'acquired', k8: acq, date: acq.r ?? acq.d, forms }
  const other = !listed && sub && !sub.tickers.includes(T) ? exchangeSym(sub, T) : null
  const ended = (sub?.formerNames ?? []).filter((n) => n.to && days(n.to.slice(0, 10), today) <= 400).sort((a, b) => (a.to < b.to ? 1 : -1))[0]
  if (other && ended) {
    const end = ended.to.slice(0, 10), k8 = f.filter((x) => /^8-K(\/A)?$/.test(x.f) && has(x.it, '2.01') && days(x.d, end) <= 10).sort((a, b) => days(a.d, end) - days(b.d, end))[0] ?? null
    return { kind: 'renamed', k8, date: k8?.r ?? end, was: ended.name, now: sub.name, successor: other, forms }
  }
  if (!listed && forms.length) return { kind: 'delisted', k8: null, date: forms[0].d, forms }
  if (!listed) return { kind: 'unknown' }
  // R10, R11: the exchange SEC's record gives this ticker
  const i = (sub?.tickers ?? []).findIndex((t) => [T, T.replace('.', '-'), T.replace('/', '-')].includes(t)), sx = i < 0 ? null : sub.exchanges?.[i]
  const k301 = f.filter((x) => /^8-K(\/A)?$/.test(x.f) && has(x.it, '3.01')).sort((a, b) => (a.d < b.d ? 1 : -1))[0] ?? null
  if (XNAME[ex] && sx === 'OTC') return { kind: 'otc', k8: k301, date: forms.find((y) => /^25/.test(y.form))?.d ?? k301?.r ?? k301?.d ?? null, from: ex, forms }
  const to = EXCHANGE[sx]
  if (XNAME[ex] && to && to !== ex) {
    const fam = [ex, to].every((x) => x === 'NYSE' || x === 'AMEX')
    if (!fam || k301) return { kind: 'moved', k8: k301, fam, from: ex, to, date: [...forms].reverse().find((y) => /^25/.test(y.form))?.d ?? k301?.r ?? k301?.d ?? null, forms }
  }
  if (acq && has(acq.it, '3.01') && days(acq.d, today) <= 60) return { kind: 'review', why: `8-K items ${acq.it} filed ${acq.d}; still on SEC's ticker list` }
  const q = forms.filter((y) => /^15F?-12/.test(y.form))
  return q.length ? { kind: 'review', why: `${q.map((y) => `Form ${y.form} filed ${y.d}`).join(', ')}; still on SEC's ticker list` } : null
}

/** The sentence the stock's page shows, and the short reason of the list and the card. */
export function sentence(T, ev) {
  const src = ev.src ? ` Source: ${ev.src.form} filed ${dmy(ev.src.filed)}.` : ''
  const t = ev.terms ?? {}, succ = ev.successor?.split(':')[1]
  if (ev.kind === 'acquired') {
    const got = [t.cash != null && `$${t.cash.toFixed(2)} in cash`, t.ratio != null && `${t.ratio} ${succ ?? (ev.by ? `${ev.by}` : "the acquirer's")} shares`].filter(Boolean)
    const who = ev.by ? `Acquired by ${ev.by}` : 'Taken over in an acquisition'
    return { line: `${who} on ${dmy(ev.date)}${got.length ? ` (${got.join(' and ')} for each ${T} share)` : ''}; its shares no longer trade.${src}`, short: `No longer trades: ${ev.by ? `acquired by ${ev.by}` : 'taken over'} on ${dmy(ev.date)}` }
  }
  if (ev.kind === 'renamed') {
    const with_ = ev.by ? `Merged with ${ev.by} on ${dmy(ev.date)}${t.ratio != null && ev.byShort ? ` (each ${ev.byShort} share became ${t.ratio} shares of this company)` : ''} and renamed ${nice(ev.now)}` : `Renamed ${nice(ev.now)} on ${dmy(ev.date)}`
    return { line: `${with_}; the company now trades as $${succ}.${src || ` Source: SEC's record of the company (its name ${nice(ev.was)} ended ${dmy(ev.date)}).`}`, short: `No longer trades as $${T}: ${ev.by ? `merged with ${ev.by}` : `renamed ${nice(ev.now)}`}, now $${succ}` }
  }
  if (ev.kind === 'moved') {
    const fil = ev.src ? ` (${ev.src.form} of ${dmy(ev.src.filed)})` : " (SEC's record of the company)"
    return { line: `Moved its listing from ${XNAME[ev.from]} to ${XNAME[ev.to]}${ev.date ? ` on ${dmy(ev.date)}` : ''}${fil}.`, short: `Moved from ${XNAME[ev.from]} to ${XNAME[ev.to]}${ev.date ? ` on ${dmy(ev.date)}` : ''}` }
  }
  const p = ev.forms.find((y) => /^25/.test(y.form)), q = ev.forms.find((y) => /^15/.test(y.form))
  if (ev.kind === 'otc') {
    const x = XNAME[ev.from], o = ev.otc ?? {}, how = p ? `Delisted from ${x}` : o.suspended ? `Suspended from trading on ${x}` : `No longer on ${x}`
    const why = [o.why, !p && o.hearing && 'the company is seeking a hearing to keep its listing'].filter(Boolean).join('; ')
    const date = p?.d ?? o.suspended ?? ev.date
    return { line: `${how}${date ? ` on ${dmy(date)}` : ''}${why ? ` (${why})` : ''}; it now trades over the counter.${ev.src ? ` Source: ${ev.src.form} filed ${dmy(ev.src.filed)}.` : " Source: SEC's record of the company."}`, short: `No longer trades on ${x}: ${p ? 'delisted' : o.suspended ? 'suspended' : 'gone'}${date ? ` on ${dmy(date)}` : ''}, now over the counter` }
  }
  return { line: `${p ? `Its shares were removed from listing (Form ${p.form} filed ${dmy(p.d)})` : 'Its shares are no longer listed'}${q ? `${p ? ' and' : ';'} its SEC registration ended (Form ${q.form} filed ${dmy(q.d)})` : ''}. Source: SEC's record of the company.`, short: `No longer trades: delisted on ${dmy(ev.date)}` }
}

/** R9: the list with each event's swap made, and what changed. */
/** R10 on the site: the old symbol's saves read for the new one, in compute.cjs's copy of the export (`store`: { 'coll/doc':
 *  data }). Only for a move whose new symbol has no cache document of its own. Returns the moves carried, as 'from -> to'. */
export function carryMoves(store, bucketOf) {
  const key = (sym) => sym.replace(/[^A-Za-z0-9_-]/g, '_'), done = []
  for (const { from, to } of Object.values(store['azdelist/rows']?.moves ?? {})) {
    // POST-HOC 2026-12-06: a new symbol's own save marked `missing` (prices only, no fundamentals: NASDAQ:GM after the
    // owner opened it on 2 Dec; it dropped GM's sector, debt panel and 4 of its models) is not yet saves of its own: its
    // prices are kept, the rest comes from the old symbol as before.
    const own = store[`cache/${to}`]
    if (!from || !to || (own && !own.missing) || !store[`cache/${from}`] || store[`cache/${from}`].missing) continue
    const PX = ['px', 'pxAt', 'pxTried', 'rebase'], ownPx = own ? Object.fromEntries(PX.filter((k) => k in own).map((k) => [k, own[k]])) : {}
    for (const c of ['cache', 'q']) if (store[`${c}/${from}`] && (c === 'cache' || !own || !store[`${c}/${to}`])) store[`${c}/${to}`] = { ...store[`${c}/${from}`], ...('sym' in store[`${c}/${from}`] ? { sym: to } : {}), ...(c === 'cache' ? ownPx : {}) }
    const snap = Object.keys(store).filter((k) => k.startsWith('qsnap/')).map((k) => store[k].rows?.[key(from)]).find((r) => r?.sym === from)
    if (snap) { const b = (store[`qsnap/${bucketOf(to)}`] ??= { rows: {} }); b.rows ??= {}; const mine = own && b.rows[key(to)]; b.rows[key(to)] = { ...snap, ...(mine ?? {}), row: { ...snap.row, ...(mine?.row ?? {}) }, sym: to } }
    for (const k of Object.keys(store).filter((x) => x.startsWith('fvlog/'))) for (const [m, rows] of Object.entries(store[k])) {
      if (!/^m\d{4}_\d\d$/.test(m) || !rows?.[key(from)]) continue
      const b = (store[`fvlog/${bucketOf(to)}`] ??= {}); (b[m] ??= {})[key(to)] ??= { ...rows[key(from)], sym: to }
    }
    for (const [k, d] of Object.entries(store)) {
      if (!/^(azdebt|aztang|azfwd)\//.test(k)) continue
      if (d.rows?.[from] && !d.rows[to]) d.rows[to] = d.rows[from]
    }
    if (store['azlogo/map']?.m?.[from] && !store['azlogo/map'].m[to]) store['azlogo/map'].m[to] = store['azlogo/map'].m[from]
    if (store['meta/azlisted']?.map?.[from] && !store['meta/azlisted'].map[to]) store['meta/azlisted'].map[to] = store['meta/azlisted'].map[from]
    done.push(`${from} -> ${to}`)
  }
  return done
}

export function swapList(symbols, rows) {
  const out = [], changes = []
  for (const s of symbols) {
    const r = rows[s]
    if (!r || r.kind === 'otc') { if (!out.includes(s)) out.push(s); continue } // R11: stays, with its explanation
    if (r.successor && !symbols.includes(r.successor) && !out.includes(r.successor)) { out.push(r.successor); changes.push(`${s} -> ${r.successor}`) } else changes.push(`${s} removed${r.successor ? ` (${r.successor} is already on the list)` : ''}`)
  }
  return { symbols: out, changes }
}

async function main() {
  const [exp, cacheDir, work = cacheDir] = process.argv.slice(2)
  if (!exp || !cacheDir) { console.error('usage: node scripts/site/delisted.js <export dir> <cache dir> [work dir]'); process.exit(1) }
  const read = (p, d = null) => (fs.existsSync(p) ? (({ data, ...x }) => data ?? x)(JSON.parse(fs.readFileSync(p, 'utf8'))) : d)
  const today = new Date().toISOString().slice(0, 10), get = secGet(cacheDir)
  const us = read(path.join(exp, 'lists/us.json'))?.symbols ?? []
  if (us.length < 10) throw new Error(`lists/us holds ${us.length} symbols: the export looks incomplete`)
  const favs = (read(path.join(exp, 'meta/favorites.json'))?.symbols ?? []).filter((s) => !s.startsWith('TADAWUL:'))
  const prev = read(path.join(exp, 'azdelist/rows.json'), { rows: {}, ciks: {} })
  const tickers = Object.values(get('https://www.sec.gov/files/company_tickers.json', true, { store: false }) ?? {})
  if (tickers.length < 5000) throw new Error('SEC company list did not load')
  const cikOf = {}, byStem = {}
  for (const r of tickers) { cikOf[r.ticker] ??= String(r.cik_str); (byStem[stem(r.title)] ??= new Set()).add(String(r.cik_str)) }
  // the per-day extract of the submissions records (R2); older days' files are removed
  const subFile = path.join(cacheDir, `subs-${today}.json`)
  for (const f of fs.readdirSync(cacheDir)) if (/^subs-\d{4}-\d\d-\d\d\.json$/.test(f) && f !== path.basename(subFile)) fs.rmSync(path.join(cacheDir, f))
  const subs = fs.existsSync(subFile) ? JSON.parse(fs.readFileSync(subFile, 'utf8')) : {}
  let fresh = 0
  const save = () => { fs.writeFileSync(`${subFile}.tmp`, JSON.stringify(subs)); fs.renameSync(`${subFile}.tmp`, subFile) }
  const sub = (cik) => { const k = String(+cik); if (!(k in subs)) { const j = get(`https://data.sec.gov/submissions/CIK${k.padStart(10, '0')}.json`, true, { store: false }); subs[k] = j ? slim(j, today) : null; if (++fresh % 50 === 0) { save(); console.error(`${fresh} submissions read`) } } return subs[k] }
  const viaSearch = (T) => {
    const h = get(`https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(T)}%22&forms=10-K,10-Q`)?.hits?.hits ?? []
    const m = h.filter((x) => (x._source.display_names ?? []).some((n) => n.includes(`(${T})`))).sort((a, b) => (a._source.file_date < b._source.file_date ? 1 : -1))[0]
    return m ? String(+m._source.ciks[0]) : null
  }
  const rows = { ...prev.rows }, ciks = { ...prev.ciks }, moves = { ...(prev.moves ?? {}) }, report = { at: today, checked: 0, missing: [], review: [], events: [], moves: [], errors: [] }
  for (const sym of [...new Set([...us, ...favs])]) {
    const T = sym.split(':')[1], now = cikOf[T] ?? cikOf[T.replace('.', '-')] ?? cikOf[T.replace('/', '-')] ?? null
    const cik = ciks[sym] && now && ciks[sym] !== now ? ciks[sym] : now ?? ciks[sym] ?? viaSearch(T), listed = !!now && now === cik, ex = sym.split(':')[0]
    report.checked += 1
    if (!cik) { report.missing.push({ sym, cik: null, why: 'not on SEC\'s ticker list, and no 10-K or 10-Q at the SEC carries this ticker' }); continue }
    try {
      const s = sub(cik), ev = eventOf(T, s, listed, today, ex)
      if (listed) ciks[sym] = cik
      if (!listed && (!ev || ev.kind === 'unknown')) report.missing.push({ sym, cik, name: s?.name ?? null, entityType: s?.entityType ?? null, tickers: s?.tickers ?? [], exchanges: s?.exchanges ?? [], latest: s?.rep ?? null, why: 'gone from SEC\'s ticker list; no filing explains it' })
      if (!ev || ev.kind === 'unknown') continue
      if (ev.kind === 'review') { report.review.push({ sym, cik, name: s.name, why: ev.why }); continue }
      if (ev.kind === 'moved') {
        const k = ev.k8, url = k && `https://www.sec.gov/Archives/edgar/data/${+cik}/${k.acc.replace(/-/g, '')}/${k.doc}`, t = k ? item301(plain(get(url, false) ?? '')) : ''
        if (ev.fam && !XTEXT[ev.to].test(t)) continue // R10: between AMEX and NYSE only with an 8-K naming the new exchange
        const to = `${ev.to}:${T}`, mv = { kind: 'moved', from: sym, to, date: moveDate(t) ?? ev.date, cik, name: nice(s.name), forms: ev.forms, at: today, ...(k ? { src: { form: k.f, filed: k.d, acc: k.acc, items: k.it, url } } : {}) }
        Object.assign(mv, sentence(T, { ...mv, from: ev.from, to: ev.to }))
        moves[sym] = mv
        report.moves.push(mv)
        continue
      }
      const row = { kind: ev.kind, date: ev.date, cik, name: nice(ev.was ?? s.name), forms: ev.forms, at: today } // a renamed company under the name it had
      if (ev.kind === 'renamed') Object.assign(row, { was: ev.was, now: ev.now, successor: ev.successor })
      if (ev.kind === 'otc') Object.assign(row, { from: ev.from })
      if (ev.k8 && ev.kind === 'otc') {
        const url = `https://www.sec.gov/Archives/edgar/data/${+cik}/${ev.k8.acc.replace(/-/g, '')}/${ev.k8.doc}`
        row.src = { form: ev.k8.f, filed: ev.k8.d, acc: ev.k8.acc, items: ev.k8.it, url }
        row.otc = otcOf(item301(plain(get(url, false) ?? '')))
        row.date = ev.forms.find((y) => /^25/.test(y.form))?.d ?? row.otc.suspended ?? row.date // the date the line gives
      } else if (ev.k8) {
        const acc = ev.k8.acc.replace(/-/g, ''), url = `https://www.sec.gov/Archives/edgar/data/${+cik}/${acc}/${ev.k8.doc}`, t = plain(get(url, false) ?? '')
        row.src = { form: ev.k8.f, filed: ev.k8.d, acc: ev.k8.acc, items: ev.k8.it, url }
        row.terms = termsOf(t)
        if (ev.kind === 'acquired') {
          row.by = acquirerOf(t)
          const c = row.by ? [...(byStem[stem(row.by)] ?? [])] : []
          if (c.length === 1 && !(row.terms?.cash != null && row.terms?.ratio == null)) row.successor = exchangeSym(sub(c[0]))
          row.byCik = c.length === 1 ? c[0] : null
        } else { const p = partnerOf(t); row.by = p?.name ?? null; row.byShort = p?.short ?? null }
      }
      row.successor ??= null
      Object.assign(row, sentence(T, row))
      rows[sym] = row
      report.events.push({ sym, ...row, terms: row.terms ? { cash: row.terms.cash, ratio: row.terms.ratio } : null })
    } catch (e) { report.errors.push(`${sym}: ${e.message}`) }
  }
  save()
  if (report.errors.length > 5) throw new Error(`${report.errors.length} stocks could not be read (SEC refusing?): ${report.errors.slice(0, 3).join('; ')}`)
  fs.mkdirSync(path.join(exp, 'azdelist'), { recursive: true }); fs.mkdirSync(work, { recursive: true })
  fs.writeFileSync(path.join(exp, 'azdelist/rows.json'), JSON.stringify({ at: today, rows, ciks, moves }))
  const sw = swapList(us, { ...rows, ...Object.fromEntries(Object.entries(moves).map(([k, m]) => [k, { successor: m.to }])) })
  if (sw.changes.length) fs.writeFileSync(path.join(work, 'us.json'), JSON.stringify({ symbols: sw.symbols }))
  fs.writeFileSync(path.join(work, 'report.json'), JSON.stringify({ ...report, swaps: sw.changes }, null, 1))
  console.log(`${report.checked} US stocks checked (${fresh} submissions read from SEC today); events: ${report.events.length}; moves: ${report.moves.length}; gone from SEC's ticker list without an event: ${report.missing.length}; to look at: ${report.review.length}; errors: ${report.errors.length}`)
  for (const e of report.events) console.log(`  ${e.sym}: ${e.line}${e.successor ? ` [successor ${e.successor}]` : ''}`)
  for (const m of report.moves) console.log(`  ${m.from} -> ${m.to}: ${m.line}`)
  console.log(sw.changes.length ? `list changes (${path.join(work, 'us.json')}): ${sw.changes.join('; ')}` : 'the US list needs no change')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1) })
