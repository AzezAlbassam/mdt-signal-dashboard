// Aziz Value: the owner's own fair price for a stock (2026-11-29: «ناخذ الافرج حق كل الموديلات ونحط هذا عزيز فاليو»,
// then «كل ما كثرنا موديلات كل ما صار أفضل»). 17 valuation models in 5 families. A stock's Aziz Value is the average
// of its families, each family being the average of its models that count. Families, because models built on the
// same number are one opinion repeated: six earnings models would otherwise outvote everything else (the research
// behind this is in progress/AZIZVALUE-SITE.md). Three guards, each named on the stock's page beside the model:
//   - a model that does not fit the kind of company is not counted (a bank's DCF);
//   - net cash per share is shown but never counted: it is a floor, not a valuation;
//   - a model more than 3 times above, or under a third of, the median of the models is left out (the stocks page's
//     own outlier rule: Graham's formula on NVDA gives $39 beside models between $165 and $387).
// Every model without a value says why (the owner: «إذا ما في بيانات تكتب ليش، مو داش ولا صفر»).
// 2026-12-01 (rules H, P and T, written in scripts/site/change.js before their first run on the list):
//   - H3: a stock whose present business started under 36 months ago shows, on each model that reads its own history
//     (P/E, P/E on average earnings, P/S, EV/EBITDA, P/FCF, gross profit, forward P/E and P/S), the sentence that says
//     so instead of a value. The engine's models already run on the cut history (compute.cjs).
//   - P5 option 1: an AI-infrastructure company has NO Aziz Value: "Valued on its contracts, not its past"; every model
//     is shown with the reason it is not counted (P4).
//   - T: a crypto-treasury company's Aziz Value is its net asset value per share (one model, "Assets" family); every
//     other model is shown, not counted. A preferred share of one gets no value, with the reason.
// 2026-12-01 (rules B, D, N, E and M, written in scripts/site/sector.js before their first run on the list; `s.sector` is
// its row): a company valued on cash and runway (B, D, N, a mine developer) has NO Aziz Value and every model says why;
// an oil and gas producer or refiner, or a base-metal, battery-metal or uranium producer, is valued on the mean of three
// through-cycle models (10-year average earnings, 10-year average margin on today's sales, P/S against its own history),
// the rest shown with the reason they are not counted.
// 2026-12-01 (the switch to SEC statements; scripts/site/shadow.js secInfo): a stock computed on its SEC filings whose
// model has no value because an input it needs is missing in the SEC data says the SEC's reason (secWhy) instead of the
// generic one; a stock with no 10-K yet says so instead of "No annual financial statements are saved".
// 2026-12-01 (rule S, written in scripts/site/sector.js's header with the backtest's evidence; approved by the owner): a
// semiconductor or electronic-component maker (SEC SIC 3670-3679) has gross profit against its own history (`pgp`) as its
// Aziz Value; every other model is shown, not counted, with SEMI_WHY; with no pgp value it has no Aziz Value and pgp's
// own reason is its note. The history cut, P, T, B, D, N, E, M and F come first.
// 2026-12-01 (rule L, written in scripts/site/young.js's header before its first run): a company with fewer than 2 fiscal
// years is valued on two legs against its listed peers' sales multiples (their plain mean); every other model is shown,
// not counted. One that takes rule B, D, N or M inside L (`young`) gets that rule's treatment without its saved years.
// POST-HOC 2026-12-01 (the independent code review of that day): whyFar's per-share figures are over every share class
// (models.js sharesOf), not TradingView's one-class count (finding 1); a Saudi stock's values in these sentences are in
// riyals, as the page's unit() writes them, not dollars (finding 5); the forward P/S needs no share count since finding 2,
// so it no longer says the EPS reason for one.
import { extraModels, sharesOf } from './models.js'
import { changeSentence, OWN_HISTORY } from './change.js'
import { PIPELINE, NOTE as SECTOR_NOTE, WHO, throughCycle, reserveValue, SEMI_WHY } from './sector.js'
import { youngValue, L_WHY } from './young.js'

