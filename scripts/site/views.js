// Other ways of valuing a stock, beside Aziz Value, on each stock's page (plan D4; the owner, 2026-12-01: «نخلي فيه تك
// مارك نغير للتحليل هذا … اقدر افعله واقدر اطفيه»). Aziz Value stays the default and the only value the ranks and signals
// read. Two views, each computed by the backtest's own functions (scripts/backtest/valuation-bt.js) on the site's data,
// so the page and the test agree; nothing of their formulas is written here:
//   1. "The sector analysts' view": the talk of PROTOCOL-VALUATION-BACKTEST-ADDENDUM-1.md (§1 lists what it said per
//      sector, §3 how each method is built, §4 what cannot be followed). talkKind picks the method by the company's SEC
//      SIC code, talkIn builds the bank's justified price to tangible book, the property trust's P/FFO and the utility's
//      dividend level, talkValue combines them with the site's own P/E, EV/EBITDA and DCF models (the generic models, as
//      the backtest reads them: azizValue without the sector rules). Oil and gas producers: rule E's reserve value
//      (sector.js reserveValue on the 10-K's standardized measure), which §3 names as the talk's reserve value.
//      Every method the talk named that the filings cannot give is listed with "not available" and the reason (§4):
//      forward P/E, AFFO, oil at a conservative price, drug pipelines. Companies before profits (rules B, D, N, M) get
//      no value, as in the test.
//   2. "Second option", only where RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md found one "about as accurate" as Aziz Value:
//      semiconductors (the SEMI group, SIC 3670-3679): `nm`, the 10-year average net margin on today's sales
//      (sector.js throughCycle); instruments and medical (the MED group, SIC 3800-3899 and 8000-8099): `evgp`, EV over
//      gross profit against its own history (a2Values). No other group has one. Both withdrawn 2026-12-01 (POST-HOC below).
// Each view carries its inputs, each with the filing it came from, and a one-line result of the test for the stock's
// group, from the results files (numbers below, cited there). The talk's methods passed the test's rule in no sector.
// Inputs (compute.cjs, `s.vf` = viewFacts): the SEC statements (load-statements.js output) and, for banks and property
// trusts, the SEC company facts saved beside them (<statements dir>/../cache, the loader's own cache). The twelve months
// are the site's own window (shadow.js secTtm: the same four quarters as every other twelve-month figure on the site),
// else the latest fiscal year, as the backtest's `ttm ?? fy`. Shares are the site's quote shares.
// POST-HOC 2026-12-01 (the independent code review of that day, finding 1): the quote's shares are every share class, the
// market value over the close (models.js sharesOf), not total_shares_outstanding, which is one listed class only (GOOGL).
// POST-HOC 2026-12-01, review finding 6: after the look-ahead fixes (ownMedian adb1795, ownEV faaeb15, sector.js
// throughCycle r6), addendum 2 was rerun on its own inputs and its §8.2 rule, applied as written, gives NO second option
// in any SIC group (RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md, the second POST-HOC section). Semiconductors: `nm` is
// 0.0305 further from the later price than REF on 2024-25 (0.660 against 0.630), outside 0.03. Instruments and medical:
// the runner-up is now `nm` (development 0.391 against REF's 0.424, 0.033 apart), not within 0.03, so `evgp` (0.398)
// is no longer the runner-up. Both are withdrawn from the site: SECOND is empty, and the old entries are kept in
// WITHDRAWN (secondView computes them only when given that table, as the tests do).
import { talkKind, talkIn, talkValue, a2Values, ownEV, groupOf, GROUPS, TAGS, TALK, cfInstant, cfAnnual, factsFor } from '../backtest/valuation-bt.js'
import { azizValue } from './aziz.js'
import { ownMedian, sharesOf } from './models.js'
import { throughCycle, reserveValue, PIPELINE, NOTE as SECTOR_NOTE } from './sector.js'
import { changeSentence } from './change.js'
import { secTtm, debtFree } from './shadow.js'

