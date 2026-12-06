// The Sectors page (2026-12-02): the owner's US stocks grouped by the valuation backtest's 12 groups, so that a sector
// means the same thing here as in the backtest, the sector rules and the analysts' view. Built by snapshot.js
// (`sectors`, and `gp` on each stock row) from data the snapshot already has; nothing is fetched.
//
// RULES, written here before the first run on the owner's list (nothing below was tuned on it):
// R1 Group. The backtest's 12 groups (scripts/backtest/valuation-bt.js GROUPS and groupOf, PROTOCOL-VALUATION-BACKTEST.md
//    §3): the 10 SIC groups, OTHER (any other SIC) and PIPE (a company today's method leaves without a value by rule B,
//    D, N or M, whatever its SIC; views.js reads PIPE the same way). The SIC is the company's SEC submissions record:
//    the statements' (`vf.sic`), else the sector rules' row (`sector.sic`), else the SIC sector.js read for every US
//    stock (`sic`). A stock with no SIC (every Saudi stock, a US stock with no SEC company number) is in no group, and the
//    page says how many and why. TradingView's sector is never used to group: its sectors cut across the SIC groups.
// R2 Price against Aziz Value: c / Aziz Value - 1, only for a stock with a ranked Aziz Value (the list's own rule: a
//    value, a price and not set aside as suspect). A group's middle stock (the median) is shown when at least MIN = 5 of
//    its stocks are ranked; under that, its count and the reason. Below and above count every ranked stock.
// R3 The rotation graph's fund for a group, by the industries its label names (the SPDR funds follow GICS sectors):
//    SW XLK; SEMI XLK; PHARMA XLV; AERO XLI and XLY (vehicles); HW XLI and XLK (computer hardware); MED XLV; RES XLE and
//    XLB; FIN XLF and XLRE; UTIL XLU and XLC (telecom); CONS XLY and XLP; OTHER and PIPE none (no one industry). Each fund's
//    quadrant and weeks in it are the rotation graph's own (rrg.js rrgPanel). A single stock can sit in another fund.
// R4 The sector's own P/E against its history: the stocks page's sector P/E series (scripts/sector-pe.js,
//    pages/sector-pe.json; TradingView's sectors and industries, total market value over total profit of the profitable
//    members, monthly). A group takes the TradingView industry holding the most of its stocks when that industry has a
//    series and holds at least half of them; else the TradingView sector the same way; else no P/E, with the largest
//    sector's share as the reason. "Rank": the share of its past months with a lower P/E (sector-pe.js). Descriptive:
//    never tested as a signal.
// R5 The valuation rule each stock is under, as Aziz Value applied it (aziz.js profile): B, D, N, M (before profits),
//    E and Mp (through-cycle; Mp is rule E's producer arm), S, L, P (AI infrastructure), T (crypto treasury); F when none
//    of those applies and the engine's profile is Financial; else today's method. One line each says why (RULES).
// R6 The analysts' view (views.js talkView): the methods its SIC gives (talkKind; the count of its stocks per method),
//    how many have a value in that view, and the 2010-2025 test's line for the group (views.js talkTestLine).
// R7 Titles. Value: the group whose middle stock is priced furthest below its Aziz Value (else the closest above, said
//    as such). History: the matched group with the lowest rank (when even that is above the middle, said as such).
//    Groups: the group holding the most stocks. Rules: how many grouped stocks are under a rule other than today's method.
import { GROUPS, groupOf } from '../backtest/valuation-bt.js'
import { PIPELINE, NOTE } from './sector.js'
import { SECTOR as FUND_NAME } from './rrg.js'
import { SAID, talkTestLine } from './views.js'