export const FAMILIES = { earn: 'Earnings', cash: 'Cash flow', sales: 'Sales', assets: 'Assets', peers: 'Its industry' }
// [key, name, family]; the first nine are the stocks page's engine, the rest scripts/site/models.js
export const MODELS = [
  ['pe', 'P/E against its own history', 'earn'], ['pen', 'P/E on 5-year average earnings', 'earn'], ['fpe', "P/E on this fiscal year's forecast", 'earn'], ['peg', 'PEG (Lynch)', 'earn'], ['graham', 'Graham number', 'earn'], ['epv', 'Earnings power, no growth (Greenwald)', 'earn'],
  ['dcf', 'Discounted cash flow', 'cash'], ['pfcf', 'P/FCF against its own history', 'cash'], ['ev', 'EV/EBITDA against its own history', 'cash'], ['ddm', 'Dividend discount (Gordon)', 'cash'], ['rdcf', 'Sales DCF at a target margin (Damodaran)', 'cash'],
  ['ps', 'P/S against its own history', 'sales'], ['fps', "P/S on this fiscal year's forecast", 'sales'], ['pgp', 'Gross profit against its own history', 'sales'],
  ['pbj', 'P/B justified by ROE', 'assets'], ['cash', 'Net cash per share', 'assets'],
  ['peerPE', "Its industry's P/E", 'peers'], ['peerPS', "Its industry's P/S", 'peers'],
  // 'pb' (P/B against its own history) is in the engine's list but has no value for any stock yet (no saved book-value history), so it is not shown
]
const OUT = 3 // a model beyond 3x (or under a third of) the models' median is left out
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length

/** Why engine model `k` has no value for the computed stock `s` (scripts/site/compute.cjs), in plain words. */
export function whyMissing(k, s) {
  const i = s.in ?? {}, q = s.q ?? {}, f = s.fair ?? {}
  const lost = Number.isFinite(i.eps) && i.eps <= 0
  const LOST = 'It lost money over the last 12 months, so there are no earnings to value'
  const SHORT = 'Under 12 months of price history, so there is nothing to compare today with'
  const capped = (f.capped ?? []).includes(k)
  if (k === 'pe') return capped ? "Today's P/E is above 100 (earnings close to zero), so a multiple of earnings means nothing" : lost ? LOST : s.months < 12 ? SHORT : 'Too few months with a usable P/E in the last 5 years'
  if (k === 'pen') return capped ? "Today's P/E on average earnings is above 100, so it means nothing" : Number.isFinite(i.epsNorm) && i.epsNorm <= 0 ? 'Its average earnings over the last 5 years are negative' : s.months < 12 ? SHORT : 'Too few months with a usable P/E in the last 5 years'
  if (k === 'peg') return lost ? LOST : !(i.g >= 0.1) ? "Earnings growth is under 10% a year, outside Lynch's PEG rule" : 'Growth could not be measured from the saved years'
  if (k === 'dcf') return !Number.isFinite(i.fcf) ? 'No free cash flow is reported for it' : i.fcf <= 0 ? 'Free cash flow is negative, so there is nothing to discount' : 'Growth could not be measured from the saved years'
  if (k === 'graham') return lost ? LOST : !pos(q.price_book_fq) ? 'Book value is negative or not reported' : 'Earnings or book value are missing'
  if (k === 'ev') return capped ? "Today's EV/EBITDA is above 100 (EBITDA close to zero), so it means nothing" : !Number.isFinite(i.ebitda) ? 'No EBITDA is reported for it (usual for banks and insurers)' : i.ebitda <= 0 ? 'EBITDA is negative' : s.months < 12 ? SHORT : 'Too few months with a usable EV/EBITDA in the last 5 years'
  if (k === 'ps') return !pos(i.rev) ? 'It has no sales yet' : s.months < 12 ? SHORT : 'Too few months with a usable P/S in the last 5 years'
  if (k === 'pbj') return f.reit ? 'Not used for property trusts (REITs)' : !pos(q.price_book_fq) ? 'Book value is negative or not reported' : q.price_book_fq > 4 ? 'P/B is above 4, where the ROE formula stops making sense' : !Number.isFinite(q.return_on_equity) ? 'No return on equity is reported' : 'Return on equity is under the 2.5% long-run growth rate'
  if (k === 'cash') return f.profile === 'Financial' ? "A bank's or insurer's cash belongs to its clients" : !Number.isFinite(q.net_debt_fq) ? 'Net debt is not reported' : 'It has more debt than cash'
  return 'The engine could not compute this model from the saved data'
}