const pos = (x) => Number.isFinite(x) && x > 0
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dmy = (d) => (d ? `${+d.slice(8, 10)} ${M[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '')
const usd = (x) => `${x < 0 ? '−' : ''}$${Math.abs(x).toFixed(2)}`
const big = (x) => { const a = Math.abs(x), s = x < 0 ? '−' : ''; return a >= 1e9 ? `${s}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(1)}M` : `${s}$${Math.round(a).toLocaleString('en-US')}` }
const shs = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}B` : `${(x / 1e6).toFixed(1)}M`)
const times = (x) => `${x.toFixed(1)}×`
const pc = (x) => `${(100 * x).toFixed(1)}%`
const miss = (e) => Math.round(100 * (Math.exp(e) - 1)) // the "typical miss" of talk.html: e^(median |ln(value / later price)|) - 1
const r4 = (x) => (Number.isFinite(x) ? +x.toPrecision(6) : null)
/** A filing in words: "Form 10-Q for the period ended 30 Sep 2026, filed 3 Nov 2026 (Goodwill)". */
const filing = (x) => (x?.form ? `Form ${x.form}${x.end ? ` for the period ended ${dmy(x.end)}` : ''}${x.filed ? `, filed ${dmy(x.filed)}` : ''}${x.tag ? ` (${x.tag})` : ''}` : 'SEC filings')

// ---------------------------------------------------------------------------------------------------- the inputs (compute.cjs)
const cellOf = (x) => (x && Number.isFinite(x.value) ? { v: x.value, form: x.form ?? null, end: x.end ?? null, filed: x.filed ?? null, tag: x.tag ?? null } : null)
/** The latest value of a balance line among the quarters and the years (the newer period end wins: stockAt's `bal`). */
function balOf(sec, f) {
  const last = (h) => { const a = h?.series?.[f] ?? []; for (let i = a.length - 1; i >= 0; i -= 1) if (Number.isFinite(a[i]?.value)) return { ...cellOf(a[i]), end: a[i].end ?? h.ends?.[i] }; return null }
  const q = last(sec.fq), y = last(sec.fin)
  return q && (!y || q.end >= y.end) ? q : y
}
/** Twelve months of flow `f`: the four quarters of the site's window (shadow.js secTtm), else the latest fiscal year. */
function twelve(sec, f) {
  const t = secTtm(sec.fq, debtFree(sec)).secTtm, q = sec.fq, i = t ? q.labels.indexOf(t.to) : -1
  if (i >= 3) {
    const w = [i - 3, i - 2, i - 1, i].map((j) => q.series?.[f]?.[j])
    if (w.every((x) => Number.isFinite(x?.value))) { const top = [...w].sort((a, b) => (b.filed ?? '').localeCompare(a.filed ?? ''))[0]; return { v: w.reduce((a, x) => a + x.value, 0), how: `the four quarters to ${dmy(t.end ?? q.ends?.[i])}`, form: top.form ?? null, filed: top.filed ?? null, tag: w[3].tag ?? null } }
  }
  const y = sec.fin?.series?.[f]?.at(-1)
  return Number.isFinite(y?.value) ? { ...cellOf(y), end: y.end ?? sec.fin.ends.at(-1), how: `the fiscal year ended ${dmy(sec.fin.ends.at(-1))}` } : null
}
/** What the views need from a stock's SEC statements (`sec`, a load-statements.js file) and its company facts (`cfDir`). */
export function viewFacts(sec, cfDir = null) {
  if (!sec?.sic) return null
  const years = {}
  ;(sec.fin?.labels ?? []).forEach((l, i) => { const at = (f) => cellOf(sec.fin.series?.[f]?.[i]); years[l] = { end: sec.fin.ends?.[i] ?? null, ni: at('net_income'), da: at('da'), dps: at('dps'), debt: at('total_debt'), gp: at('gross_profit') } })
  const ni = twelve(sec, 'net_income')
  // dq: every quarter's dividends a share as [period end, value or null], for the dividend yield's months (dividend.js)
  const dq = (sec.fq?.labels ?? []).map((l, i) => [sec.fq.series?.dps?.[i]?.end ?? sec.fq.ends?.[i] ?? null, Number.isFinite(sec.fq.series?.dps?.[i]?.value) ? sec.fq.series.dps[i].value : null]).filter(([e]) => e)
  return { sic: +sec.sic, cik: sec.cik ?? null, years, dq, nic: twelve(sec, 'net_income_common') ?? ni, dps: twelve(sec, 'dps'), gp: twelve(sec, 'gross_profit'),
    eq: balOf(sec, 'total_equity'), debt: balOf(sec, 'total_debt'), cf: cfDir ? factsFor(sec, cfDir) : null, cfRead: !!cfDir }
}