export const MIN = 5
export const NAMES = { ...Object.fromEntries(GROUPS.map(([k, label]) => [k, label])), OTHER: 'Other industries', PIPE: 'Companies before profits' }
export const SHORT = { SW: 'Software', SEMI: 'Semiconductors', PHARMA: 'Pharma & biotech', AERO: 'Aerospace & vehicles', HW: 'Machinery & hardware', MED: 'Medical & instruments', RES: 'Oil, gas & mining', FIN: 'Financials & property', UTIL: 'Utilities & telecom', CONS: 'Consumer', OTHER: 'Other industries', PIPE: 'Before profits' } // the charts' labels
export const SIC_TEXT = { ...Object.fromEntries(GROUPS.map(([k, , r]) => [k, `SIC ${r.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ')}`])), OTHER: 'any other SIC', PIPE: 'any SIC, before profits (rules B, D, N, M)' }
export const ORDER = [...GROUPS.map(([k]) => k), 'OTHER', 'PIPE']
export const GROUP_FUNDS = { SW: ['XLK'], SEMI: ['XLK'], PHARMA: ['XLV'], AERO: ['XLI', 'XLY'], HW: ['XLI', 'XLK'], MED: ['XLV'], RES: ['XLE', 'XLB'], FIN: ['XLF', 'XLRE'], UTIL: ['XLU', 'XLC'], CONS: ['XLY', 'XLP'], OTHER: [], PIPE: [] }
export const RULES = {
  B: `${NOTE.B}: a drug developer before steady profits has no Aziz Value and is not ranked; its cash and runway are shown`,
  D: `${NOTE.D}: a deep-tech company before steady profits has no Aziz Value and is not ranked; its cash and runway are shown`,
  N: `${NOTE.N}: a new-energy hardware maker before steady profits has no Aziz Value and is not ranked; its cash and runway are shown`,
  M: `${NOTE.M}: a mine developer has no Aziz Value and is not ranked; its cash and runway are shown`,
  E: 'An oil and gas producer or refiner: the plain average of three through-cycle models (10-year average earnings, 10-year average margin, its own P/S), so one year of oil prices does not set the value',
  Mp: 'A metal or uranium producer: the same three through-cycle models as rule E',
  S: 'A semiconductor or electronic-component maker: gross profit against its own history alone, which came closest to the price a year later in the 2010–2025 test',
  L: 'Listed recently: an early valuation against listed peers on its sales, not ranked until a backtest supports the rule',
  P: 'An AI-infrastructure company: valued on its contracts, not its past; no Aziz Value',
  T: 'A crypto-treasury company: worth the coins it holds less what it owes',
  F: "A bank or insurer (by its SEC SIC code): the cash-flow and net-cash models are not counted, since its cash moves with deposits and loans and belongs to its clients",
  '-': 'The average of the valuation approaches that have a value, with no sector rule',
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }
const r4 = (x) => (Number.isFinite(x) ? +x.toFixed(4) : null)

/** R1: a computed stock's SIC, or null. */
export const sicOf = (s) => +(s.vf?.sic ?? s.sector?.sic ?? s.sic ?? 0) || null
/** R1: the stock's group key, or null when it has none. `rule` is the rule Aziz Value applied (R5's code). */
export function groupKey(s, rule) {
  if (s.market !== 'us') return null
  if (PIPELINE.includes(rule)) return 'PIPE'
  const c = sicOf(s)
  return c ? groupOf(c) : null
}
/** R5: the rule code from azizValue's profile, the sector row and the engine's profile. */
export function ruleCode(s, profile) {
  if (profile === 'ai') return 'P'
  if (profile === 'treasury') return 'T'
  if (profile === 'E') return s.sector?.rule === 'Mp' ? 'Mp' : 'E'
  if (profile) return profile
  return s.fair?.profile === 'Financial' ? 'F' : '-'
}