// the input each model needs, the test that it is missing, and the SEC line it comes from
const fin_ = (x) => Number.isFinite(x)
const NEEDS = {
  pe: [(s) => [s.q?.earnings_per_share_diluted_ttm, s.in?.eps], 'eps'], peg: [(s) => [s.q?.earnings_per_share_diluted_ttm, s.in?.eps], 'eps'], graham: [(s) => [s.q?.earnings_per_share_diluted_ttm, s.in?.eps], 'eps'],
  peerPE: [(s) => [s.q?.earnings_per_share_diluted_ttm], 'eps'], pen: [(s) => [s.in?.epsNorm], 'eps'], epv: [(s) => [s.q?.oper_income_ttm], 'operating_income'],
  dcf: [(s) => [s.in?.fcf], 'fcf'], pfcf: [(s) => [s.q?.free_cash_flow_ttm, s.in?.fcf], 'fcf'], ev: [(s) => [s.in?.ebitda], 'ebitda'],
  ps: [(s) => [s.q?.total_revenue_ttm, s.in?.rev], 'revenue'], fps: [(s) => [s.q?.total_revenue_ttm], 'revenue'], peerPS: [(s) => [s.q?.total_revenue_ttm], 'revenue'], rdcf: [(s) => [s.q?.total_revenue_ttm, s.in?.rev], 'revenue'],
  pgp: [(s) => [s.q?.gross_margin], 'gross_profit'], cash: [(s) => [s.q?.net_debt_fq], 'total_debt'],
}
// the models whose usual multiple is read from the fiscal-year history, and the line it is read on
const HIST = { pe: 'eps', pen: 'eps', fpe: 'eps', ev: 'ebitda', ps: 'revenue', fps: 'revenue', pgp: 'gross_profit', pfcf: 'fcf' }
const lower = (x) => x[0].toLowerCase() + x.slice(1)
/** The SEC's reason model (or key number) `k` has no value, when the stock is computed on its SEC filings and the input it
 *  needs is missing there: the line's sentence (shadow.js secInfo), else why there are no twelve months; else null. */
export function secWhy(k, s, generic = null) {
  const n = NEEDS[k], w = s.statements === 'sec' ? s.sec?.why : null
  if (!w) return null
  if (n && !n[0](s).every(fin_)) return w[n[1]] ?? (w.ttm ? `In its SEC filings, ${w.ttm}` : null)
  // its inputs are there, but too little history: a fiscal year the SEC data left empty is said beside the engine's
  // reason (the history's share counts are net income / EPS, so an empty EPS year stops every per-share multiple)
  const h = HIST[k] && (s.sec?.hist?.[HIST[k]] ?? s.sec?.hist?.eps)
  if (h && /^Too few months|no usual P\/[ES] to apply/.test(generic ?? '')) return `${generic.replace(/: see .*$/, '').replace(/\.$/, '')}: ${lower(h)}`
  // or its SEC statements are short (they start at the company's first annual report as a listed company)
  const ys = (s.hist ?? []).map((r) => r.y)
  return HIST[k] && /^Too few months/.test(generic ?? '') && ys.length && ys.length < 5 ? `${generic.replace(/\.$/, '')}: its SEC statements give ${ys.length === 1 ? `one fiscal year (${ys[0]})` : `only ${ys.length} fiscal years (${ys[0]} to ${ys.at(-1)})`}` : null
}