// ---------------------------------------------------------------------------------------------------- the test's results
// RESULTS-VALUATION-BACKTEST-ADDENDUM-1.md, "Per group": today's method's error and TALK's dErr (error = the mean over
// test dates of each date's median |ln(value / the close 12 months later)|), 2010-2025, the 2026-12-01 run of bb8091c.
export const TALK_TEST = { SW: [0.492, -0.038], SEMI: [0.536, -0.036], PHARMA: [0.349, 0.095], AERO: [0.407, -0.055], HW: [0.414, 0.024], MED: [0.506, 0.014], RES: [0.325, 0.116], FIN: [0.420, 0.018], UTIL: [0.342, 0.026], CONS: [0.332, -0.027], OTHER: [0.446, -0.012] }
// RESULTS-VALUATION-BACKTEST-ADDENDUM-2.md, "Why, group by group": the second option's mean error against today's method
// on the development dates (2010-2023, the frozen ranking) and on the held-out dates (2024-25).
export const SECOND = {}
export const WITHDRAWN = {
  SEMI: { k: 'nm', name: "10-year average net margin on today's sales", dev: [0.372, 0.382], held: [0.699, 0.670], after: 'It does not rank returns better (its IC was −0.03 and −0.15).' },
  MED: { k: 'evgp', name: 'EV/gross profit against its own history', dev: [0.403, 0.423], held: [0.596, 0.626], after: 'A thin result: 22 companies, 13 test dates.' },
}
const groupName = (g) => (g === 'PIPE' ? 'companies before profits' : (GROUPS.find((x) => x[0] === g)?.[1] ?? 'other industries').replace(/^./, (c) => c.toLowerCase()))
export function talkTestLine(g) {
  const t = TALK_TEST[g]
  if (!t) return `In the 2010–2025 test this group (${groupName(g)}) had too few companies to be decided. The talk's methods passed the test in no sector.`
  const [az, d] = t, a = miss(az), m = miss(az + d), closer = d < 0
  return `In the 2010–2025 test this method landed ${closer ? 'closer to' : 'further from'} the price a year later than ${g === 'SEMI' ? 'the earlier Aziz Value' : 'Aziz Value'} in ${groupName(g)} (a typical miss of ${m}% against ${a}%)${closer ? ', not by the margin the test required' : ''}${g === 'SEMI' ? "; today's rule for semiconductors, gross profit against its own history, was closer than both" : ''}. The talk's methods passed the test in no sector.`
}
export function secondTestLine(g, table = SECOND) {
  const x = table[g]
  return `In the test it landed about as close to the price a year later as Aziz Value: a typical miss of ${miss(x.dev[0])}% against ${miss(x.dev[1])}% on the 2010–2023 dates, ${miss(x.held[0])}% against ${miss(x.held[1])}% on 2024–25. ${x.after}`
}