/** R4: the sector P/E series matched to a group's members [{ tvi, tvs }], or { none }. */
export function peMatch(members, pe) {
  if (!pe?.groups?.length) return { none: "The stocks page's sector P/E series is not saved" }
  const n = members.length, top = (field, kind) => {
    const c = new Map()
    for (const m of members) if (m[field]) c.set(m[field], (c.get(m[field]) ?? 0) + 1)
    return [...c].filter(([k]) => pe.groups.some((g) => g.kind === kind && g.key === k)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? null
  }
  for (const [field, kind] of [['tvi', 'industry'], ['tvs', 'sector']]) {
    const t = top(field, kind)
    if (t && 2 * t[1] >= n) { const g = pe.groups.find((x) => x.kind === kind && x.key === t[0]); return { kind, key: t[0], held: t[1], of: n, now: g.pe.at(-1), rank: r4(g.rank), p10: g.p10, p50: g.p50, p90: g.p90 } }
  }
  const c = new Map(); for (const m of members) if (m.tvs) c.set(m.tvs, (c.get(m.tvs) ?? 0) + 1)
  const big = [...c].sort((a, b) => b[1] - a[1])[0]
  if (big && 2 * big[1] >= n) return { none: `Its TradingView sector, ${big[0]} (${big[1]} of its ${n} stocks), has no P/E series on the stocks page` }
  return { none: big ? `No TradingView sector holds half of its stocks (the largest, ${big[0]}, holds ${big[1]} of ${n}), so no one sector P/E stands for it` : 'Its stocks carry no TradingView sector' }
}

/**
 * The page's panel. rows: one per stock [{ m (market), gp, d (price / Aziz Value - 1, ranked only, else null), rk, tvs,
 * tvi, kind (talk kind or null), vv (has a value in the analysts' view) }]; rrg: rrgPanel's output; pe: sector-pe.json.
 */
export function sectorsPanel(rows, { rrg = null, pe = null } = {}) {
  const us = rows.filter((r) => r.m === 'us'), grouped = us.filter((r) => r.gp)
  const funds = new Map((rrg?.funds ?? []).map((f) => [f.k, f]))
  const groups = ORDER.map((k) => {
    const mem = grouped.filter((r) => r.gp === k)
    if (!mem.length) return null
    const ds = mem.map((r) => r.d).filter((d) => d != null), rk = new Map(), kinds = new Map()
    for (const r of mem) rk.set(r.rk, (rk.get(r.rk) ?? 0) + 1)
    for (const r of mem) if (r.kind) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1)
    return {
      k, name: NAMES[k], short: SHORT[k], sic: SIC_TEXT[k], n: mem.length, ranked: ds.length, below: ds.filter((d) => d < 0).length, above: ds.filter((d) => d > 0).length,
      med: ds.length >= MIN ? r4(median(ds)) : null,
      medWhy: ds.length >= MIN ? null : k === 'PIPE' ? 'Companies before profits have no Aziz Value by rule' : `Only ${ds.length} of its stocks ${ds.length === 1 ? 'has' : 'have'} a ranked Aziz Value, under the ${MIN} a middle value needs`,
      rules: [...rk].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
      funds: GROUP_FUNDS[k].map((f) => (funds.has(f) ? { k: f, name: FUND_NAME[f], q: funds.get(f).q, weeks: funds.get(f).weeks } : { k: f, name: FUND_NAME[f], q: null })),
      pe: peMatch(mem, pe),
      view: { kinds: [...kinds].sort((a, b) => b[1] - a[1]).map(([kd, c]) => [SAID[kd] ?? kd, c]), offered: mem.filter((r) => r.kind).length, valued: mem.filter((r) => r.vv).length, test: talkTestLine(k) },
    }
  }).filter(Boolean)
  const allD = grouped.map((r) => r.d).filter((d) => d != null)
  const out = { sa: rows.filter((r) => r.m !== 'us').length, nosic: us.length - grouped.length }
  const ruled = grouped.filter((r) => r.rk !== '-').length
  return { groups, n: grouped.length, us: us.length, out, all: { ranked: allD.length, med: r4(median(allD)) }, ruled, rules: RULES, min: MIN,
    peSrc: pe ? { asOf: pe.asOf, first: pe.first, stocks: pe.stocks } : null, week: rrg?.week ?? null, titles: titles(groups, grouped.length, ruled) }
}

const pc0 = (x) => `${Math.abs(100 * x).toFixed(0)}%`
const lc = (s) => s.replace(/^./, (c) => c.toLowerCase())
/** R7. */
export function titles(groups, n, ruled) {
  const v = groups.filter((g) => g.med != null).sort((a, b) => a.med - b.med)[0]
  const value = !v ? `No sector has ${MIN} stocks with a ranked Aziz Value yet`
    : v.med < 0 ? `${v.name} is the cheapest sector against Aziz Value: its middle stock is priced ${pc0(v.med)} below`
      : v.med === 0 ? `No sector's middle stock is priced below its Aziz Value; ${lc(v.name)} sits at it` : `No sector's middle stock is priced below its Aziz Value; ${lc(v.name)} is closest, at ${pc0(v.med)} above`
  const h = groups.filter((g) => g.pe?.rank != null).sort((a, b) => a.pe.rank - b.pe.rank || a.k.localeCompare(b.k))[0]
  const history = !h ? "No sector's stocks match a sector P/E history"
    : h.pe.rank < 0.5 ? `${h.name} is the cheapest sector against its own history: its P/E of ${h.pe.now} is lower than in ${pc0(1 - h.pe.rank)} of its months`
      : `Every sector's P/E is above the middle of its own history; ${lc(h.name)} is lowest, higher than in ${pc0(h.pe.rank)} of its months`
  const big = [...groups].sort((a, b) => b.n - a.n)[0]
  const most = big ? `${big.name} holds the most of the list: ${big.n} of the ${n} grouped US stocks` : 'No US stock is in a group yet'
  const rules = `${ruled} of the ${n} grouped US stocks are valued under a sector rule; the rest by today's method`
  return { value, history, groups: most, rules }
}