/** A price in the stock's currency, as the page's unit(): $12.34, or SAR 12.34. */
const money = (s) => { const c = s.q?.currency; return (x) => `${!c || c === 'USD' ? '$' : `${c} `}${x.toFixed(2)}` }
/** Why model `k` reads far from the other models for the computed stock `s`, from the inputs it was built on. */
export function whyFar(k, s) {
  const q = s.q ?? {}, i = s.in ?? {}, $ = money(s), pc = (x) => `${(+x).toFixed(1)}%`
  const sh = sharesOf(s)
  if (k === 'graham' && pos(i.eps) && pos(q.price_book_fq) && pos(q.close)) {
    const roe = Number.isFinite(q.return_on_equity) ? `, a return on equity of ${pc(q.return_on_equity)}` : ''
    return `Graham's formula, the square root of 22.5 x earnings ${$(i.eps)} x book value ${$(q.close / q.price_book_fq)} a share, allows at most 15 times earnings and 1.5 times book value. Its book value is small beside its profit (price ${q.price_book_fq.toFixed(1)} times book${roe}), as happens when a company buys back its shares or its assets are not on its balance sheet, so the formula reads it low. The stocks page uses Graham as a check, never as a fair value.`
  }
  if (k === 'epv' && pos(q.oper_income_ttm) && Number.isFinite(q.net_debt_fq) && sh) {
    const op = (q.oper_income_ttm * 0.79) / sh, g = Number.isFinite(i.g) ? ` Its profit per share grew ${pc(i.g * 100)} a year over the years the stocks page measures.` : ''
    return `It assumes no growth at all: today's operating profit after 21% tax, ${$(op)} a share, kept for ever at 9% is worth ${$(op / 0.09)} a share, less net debt of ${$(q.net_debt_fq / sh)} a share. That is its value if it never grows again, a floor for a growing company.${g}`
  }
  if (k === 'ddm' && pos(q.dividends_yield) && Number.isFinite(q.dividend_payout_ratio_ttm) && pos(q.close)) {
    const pay = q.dividend_payout_ratio_ttm
    return `It counts only the dividend: ${$((q.dividends_yield / 100) * q.close)} a share a year, ${pay.toFixed(0)}% of its profit, growing at most 5% a year and discounted at 9%. The ${(100 - pay).toFixed(0)}% of profit it keeps and reinvests is not counted.`
  }
  return ''
}

