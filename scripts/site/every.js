// Rule V: a value for every listed stock. POST-HOC 2026-12-06, written before its first run on the list.
// The owner's note C3.4 (2026-12-02, progress/AZIZVALUE-PLAN.md): 704 US stocks are listed and only 494 had a ranked Aziz
// Value; the unranked ones include his most important stocks. «Find why each one has none and give it a sound value
// (rule L's early valuation, sales-based models for loss-makers, etc.), with the reason shown.» What the snapshot of
// 2026-12-01 showed (the reasons only, no values were looked at to choose these rules): 56 values held back as "a share
// split or a data error" for being over 3 times or under a third of the price; 78 companies valued on cash and runway
// (rules B, D, N and M's developers); 18 under rule E and 7 under rule S whose own models had no value; 8 under rule P;
// 4 under rule L with no peer list; the rest with no sales, no coin price, a preferred share, a delisting, or SEC
// statements with an empty line. Rule V comes after every other rule and changes nothing for a stock they value.
//
// V1. Far from the price. The guard of 2026-11-29 (snapshot.js `suspect`) held back any value over 3 times, or under a
//     third of, the price as "nearly always a split the statements have not caught up with". It now holds one back only
//     on evidence of that, and ranks it otherwise. Two tests, both from today's figures:
//     (a) the share counts agree: the market value's count (market value ÷ price, every class) and the statements' count
//         (net income ÷ diluted EPS of the last 12 months) differ by at most 25%. A split or an ADR ratio the statements
//         missed shows here first. No count to compare (no EPS, or EPS zero) fails the test;
//     (b) a model that reads no price history agrees: its industry's P/E or P/S value (today's earnings or sales × the
//         industry's median multiple, models.js peerPE and peerPS) is beyond the same bound on the same side of the price.
//         A split inside the history moves only the own-history models; the industry models cannot see it.
//     Both pass: the value is ranked, and its page says how far it is from the price and that both checks passed. One
//     fails: it is shown, not ranked, and the page names the test that failed with its numbers. Rule L's early values
//     stay not ranked (rule L's own reason: no backtest yet), whatever V1 finds.
// V2. A sector rule whose own model has no value (rule S: gross profit against its own history; rule E or M's producers:
//     fewer than 2 of the 3 through-cycle models): the general method instead, the one every stock without a sector rule
//     gets (the average of the approaches over every model with a value, the outlier guard; aziz.js with the rule set
//     aside). The page says which rule's model could not be read, its reason, and that the general method is used.
// V3. A company its rule values on something its filings do not price (rule B: a drug pipeline; D and N: a technology;
//     M: a mine developer's deposits; P: AI-infrastructure contracts), when it has sales: a value on its sales alone. The
//     average of the approaches over the sales-based models that have a value: P/S against its own history and on this
//     year's forecast, gross profit against its own history (Sales), the sales DCF at a target margin (Cash flow) and its
//     industry's P/S (Its industry); the outlier guard as usual. Earnings, cash-flow and asset models are left out: these
//     are the companies whose earnings do not yet price them. The page says it is what its sales alone are worth, that its
//     pipeline, technology, deposits or contracts are not counted, and keeps the rule's own panel (cash and runway, or
//     contracts). With no sales: no value, and the page says why in one sentence (V6).
// V4. Rule L with no hand-read peer list: its industry's median P/S (models.js peerMedians) on its last 12 months' sales,
//     or, when its SEC quarters do not add up to 12 months, on its latest quarter's sales × 4 (the shape of rule L's own
//     second leg), over every share class (market value ÷ price): the industry approach, as its early valuation, not
//     ranked like every rule-L value.
// V5. Nothing else applies. No price, delisted or over the counter, a crypto-treasury company with no coin price, a
//     preferred share (a fixed claim, not a share of the business), no sales at all, or SEC statements that leave a line
//     empty so that no model can be computed: no value, and the reason already given stays on the page.
// V6. Every V value names its step in `fb` ({ k, line }) on the list row and the stock's page.
// Weights and bounds are the ones already in use (3 times, a third, equal weights within and across approaches); the
// 25% of V1(a) was set here before the run. NOT backtested, like the models it reuses.
import { azizValue, FAMILIES } from './aziz.js'
import { extraModels } from './models.js'
import { PIPELINE, WHO } from './sector.js'