// ---------------------------------------------------------------------------------------------------- the views
const SECTOR = { bank: 'a traditional bank', reit: 'a property trust (REIT)', oil: 'an oil and gas producer', util: 'a utility', pe: 'a consumer, materials, energy or financial company', tech: 'a technology company', pe_ev: 'a communications, industrial or health-care company' }
export const SAID = { bank: 'P/E, and price to tangible book judged against the return on it', reit: 'FFO and AFFO (AFFO the most used)', oil: 'the oil and gas in the ground at a conservative, consistent oil price; P/E otherwise', util: 'P/E and dividend levels', pe: 'P/E', tech: 'P/E and EV/EBITDA; DCF for one without earnings', pe_ev: 'P/E and EV/EBITDA' }
const NA = {
  fpe: ['Forward P/E, one to two years out (the talk: the most used)', "the consensus saved is for the fiscal year in progress only, and no history of forecasts exists to test it; the stock's own-history P/E on the last 12 months stands in, as in the test"],
  affo: ['AFFO (the talk: the most used for property trusts)', 'it takes off maintenance capital spending, which the filings do not tag; FFO stands in, as in the test'],
  oil: ['Reserves at a conservative, consistent oil price', "the only reserve value the filings tag is the SEC's standardized measure, at the year's average prices and discounted at 10%; it is used where the 10-K tags it"],
  pipe: ["The future profitability of the drug pipeline", 'the filings do not price a pipeline'],
}
const PHARMA = (c) => (c >= 2833 && c <= 2836) || c === 8731
const MODEL_NAME = { pe: 'P/E against its own history', ev: 'EV/EBITDA against its own history', dcf: 'Discounted cash flow' }