/** { az, used, families: [{ k, name, v, n }], models: [{ k, name, fam, v, used, why }], note } for one computed stock. */
export function azizValue(s, peers = {}, now = Date.now()) {
  const blank = (note) => ({ az: null, used: 0, families: [], note, models: MODELS.map(([k, name, fam]) => ({ k, name, fam, v: null, used: false, why: note })) })
  if (!s.q || !pos(s.q.close)) return blank('No saved price for this stock yet')
  // rule L comes before the check for saved fiscal years: it is for companies that have fewer than two
  if (s.sector?.rule === 'L') return youngAz(s)
  if (s.sector?.young && PIPELINE.includes(s.sector.rule)) {
    const why = `Not counted: ${SECTOR_NOTE[s.sector.rule].replace(/^V/, 'it is v')} (rule ${s.sector.rule}: ${WHO[s.sector.rule]}, listed recently)`
    return { az: null, used: 0, families: [], note: SECTOR_NOTE[s.sector.rule], models: MODELS.map(([k, name, fam]) => ({ k, name, fam, v: null, used: false, why })), profile: s.sector.rule }
  }
  if (s.noFin || !s.hasFin) return blank(s.statements === 'sec' && s.sec?.why?.fin ? s.sec.why.fin[0].toUpperCase() + s.sec.why.fin.slice(1) : 'No annual financial statements are saved for this stock')
  if (!s.fair && !(s.ai || s.treasury || s.change || s.sector)) return blank('The engine could not value it from the saved statements')
  const f = s.fair ?? { values: {}, profile: null }, pre = f.profile === 'Pre-revenue', extra = extraModels(s, peers, now)
  const models = MODELS.map(([k, name, fam]) => {
    const e = extra[k], v = e ? e.v ?? null : pos(f.values?.[k]) ? f.values[k] : null
    // a model that does not apply to the company (a bank, an insurer, a property trust) keeps that reason
    if (v == null) { const g = e ? e.why : whyMissing(k, s); return { k, name, fam, v: null, used: false, why: /^Not used for|^A bank's or insurer's/.test(g) ? g : secWhy(k, s, g) ?? g } }
    if (k === 'cash') return { k, name, fam, v, used: false, why: pre ? 'With no sales yet this is all there is to count: a floor, not a valuation' : 'A floor, not a valuation: it is not averaged in' }
    if (k === 'dcf' && f.profile === 'Financial') return { k, name, fam, v, used: false, why: 'Not counted for a bank or insurer: its cash flow moves with deposits and loans, not with profit' }
    return { k, name, fam, v, used: true, why: null }
  })
  // a forward multiple with no usual multiple to apply because its own-history model has the SEC's reason: that reason
  for (const [k, base, word] of [['fpe', 'pe', 'P/E'], ['fps', 'ps', 'P/S']]) {
    const m = models.find((x) => x.k === k), b = models.find((x) => x.k === base)
    if (m.v == null && /no usual P\/[ES] to apply/.test(m.why ?? '') && /SEC filings/.test(b.why ?? '')) m.why = `It has no usual ${word} to apply: ${lower(b.why.replace(/^.*?: (?=in its SEC filings)/i, ''))}`
  }
  const cut = changeSentence(s.change, s.q.description, s.quoteAt ?? now)
  if (cut) for (const m of models) if (OWN_HISTORY.includes(m.k)) Object.assign(m, { v: null, used: false, why: cut })
  if (s.ai) {
    for (const m of models) Object.assign(m, { used: false, why: m.v == null && m.why === cut ? cut : AI_WHY[m.fam === 'peers' ? 'peers' : m.k === 'ev' ? 'ev' : ['ps', 'fps', 'pgp'].includes(m.k) ? 'own' : m.fam === 'earn' ? 'earn' : ['dcf', 'pfcf', 'rdcf'].includes(m.k) ? 'cash' : 'other'] + (m.v == null && m.why && m.why !== cut ? ` (${m.why.replace(/\.$/, '')})` : '') })
    return { az: null, used: 0, families: [], note: AI_NOTE, models, profile: 'ai' }
  }
  if (s.treasury) {
    const n = s.nav ?? { why: 'Its net asset value has not been computed' }
    for (const m of models) Object.assign(m, { used: false, why: TR_WHY + (m.v == null && m.why ? ` (${m.why.replace(/\.$/, '')})` : '') })
    const nav = { k: 'nav', name: 'Net asset value per share (mNAV)', fam: 'assets', v: n.per ?? null, used: n.per > 0, why: n.per > 0 ? null : n.why }
    const all = [nav, ...models]
    return n.per > 0 ? { az: n.per, used: 1, families: [{ k: 'assets', name: FAMILIES.assets, v: n.per, n: 1 }], note: null, models: all, profile: 'treasury' }
      : { az: null, used: 0, families: [], note: n.why, models: all, profile: 'treasury' }
  }
  const sec = s.sector
  if (sec && PIPELINE.includes(sec.rule)) {
    const why = `Not counted: ${SECTOR_NOTE[sec.rule].replace(/^V/, 'it is v')} (rule ${sec.rule}: ${WHO[sec.rule]})`
    for (const m of models) Object.assign(m, { used: false, why: m.v == null && m.why === cut ? cut : why + (m.v == null && m.why && m.why !== cut ? `. ${m.why}` : '') })
    return { az: null, used: 0, families: [], note: SECTOR_NOTE[sec.rule], models, profile: sec.rule }
  }
  if (sec && (sec.rule === 'E' || sec.rule === 'Mp')) return cycleValue(s, models, cut, sec, now)
  if (sec?.rule === 'S' && f.profile !== 'Financial') return semiValue(models, cut)
  const w = s.statements === 'sec' ? s.sec?.why ?? {} : {}, secRev = w.revenue ?? (w.ttm ? `In its SEC filings, ${w.ttm}` : null)
  if (pre) return { az: null, used: 0, families: [], note: secRev && !(s.q?.total_revenue_ttm > 0) ? `${secRev}; so it is read as having no sales, and nothing is valued` : 'It has no sales yet, so there is nothing to value', models }
  const live = models.filter((m) => m.used)
  if (live.length >= 3) {
    const med = median(live.map((m) => m.v))
    const far = live.filter((m) => m.v > OUT * med || m.v < med / OUT)
    for (const m of far) m.used = false
    for (const m of far) {
      const alt = azOf(models.filter((x) => x.used || x === m)), $ = money(s)
      m.why = `Left out of the average: ${$(m.v)} is ${m.v > med ? 'more than 3 times' : 'under a third of'} the middle value of its ${live.length} models (${$(med)}). ${whyFar(m.k, s)} Counted, it would move the Aziz Value to ${$(alt)}.`.replace(/  +/g, ' ')
    }
  }
  const used = models.filter((m) => m.used)
  if (!used.length) return { az: null, used: 0, families: [], note: `No valuation model gives a value for it${w.ttm ? `: in its SEC filings, ${w.ttm}` : ''}`, models }
  const families = famsOf(used)
  return { az: mean(families.map((x) => x.v)), used: used.length, families, note: null, models }
}
export const AI_NOTE = 'Valued on its contracts, not its past'
// P4: why each kind of model is not counted for an AI-infrastructure company
const AI_WHY = {
  earn: 'Not counted for an AI-infrastructure company: it is building, so its earnings are losses or moved by non-cash items',
  cash: 'Not counted for an AI-infrastructure company: its free cash flow is negative by design while it builds',
  own: 'Not counted for an AI-infrastructure company: it has no history in this business to compare with, and a sales multiple ignores its debt',
  ev: 'Not counted for an AI-infrastructure company: it has no history in this business to compare with, and its EBITDA is that of a company still building',
  peers: "Not counted for an AI-infrastructure company: the data source's industry puts it among software makers or bitcoin miners",
  other: 'Not counted for an AI-infrastructure company: not meaningful with net debt, no dividend and a thin book value',
}
// rule E (scripts/site/sector.js): the three through-cycle models counted; the rest shown with why they are not
const SPOT = ['pe', 'fpe', 'peg', 'graham', 'epv', 'dcf', 'pfcf', 'pgp', 'ev', 'peerPE', 'peerPS']
function cycleValue(s, models, cut, sec, now) {
  const who = WHO[sec.rule], rule = sec.rule === 'E' ? 'rule E' : "rule E's set, as a producer under rule M", tc = throughCycle(s, now)
  const add = (k, name, x) => ({ k, name, fam: 'earn', v: cut ? null : x.v ?? null, used: !cut && x.v > 0, why: cut ?? (x.v > 0 ? null : x.why) })
  const pen10 = add('pen10', 'P/E on 10-year average earnings', tc.pen10), nm = add('nm', "10-year average net margin on today's sales", tc.nm)
  for (const m of models) {
    if (m.k === 'ps') continue // counted as it is (or it says its own reason)
    const why = SPOT.includes(m.k) ? `Not counted for ${who} (${rule}): it reads today's commodity price as permanent`
      : m.k === 'pen' ? `Not counted for ${who} (${rule}): its 10-year form is counted instead` : `Not counted for ${who} (${rule}): only its three through-cycle models are`
    Object.assign(m, { used: false, why: m.v == null && m.why && m.why !== cut ? `${why}. ${m.why}` : m.v == null && m.why === cut ? cut : why })
  }
  const out = [...models]
  out.splice(out.findIndex((m) => m.k === 'pen') + 1, 0, pen10, nm)
  if (sec.rule === 'E') {
    const r = reserveValue(sec.sm, s.q?.close), sm = sec.sm, b = (x) => `$${(x / 1e9).toFixed(2)}B`
    const src = sm ? `the standardized measure of its proved reserves, ${b(sm.v)} in its 10-K for ${sm.rep} (filed ${sm.filed}), less net debt of ${b(sm.nd)} at that date, over ${(sm.sh / 1e6).toFixed(1)}M shares` : ''
    out.splice(out.findIndex((m) => m.k === 'cash') + 1, 0, { k: 'res', name: 'Reserve value per share (standardized measure)', fam: 'assets', v: r.per ?? null, used: false,
      why: r.per ? `Shown, not counted: ${src}. The price is ${r.ratio != null ? `${r.ratio.toFixed(2)} times` : 'not set against'} this value. The measure discounts the future cash flows of its proved reserves at 10% on the year's average prices, as the SEC prescribes` : /^[A-Z]/.test(sec.smWhy ?? '') ? sec.smWhy : /^tagged only/.test(sec.smWhy ?? '') ? `Its latest 10-K tags the standardized measure ${sec.smWhy.replace(/^tagged /, '')}` : r.why })
  }
  const counted = [pen10, nm, models.find((m) => m.k === 'ps')].filter((m) => m?.used && m.v > 0)
  if (counted.length < 2) return { az: null, used: 0, families: [], note: `Fewer than 2 of its 3 through-cycle models have a value (${rule}), so it has no Aziz Value`, models: out, profile: 'E' }
  return { az: mean(counted.map((m) => m.v)), used: counted.length, families: famsOf(counted), note: null, models: out, profile: 'E' }
}
// rule S (scripts/site/sector.js): gross profit against its own history alone; no fall-back when it has no value
function semiValue(models, cut) {
  const g = models.find((m) => m.k === 'pgp')
  for (const m of models) if (m !== g) Object.assign(m, { used: false, why: m.v == null && m.why === cut ? cut : m.v == null && m.why ? `${SEMI_WHY}. ${m.why}` : SEMI_WHY })
  if (!(g.v > 0)) return { az: null, used: 0, families: [], note: g.why, models, profile: 'S' }
  Object.assign(g, { used: true, why: null })
  return { az: g.v, used: 1, families: famsOf([g]), note: null, models, profile: 'S' }
}
// rule L (scripts/site/young.js): the two legs against listed peers, their plain mean; every other model shown, not counted
const L_NAMES = { t: "Peers' EV/sales on its last four quarters' sales", f: "Peers' forecast EV/sales on its latest quarter × 4" }
const cap1 = (x) => (x ? x[0].toUpperCase() + x.slice(1) : x)
function youngAz(s) {
  const y = youngValue(s.sector, s.q.close), f = s.fair?.values ?? {}
  const legs = (y.legs.length ? y.legs : [{ k: 't' }, { k: 'f' }]).map((l) => ({ k: `l${l.k}`, name: L_NAMES[l.k], fam: 'peers', v: pos(l.v) ? l.v : null, used: pos(l.v), why: pos(l.v) ? null : cap1(l.why ?? y.why) }))
  const used = legs.filter((m) => m.used)
  return { az: y.v, used: used.length, families: famsOf(used), note: y.v ? null : y.why, profile: 'L', young: y,
    models: [...legs, ...MODELS.map(([k, name, fam]) => ({ k, name, fam, v: pos(f[k]) ? f[k] : null, used: false, why: L_WHY }))] }
}
const TR_WHY = 'Not counted for a crypto-treasury company: it is worth the coins it holds less what it owes'
const famsOf = (used) => Object.entries(FAMILIES).map(([k, name]) => { const v = used.filter((m) => m.fam === k).map((m) => m.v); return v.length ? { k, name, v: mean(v), n: v.length } : null }).filter(Boolean)
const azOf = (used) => mean(famsOf(used).map((x) => x.v))