const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length
const $ = (s) => { const c = s.q?.currency; return (x) => `${!c || c === 'USD' ? '$' : `${c} `}${x.toFixed(2)}` }
export const FAR = 3, SHARES_TOL = 0.25
export const SALES_MODELS = ['ps', 'fps', 'pgp', 'rdcf', 'peerPS']
const WHAT = { B: 'its drug pipeline', D: 'its technology', N: 'its technology', M: 'its deposits', ai: 'its contracts' }
const famsOf = (used) => Object.entries(FAMILIES).map(([k, name]) => { const v = used.filter((m) => m.fam === k).map((m) => m.v); return v.length ? { k, name, v: mean(v), n: v.length } : null }).filter(Boolean)

/** V1: null when a value is within 3 times the price either way; else { rank, line } from the two tests. */
export function farCheck(s, az, models = [], rule = null) {
  const c = s.q?.close
  if (rule === 'L' || !(pos(az) && pos(c)) || (az <= FAR * c && az >= c / FAR)) return null
  const q = s.q, m = $(s), up = az > c, ratio = up ? `${(az / c).toFixed(1)} times the price` : `${(c / az).toFixed(1)} times under the price`
  const capSh = pos(q.market_cap_basic) ? q.market_cap_basic / c : null, eps = q.earnings_per_share_diluted_ttm, ni = q.net_income_ttm
  const stSh = Number.isFinite(eps) && eps !== 0 && Number.isFinite(ni) && ni / eps > 0 ? ni / eps : null
  const M = (x) => `${(x / 1e6).toFixed(1)}M`
  if (!capSh || !stSh) return { rank: false, line: `Its Aziz Value, ${m(az)}, is ${ratio}, and its share count cannot be checked (${!capSh ? 'no market value is saved' : 'no profit per share to divide by'}), so a split the statements missed cannot be ruled out: shown, not ranked (rule V1)` }
  const off = Math.abs(capSh / stSh - 1)
  if (off > SHARES_TOL) return { rank: false, line: `Its Aziz Value, ${m(az)}, is ${ratio}, and its share counts disagree: ${M(capSh)} in its market value against ${M(stSh)} in its statements (${(100 * off).toFixed(0)}% apart), as after a split or with an ADR ratio, so it is shown, not ranked (rule V1)` }
  const ind = models.filter((x) => ['peerPE', 'peerPS'].includes(x.k) && pos(x.v))
  const agree = ind.filter((x) => (up ? x.v > FAR * c : x.v < c / FAR))
  if (!agree.length) return { rank: false, line: `Its Aziz Value, ${m(az)}, is ${ratio}, but ${ind.length ? `its industry's multiples, which read no price history, give ${ind.map((x) => `${m(x.v)} (${x.k === 'peerPE' ? 'P/E' : 'P/S'})`).join(' and ')}, within 3 times the price` : 'no industry multiple is there to confirm it'}; the gap may come from its own history, so it is shown, not ranked (rule V1)` }
  return { rank: true, line: `Its Aziz Value, ${m(az)}, is ${ratio}. Checked: its share counts agree (${M(capSh)} and ${M(stSh)}), and its industry's ${agree.map((x) => `${x.k === 'peerPE' ? 'P/E' : 'P/S'} gives ${m(x.v)}`).join(' and its ')}, also ${up ? 'over 3 times' : 'under a third of'} the price. So the models and the market disagree this much; it is ranked (rule V1)` }
}

// the general method's answer with the stock's rule set aside (rule H's cut stays: it is about the history, not a sector)
const general = (s, peers, now) => azizValue({ ...s, sector: null, ai: null }, peers, now)

/** V2-V4: the stock's Aziz Value `a` (aziz.js), with rule V's value when the rules gave none; `fb` says which step. */
export function everyValue(s, a, peers = {}, now = Date.now()) {
  if (pos(a.az) || !pos(s.q?.close) || s.delist || s.treasury) return a
  const rule = a.profile ?? null
  // V2: rule S or E with no value of its own: the general method
  if (rule === 'S' || rule === 'E') {
    const g = general(s, peers, now)
    if (!pos(g.az)) return a
    const own = rule === 'S' ? `rule S values a semiconductor maker on gross profit against its own history, which has no value for it (${String(a.note ?? '').replace(/\.$/, '')})` : `rule E values ${WHO[s.sector?.rule] ?? WHO.E} on its through-cycle models, and ${String(a.note ?? '').replace(/^Fewer/, 'fewer').replace(/, so it has no Aziz Value$/, '')}`
    return { ...g, profile: rule, fb: { k: 'V2', line: `Valued by the general method: ${own}. So its Aziz Value is the average of the approaches over every model with a value, as for a stock with no sector rule (rule V2)` } }
  }
  // V3: valued on cash and runway or on contracts: its sales alone
  if (PIPELINE.includes(rule) || rule === 'ai') {
    if (!(s.q.total_revenue_ttm > 0)) {
      const secRev = s.statements === 'sec' ? s.sec?.why?.revenue ?? (s.sec?.why?.ttm ? `In its SEC filings, ${s.sec.why.ttm}` : null) : null
      return { ...a, note: secRev ? `${a.note}. ${secRev}, so no value on its sales either (rule V5)` : `${a.note}. It has no sales either, so nothing here can value it: its net cash a share is the floor shown (rule V5)`, fb: { k: 'V5', line: null } }
    }
    const g = general(s, peers, now)
    const models = g.models.map((m) => (SALES_MODELS.includes(m.k) && pos(m.v) ? { ...m, used: true, why: null } : { ...m, used: false, why: m.why ?? `Not counted in a value on sales alone (rule V3): ${WHAT[rule]} is what its earnings do not yet show` }))
    const live = models.filter((m) => m.used)
    if (live.length >= 3) {
      const med = median(live.map((m) => m.v))
      for (const m of live) if (m.v > FAR * med || m.v < med / FAR) Object.assign(m, { used: false, why: `Left out of the average: ${$(s)(m.v)} is ${m.v > med ? 'more than 3 times' : 'under a third of'} the middle value of its ${live.length} sales models (${$(s)(med)})` })
    }
    const used = models.filter((m) => m.used)
    if (!used.length) return { ...a, note: `${a.note}. No sales model has a value for it either, so it is not valued here (rule V3)`, fb: { k: 'V5', line: null } }
    const families = famsOf(used)
    return { az: mean(families.map((x) => x.v)), used: used.length, families, note: null, models, profile: rule,
      fb: { k: 'V3', line: `Valued on its sales alone: ${WHAT[rule]} is not priced by its filings (${rule === 'ai' ? 'rule P' : `rule ${rule}`}), so this is what its sales are worth at its own and its industry's sales multiples; ${WHAT[rule]} is not counted (rule V3)` } }
  }
  // V4: rule L with no peer list: its industry's P/S
  if (rule === 'L') {
    const x = extraModels(s, peers, now).peerPS, ps = peers[s.q.industry]?.ps, sh = pos(s.q.market_cap_basic) ? s.q.market_cap_basic / s.q.close : null
    const lq = (s.sec?.young?.q ?? []).filter((r) => pos(r.rev)).sort((a1, b1) => (a1.end < b1.end ? -1 : 1)).at(-1)
    const v = pos(x?.v) ? x.v : lq && pos(ps) && sh ? (4 * lq.rev * ps) / sh : null
    const p = { k: 'peerPS', name: "Its industry's P/S", fam: 'peers', v, used: pos(v), why: null }
    if (!pos(p.v)) return a
    const base = pos(x?.v) ? "its last 12 months' sales" : `its latest quarter's sales × 4 (${lq.q}, ended ${lq.end}: its SEC quarters do not add up to 12 months)`
    const models = a.models.map((m) => (m.k === 'peerPS' ? { ...p, used: true, why: null } : m))
    return { ...a, az: p.v, used: 1, families: famsOf([p]), note: null, models, fb: { k: 'V4', line: `An early valuation on its industry's P/S: rule L needs a hand-read list of listed peers, with a reason for each, and none exists for it yet, so its industry's median P/S (${ps?.toFixed(2) ?? 'as in its key numbers'}×) on ${base} stands in; not ranked, like every rule-L value (rule V4)` } }
  }
  return a
}