/** The sector analysts' view of one computed stock: { kind, who, said, v, why, m: [{ n, v, used, why, in: [[what, value, source]] }], na: [[method, reason]], test }. */
export function talkView(s, peers = {}, now = Date.now()) {
  const vf = s.vf, q = s.q ?? {}
  if (s.market !== 'us') return { none: "The talk's sectors are read from the company's SEC industry code (SIC); this market's stocks have none" }
  if (!vf) return { none: "Its statements are not on the SEC's 10-K/10-Q data here (a foreign filer, or not read), and the talk's sectors are read from that record's industry code" }
  if (s.ai) return { none: 'Not offered for an AI-infrastructure company: it is valued on its contracts, and the talk did not cover it' }
  if (s.treasury) return { none: 'Not offered for a crypto-treasury company: it is worth the coins it holds less what it owes' }
  if (!pos(q.close)) return { none: 'No saved price for this stock yet' }
  const kind = talkKind(vf.sic), day = new Date(now).toISOString().slice(0, 10), rule = s.sector?.rule, pipe = PIPELINE.includes(rule)
  const g = pipe ? 'PIPE' : groupOf(vf.sic)
  const hist = (s.hist ?? []).map((r) => { const y = vf.years?.[r.y] ?? {}; return { ...r, end: y.end ?? null, da: y.da?.v ?? null, dps: y.dps?.v ?? null, debt: y.debt?.v ?? null } })
  const s2 = { ...s, hist }, sh = sharesOf(s), eps = q.earnings_per_share_diluted_ttm
  const t = talkIn({ sic: vf.sic, cf: vf.cf }, s2, { day, eps, nic: vf.nic?.v, dps: vf.dps?.v, sh, eq: vf.eq?.v, nd: q.net_debt_fq })
  const sm = kind === 'oil' ? reserveValue(s.sector?.sm, q.close) : null
  if (sm) t.res = sm.per ?? null
  if (kind === 'bank' && !vf.cf) t.ptbv = null // without the company facts, goodwill and intangibles would count 0: no value, its reason instead
  const gen = azizValue({ ...s, sector: undefined }, peers, now), v = {}, whyOf = {}
  for (const m of gen.models) { v[m.k] = pos(m.v) ? m.v : null; whyOf[m.k] = m.why }
  const value = talkValue({ ...t, pipe }, v)
  const model = (k, extra = []) => ({ n: MODEL_NAME[k], v: r4(v[k]), why: v[k] ? null : whyOf[k], in: [...extra, ['Its inputs', 'in the models list below', null]] })
  const epsIn = Number.isFinite(eps) ? [['Diluted EPS, last 12 months', usd(eps), 'SEC filings (10-K and 10-Q), as in the key numbers']] : []
  const m = []
  if (kind === 'bank') {
    m.push(model('pe', epsIn))
    const at = (k) => cfInstant(vf.cf, TAGS[k], day), eq = vf.eq, pref = at('preferred'), gw = at('goodwill'), intg = at('intangibles')
    const ins = [['Total equity', eq ? big(eq.v) : 'not tagged', eq ? filing(eq) : null], ...[['Preferred stock', pref], ['Goodwill', gw], ['Other intangible assets', intg]].map(([n, x]) => [`less ${n.toLowerCase()}`, x ? big(x.v) : 'none tagged: 0', x ? filing(x) : null])]
    const tbv = eq ? eq.v - (pref?.v ?? 0) - (gw?.v ?? 0) - (intg?.v ?? 0) : null
    if (Number.isFinite(tbv)) ins.push(['Tangible book', big(tbv), null])
    if (pos(tbv) && pos(sh)) ins.push(['Tangible book a share', usd(tbv / sh), `over ${shs(sh)} shares (the market value over the close)`])
    if (vf.nic) ins.push(['Net income to common', big(vf.nic.v), `${vf.nic.how}: ${filing(vf.nic)}`])
    if (Number.isFinite(t.rote)) ins.push(['Return on tangible equity', pc(t.rote), null], ['Justified multiple', times(Math.min(TALK.cap, (t.rote - TALK.g) / (TALK.r - TALK.g))), `(ROTE − ${pc(TALK.g)}) ÷ (${pc(TALK.r)} − ${pc(TALK.g)}), at most ${TALK.cap}×`])
    const why = pos(t.ptbv) ? null : !vf.cfRead ? 'Its SEC company facts were not read in this build, so goodwill and intangibles are unknown' : !vf.cf ? "Its SEC company facts are not in the saved cache, so goodwill and intangibles are unknown" : !eq ? 'No total equity is tagged in its SEC statements' : !pos(tbv) ? 'Its tangible book is zero or negative' : !pos(sh) ? 'No share count is saved' : !Number.isFinite(vf.nic?.v) ? 'No net income to common is tagged for the last 12 months' : `Its return on tangible equity (${pc(t.rote)}) is under the ${pc(TALK.g)} long-run growth rate`
    m.push({ n: 'Price to tangible book, justified by the return on it', v: r4(t.ptbv), why, in: ins })
  } else if (kind === 'reit') {
    const gains = vf.cf ? cfAnnual(vf.cf, TAGS.gains, day) : new Map(), l = hist.at(-1), y = l ? vf.years[l.y] ?? {} : {}
    const ffo = l && Number.isFinite(l.ni) && Number.isFinite(l.da) ? l.ni + l.da - (gains.get(l.end) ?? 0) : null
    const ins = l ? [['Net income, fiscal year ' + l.y, Number.isFinite(l.ni) ? big(l.ni) : 'not tagged', y.ni ? filing(y.ni) : 'its SEC statements'], ['plus depreciation and amortisation', y.da ? big(y.da.v) : 'not tagged', y.da ? filing(y.da) : null], ['less gains on property sales', gains.has(l.end) ? big(gains.get(l.end)) : vf.cf ? 'none tagged: 0' : 'not read', 'SEC company facts']] : []
    if (pos(ffo) && pos(l.shares)) ins.push(['FFO a share', usd(ffo / l.shares), `FFO ${big(ffo)} over ${shs(l.shares)} shares`])
    const med = ownMedian(s2, (r) => r.ffo, now) // talkIn set r.ffo on these rows
    if (med) ins.push(['Its usual price to FFO', times(med), 'the median over its last 60 monthly closes'])
    const why = pos(t.pffo) ? null : !l ? 'No fiscal year is saved' : !y.da ? 'No depreciation and amortisation is tagged for its latest fiscal year, so no FFO' : !pos(ffo) ? 'Its FFO for the latest fiscal year is zero or negative' : 'Fewer than 12 months in the last 5 years with a price to FFO of at most 100'
    m.push({ n: 'Price to FFO against its own history', v: r4(t.pffo), why, in: ins })
  } else if (kind === 'oil') {
    const x = s.sector?.sm
    m.push({ n: 'Reserve value per share (standardized measure)', v: r4(t.res), why: pos(t.res) ? null : s.sector?.rule === 'E' ? (s.sector.smWhy && /^[A-Z]/.test(s.sector.smWhy) ? s.sector.smWhy : sm?.why ?? 'Its latest 10-K does not tag the standardized measure of its proved reserves') : 'Its reserves were not read (it is not valued under rule E here)',
      in: x ? [['Standardized measure', big(x.v), `its 10-K for ${x.rep}, filed ${x.filed}`], ['less net debt', Number.isFinite(x.nd) ? big(x.nd) : 'not known: its borrowings or cash are not tagged', 'at that date'], ['Shares', shs(x.sh), 'the cover page'], ...(pos(t.res) ? [['Reserve value a share', usd(t.res), null]] : [])] : [] })
    m.push({ ...model('pe', epsIn), n: `${MODEL_NAME.pe} (when no reserve value)` })
  } else if (kind === 'util') {
    m.push(model('pe', epsIn))
    const med = ownMedian(s2, (r) => (pos(r.dps) && pos(r.shares) ? r.dps * r.shares : null), now)
    const ins = [['Dividends a share, 12 months', vf.dps ? usd(vf.dps.v) : 'not tagged', vf.dps ? `${vf.dps.how}: ${filing(vf.dps)}` : null]]
    if (vf.dps && pos(q.close)) ins.push(['Yield today', pc(vf.dps.v / q.close), `at ${usd(q.close)}`])
    if (med) ins.push(['Its usual price to dividend', times(med), `the median over its last 60 monthly closes (a yield of ${pc(1 / med)})`])
    m.push({ n: 'Dividend level against its own history', v: r4(t.dyv), why: pos(t.dyv) ? null : !pos(vf.dps?.v) ? 'No dividend is tagged for the last 12 months' : 'Fewer than 12 months in the last 5 years with a dividend yield of at least 1%', in: ins })
  } else if (kind === 'tech' && t.loss) m.push(model('dcf'))
  else { m.push(model('pe', epsIn)); if (kind !== 'pe') m.push(model('ev')) }
  // which methods talkValue counted
  const used = { bank: ['pe', 'ptbv'], reit: ['pffo'], oil: pos(t.res) ? ['res'] : ['pe'], util: ['pe', 'dyv'], pe: ['pe'], tech: t.loss ? ['dcf'] : ['pe', 'ev'], pe_ev: ['pe', 'ev'] }[kind]
  const keyOf = (n) => ({ [MODEL_NAME.pe]: 'pe', [MODEL_NAME.ev]: 'ev', [MODEL_NAME.dcf]: 'dcf', 'Price to tangible book, justified by the return on it': 'ptbv', 'Price to FFO against its own history': 'pffo', 'Dividend level against its own history': 'dyv', 'Reserve value per share (standardized measure)': 'res' }[n.replace(/ \(when no reserve value\)$/, '')])
  for (const x of m) x.used = !pipe && pos(x.v) && used.includes(keyOf(x.n))
  const na = [...(kind === 'reit' ? [NA.affo] : [NA.fpe]), ...(kind === 'oil' ? [NA.oil] : []), ...(PHARMA(vf.sic) || rule === 'B' ? [NA.pipe] : [])].map(([a, b]) => [a, `not available: ${b}`])
  const why = value ? null : pipe ? `${SECTOR_NOTE[rule]} (rule ${rule}): the talk values such a company on what its pipeline or technology will earn, and the filings do not price that` : 'None of the methods the talk names for its sector has a value for it'
  const ph = PHARMA(vf.sic)
  return { kind, sic: vf.sic, who: ph ? 'a pharma or biotech company (health care)' : SECTOR[kind], said: ph ? 'P/E, sometimes EV/EBITDA; for pharma and biotech, the future profitability of the drug pipeline' : SAID[kind], v: r4(value), why, m, na, test: talkTestLine(g) }
}

/** The second option of addendum 2 for the stock's group, or null when its group has none. */
export function secondView(s, now = Date.now(), table = SECOND) {
  const vf = s.vf, q = s.q ?? {}
  if (s.market !== 'us' || !vf || s.ai || s.treasury) return null
  const g = groupOf(vf.sic), x = table[g]
  if (!x) return null
  const base = { k: x.k, n: x.name, test: secondTestLine(g, table) }
  if (x.k === 'nm') {
    const tc = throughCycle(s, now).nm
    if (!pos(tc?.v)) return { ...base, v: null, why: tc?.why ?? 'It could not be computed', in: [] }
    return { ...base, v: r4(tc.v), why: null, in: [[`Average net margin over its last ${tc.n} fiscal years`, pc(tc.margin), 'its SEC statements'], ['Sales a share', usd(tc.per / tc.margin), tc.sales === 'ttm' ? 'the last 12 months over the quote\'s shares' : 'its latest fiscal year'], ['Margin × sales a share', usd(tc.per), null], ['Its usual multiple of that figure', times(tc.mult), `the median of ${tc.months} monthly closes in the last 5 years`]] }
  }
  // evgp: EV over gross profit against its own history; EV = price × shares + borrowings (the backtest's ownEV)
  const cut = changeSentence(s.change, q.description, s.quoteAt ?? now)
  const hist = (s.hist ?? []).map((r) => ({ ...r, debt: vf.years?.[r.y]?.debt?.v ?? null }))
  const s2 = { ...s, hist, a2: { sic: vf.sic, fin: s.fair?.profile === 'Financial', close: q.close, sh: sharesOf(s), debt: vf.debt?.v ?? null, gp: vf.gp?.v ?? null } }
  const v = a2Values(s2).evgp, mG = cut ? null : ownEV(s2, (r) => r.gp, now), debt = Number.isFinite(vf.debt?.v) ? vf.debt.v : 0
  const ins = [['Gross profit, 12 months', vf.gp ? big(vf.gp.v) : 'not tagged', vf.gp ? `${vf.gp.how}: ${filing(vf.gp)}` : null]]
  if (mG) ins.push(['Its usual EV/gross profit', times(mG), 'the median over its last 60 monthly closes'])
  ins.push(['less borrowings', vf.debt ? big(debt) : 'none tagged: 0', vf.debt ? filing(vf.debt) : null])
  if (pos(sharesOf(s))) ins.push(['Shares', shs(sharesOf(s)), 'the market value over the close'])
  const why = pos(v) ? null : cut ?? (s.fair?.profile === 'Financial' ? 'Not used for a bank or insurer' : !pos(vf.gp?.v) ? 'No positive gross profit is tagged for the last 12 months' : !pos(sharesOf(s)) ? 'No share count is saved' : !mG ? 'Fewer than 12 months in the last 5 years with an EV/gross profit of at most 100' : 'Its borrowings are larger than its gross profit at its usual multiple')
  return { ...base, v: r4(v), why, in: ins }
}

/** Both views for the snapshot's details (`vw`), or null when the stock has no page of its own to switch. */
export function views(s, peers = {}, now = Date.now()) {
  if (s.delist) return null
  const t = talkView(s, peers, now), x = secondView(s, now)
  return { t, ...(x ? { x } : {}) }
}
