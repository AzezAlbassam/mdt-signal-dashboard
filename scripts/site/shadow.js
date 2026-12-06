// Shadow mode of compute.cjs (`--statements <dir>`): the stocks page computed on the SEC statements
// (scripts/sec/load-statements.js, <dir>/stocks/*.json) instead of TradingView's saves, for the comparison the owner sees
// before the site switches. The default path never loads this file. Rules, written before the first run:
//   which stocks   every symbol with a file in <dir>/stocks (the 10-K/10-Q filers). Foreign filers (20-F/40-F/6-K)
//                  and everything else keep today's data.
//   statements     q/<sym>.fq and cache/<sym>.fin are replaced field by field with the SEC series of the same name:
//                  revenue, gross_profit, net_income, eps (diluted), fcf, ebitda; total_debt is the SEC's borrowings
//                  PLUS its lease liabilities (TradingView's total debt holds leases; statements.js keeps them apart).
//                  POST-HOC (2026-12-01, after the first shadow runs): a company whose latest 10-K tags no borrowings is
//                  debt-free: in a period with a balance sheet (leases or total assets filed) its borrowings count 0, as
//                  TradingView's total debt is then its leases. Reading it as "not reported" took the net cash per share
//                  away from debt-free companies (45 stocks lost every model value, most of them pre-revenue ones whose
//                  only value is their cash). When the latest 10-K tags borrowings, a period without them stays null:
//                  counting 0 there gave Oracle a net debt of $6.7B for $132B (its 10-Qs tag no borrowings). The second
//                  run's rule (debt-free = no borrowings in any period) left 116 stocks without a net debt, most of them
//                  companies that had repaid an old loan.
//                  POST-HOC (2026-12-01, after the comparison of Aziz Value on SEC statements): (1) EPS goes in
//                  unrounded (net income to common / diluted weighted shares) when it rounds to the filed cents, as
//                  TradingView keeps it, else the filed figure (epsValue): the engine's share history is net income /
//                  EPS, and on the cents alone a small EPS moved it by a quarter or more. (2) A latest 10-K that tags
//                  borrowings of 0 is debt-free as well (a memory maker repaid its loans; its next 10-Q tags none).
//                  Only the SEC's numbers go in ({ value }), no TradingView value is kept beside them: a field the SEC
//                  output lacks for a period is null there, and the engine treats it as not reported.
//                  POST-HOC (2026-12-01, second round, the coordinator's decisions): (3) in a period with discontinued
//                  operations the models value on continuing-operations EPS (statements.js eps_continuing): `eps` is
//                  that figure, labelled basis 'continuing operations', with the headline total beside it (`total`);
//                  `net_income` is then continuing EPS x diluted shares (labelled the same way, the total beside it), so
//                  the engine's share count (net income / EPS) stays a share count (Occidental's Q1 2026: 3.13 total
//                  with the OxyChem sale, 0.05 from continuing operations). (c) A value the SEC output left empty
//                  carries its reason (`why`: the loader's refusal, or why no continuing EPS) for the page to show
//                  instead of a number. `sources.ebitda` is the definition of EBITDA in one line (statements.js
//                  EBITDA_DEF), the page's source line for it.
//                  POST-HOC (2026-12-01, the switch: SEC statements become the site's default, and every value missing
//                  in the SEC data must show its reason): (d) an empty cell the loader gave no reason for gets one from
//                  what the same period holds (emptyWhy: no revenue tagged, no cost of revenue, no cash from operations,
//                  no capex line, no operating income or D&A ...). (e) secInfo(sec) is what the site says about the
//                  stock's SEC statements: the newest filing read, the EBITDA definition, and per line the sentence for
//                  its first empty cell in the twelve months' quarters or the latest fiscal year (compute.cjs: `s.sec`).
//                  The site's models and key numbers say that sentence where their input is missing (aziz.js secWhy,
//                  snapshot.js keyNumbers).
//                  POST-HOC (2026-12-01, fourth round): (f) in a period with discontinued operations and no diluted share
//                  count, net income is net income to common less discontinued operations (continuing EPS's numerator),
//                  not empty; an empty continuing EPS says the loader's own reason when it refused it.
//                  POST-HOC (2026-12-02, the foreign filers' second round): a company that reports HALF YEARS (a foreign
//                  filer whose file says foreign.freq 'half-year', its halves in `fh`: scripts/sec/foreign-statements.js) has
//                  no quarters: q.fq is left empty (the engine then reads its fiscal years, never a quarter made up from a
//                  half), and the quote's twelve months are its last two half years, consecutive, added up (halfTtm:
//                  labelled 'H1 2026 + H2 2025'); debt and cash are those of the latest balance sheet at or before the newer
//                  half's end. secInfo says the twelve months are two half years.
//   window         the same years and quarters the TradingView save covered (from its first label on; with no save,
//                  the last 16, the page's own length), so a longer SEC history does not move a median by itself.
//   period ends    cache.fyEnd and q.fqEnd are the SEC's last fiscal-year and quarter ends; fetchedAt is when the SEC
//                  statements were read (their `at`), which the "Interesting" signal compares with the last report date.
//   left as saved  prices (px), the quote's price, share counts, market value, P/B, ROE, dividends and forecasts,
//                  `extra` (dividend and total-asset histories for the snowflake), every other collection.
//   the quote      its twelve-month figures from statements are the SEC's last four consecutive quarters (the newest
//                  with revenue, EPS or net income, as the engine's ttmFromQuarters): EPS (the four diluted EPS
//                  added), net income, revenue, free cash flow, operating income, gross margin; total debt (with
//                  leases), cash and short-term investments and net debt at that quarter's end. P/E, P/S and P/FCF are
//                  then the close (market value) over them, as engine freshQuote() does; none when not positive.
//                  Without four consecutive SEC quarters every one of these figures is null (none is kept from
//                  TradingView), and the page and the models then read them as not reported.
import fs from 'node:fs'
import path from 'node:path'
import { youngFacts } from './young.js'

// (POST-HOC 2026-12-02: diluted_shares too, the filed weighted count the engine's parseFundamentals takes where net income /
// EPS gives no share count)
export const FIELDS = ['revenue', 'gross_profit', 'net_income', 'eps', 'fcf', 'ebitda', 'total_debt', 'diluted_shares']
const val = (x) => (Number.isFinite(x?.value) ? x.value : null)
/** The EPS the engine reads (POST-HOC 2026-12-01): the unrounded figure (net income to common / diluted weighted shares)
 *  when it rounds to the filed cents, as TradingView keeps it, else the filed figure. The engine's share history is net
 *  income / EPS: on the cents alone it moved a company with a small EPS by up to 25% a year (0.01 a share). */
export const epsValue = (x) => {
  const e = val(x), u = x?.unrounded
  if (e == null || !Number.isFinite(u)) return e
  return x.derived || Math.abs(u - e) <= 0.005 / (x.split ?? 1) + 1e-9 ? u : e
}
const num = (k, x) => (k === 'eps' ? epsValue(x) : val(x))
const disc = (series, i) => { const d = val(series.discontinued?.[i]); return d != null && d !== 0 }
/** One cell of the page's documents: { value } (and `why` when empty); EPS and net income on continuing operations in a
 *  period with discontinued operations, the headline total beside them */
export function cell(k, series, i, free) {
  if (k === 'total_debt') return { value: debtAt(series, i, free) }
  const x = series[k]?.[i]
  if ((k === 'eps' || k === 'net_income') && disc(series, i)) {
    const e = epsValue(series.eps_continuing?.[i]), sh = val(series.diluted_shares?.[i]), nic = val(series.net_income_common?.[i]), d = val(series.discontinued?.[i])
    // POST-HOC (2026-12-01, fourth round): without a diluted share count (or a continuing EPS), net income is continuing
    // EPS's own numerator, net income to common less discontinued operations: a company that tags only basic weighted
    // shares had every year's net income empty beside its filed net income
    const value = k === 'eps' ? e : e != null && sh > 0 ? e * sh : nic != null && d != null ? nic - d : null
    return { value, basis: 'continuing operations', total: num(k, x), ...(value == null ? { why: k === 'eps' ? series.eps_continuing?.[i]?.refused ?? 'discontinued operations in the period, and no continuing-operations EPS filed or derivable' : 'discontinued operations in the period, and no net income to common to take them from' } : {}) }
  }
  const value = num(k, x)
  // POST-HOC 2026-12-02: the engine takes the filed diluted count as the period's shares (engine/fairvalue.js filedCount),
  // so a count that is not the filed EPS's own denominator is marked and the engine keeps net income / EPS: net income to
  // common over it must give the filed diluted EPS within 0.8x-1.25x (a two-class company whose tag holds one class's
  // count: 35M against 118M over both). Not tested under 10 cents of EPS, where the cents alone are that far off.
  if (k === 'diluted_shares' && value > 0) {
    const nic = val(series.net_income_common?.[i]), e = epsValue(series.eps?.[i]), r = nic != null && Math.abs(e ?? 0) >= 0.1 ? nic / value / e : null
    if (r != null && !(r >= 0.8 && r <= 1.25)) return { value, notEpsBasis: `net income to common over this count is ${r.toFixed(2)}x the filed diluted EPS, so it is not the denominator of that EPS` }
  }
  return value == null ? { value, why: x?.refused ?? x?.missing ?? emptyWhy(k, series, i) } : { value }
}
/** POST-HOC (2026-12-01, the switch: every value missing in the SEC data shows its reason): why a cell the loader left
 *  empty without a reason of its own is empty, from what the same period holds; null when nothing is known to say. */
export function emptyWhy(k, series, i) {
  const has = (f) => val(series[f]?.[i]) != null, own = (f) => series[f]?.[i]?.refused ?? series[f]?.[i]?.missing
  const why = {
    revenue: () => 'no revenue is tagged that the loader reads (none under the standard revenue elements, none mapped from the filing\'s own)',
    gross_profit: () => own('revenue') ?? (!has('revenue') ? 'no revenue is tagged, so no gross profit' : own('cost_of_revenue') ?? 'no cost of revenue is tagged, so no gross profit'),
    net_income: () => 'no net income is tagged',
    eps: () => (!has('net_income') ? 'no net income is tagged, so no EPS' : !has('diluted_shares') ? 'no diluted EPS and no diluted share count are tagged' : 'no diluted EPS is tagged'),
    fcf: () => (!has('cfo') ? own('cfo') ?? 'no cash from operations is tagged, so no free cash flow' : own('capex') ?? 'no capital expenditure line is read, so no free cash flow'),
    ebitda: () => (!has('operating_income') ? own('operating_income') ?? 'no operating income is tagged, so no EBITDA' : own('da') ?? 'no depreciation and amortisation is tagged, so no EBITDA'),
    operating_income: () => 'no operating income is tagged',
  }[k]
  return why ? why() : null
}

// the names the page's sentences use for the lines (secInfo)
const LINE = { revenue: 'sales', gross_profit: 'gross profit', net_income: 'net income', eps: 'diluted EPS', fcf: 'free cash flow', ebitda: 'EBITDA', operating_income: 'operating income', total_debt: 'debt', cash_sti: 'cash and short-term investments' }
/** What the site says about a stock's SEC statements (POST-HOC 2026-12-01, the switch; compute.cjs attaches it as
 *  `s.sec`, snapshot.js and aziz.js read it): { at, latest: { form, end, filed, accn }, ebitda (the definition),
 *  why: { <line>: the sentence for the first empty cell, newest first, among the four quarters of the twelve months
 *  (secTtm) and the latest fiscal year; `fin`: no fiscal year; `ttm`: no four consecutive quarters }, hist: { <line>:
 *  the sentence for the newest empty cell among the last 6 fiscal years, the history the models' usual multiples read } }. */
export function secInfo(sec, free = debtFree(sec)) {
  const half = isHalf(sec)
  const q = (half ? sec.fh : sec.fq) ?? { labels: [], ends: [], series: {} }, y = sec.fin ?? { labels: [], ends: [], series: {} }, why = {}, hist = {}
  const t = half ? halfTtm(sec, free) : secTtm(q, free), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  // a period by its end date (the labels are calendar quarters; a fiscal quarter can end in another month)
  const on = (d, l) => (d ? `${+d.slice(8, 10)} ${M[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : l)
  if (!t.secTtm) why.ttm = half ? `the last twelve months cannot be added up: no two consecutive half years with results up to the half year ended ${on(q.ends?.at(-1), q.labels.at(-1))}` : q.labels.length ? `the last twelve months cannot be added up: no four consecutive quarters with results up to the quarter ended ${on(q.ends?.at(-1), q.labels.at(-1))}` : 'the last twelve months cannot be added up: no quarter is filed'
  if (half && t.secTtm) why.halves = `It reports half years, not quarters: its last twelve months are the half years ${t.secTtm.from} and ${t.secTtm.to} added up`
  const bare = sec.tenKNoXbrl?.at(-1) // POST-HOC (fourth round): a 10-K filed without XBRL data is not "no 10-K yet"
  if (!y.labels.length) why.fin = bare ? `its annual report (10-K for the year ended ${on(bare.period)}, filed ${on(bare.filed)}) was filed without XBRL data, so the SEC's data holds no fiscal year to value` : 'its SEC filings hold no annual report (10-K) yet, so there is no fiscal year to value'
  const qi = t.secTtm ? (half ? [1, 0] : [3, 2, 1, 0]).map((d) => q.labels.indexOf(t.secTtm.to) - d).reverse() : []
  for (const k of Object.keys(LINE)) {
    // (the half years hold the flows only; a half-year reporter's EBITDA and debt are read from its fiscal years)
    const spots = [...(half && !HALF_LINES.has(k) ? [] : qi).map((i) => [q, i, `the ${half ? 'half year' : 'quarter'} ended ${on(q.ends?.[i], q.labels[i])}`]), ...(y.labels.length ? [[y, y.labels.length - 1, `the fiscal year ended ${on(y.ends?.at(-1), y.labels.at(-1))}`]] : [])]
    for (const [h, i, label] of spots) {
      const c = cell(k, h.series, i, free)
      if (c.value == null) { why[k] = `In its SEC filings, ${LINE[k]} for ${label} is left empty: ${c.why ?? (k === 'total_debt' ? 'no borrowings are tagged for that date' : 'not tagged')}`; break }
    }
    for (let i = y.labels.length - 1; i >= Math.max(0, y.labels.length - 6); i--) {
      const c = cell(k, y.series, i, free)
      if (c.value == null) { hist[k] = `In its SEC filings, ${LINE[k]} for the fiscal year ended ${on(y.ends?.[i], y.labels[i])} is left empty: ${c.why ?? (k === 'total_debt' ? 'no borrowings are tagged for that date' : 'not tagged')}`; break }
    }
  }
  // a bank, broker or insurer has no free cash flow by the loader's rule: said so, not as a missing line
  if (['bank', 'broker', 'insurer'].includes(sec.kind)) for (const o of [why, hist]) if (o.fcf) o.fcf = 'No free cash flow is worked out for a bank, broker or insurer: its cash moves with deposits, loans and policies, so capital expenditure is not read from its SEC filings'
  // the newest filing the statements were read from: the latest quarter's cells (a derived quarter: the filings it came from)
  const i = q.labels.length - 1, rows = i < 0 ? [] : ['net_income', 'revenue', 'eps', 'cfo'].flatMap((k) => { const x = q.series[k]?.[i]; return x ? [x, ...(Array.isArray(x.from) ? x.from.filter((f) => typeof f === 'object') : [])] : [] }).filter((x) => x.filed && x.accn)
  const top = rows.sort((a, b) => b.filed.localeCompare(a.filed))[0]
  const end = q.ends?.[i] ?? null, latest = top ? { form: top.form ?? (end && end === y.ends?.at(-1) ? '10-K' : '10-Q'), end, filed: top.filed, accn: top.accn } : null
  // rule L (scripts/site/young.js): fewer than 2 fiscal years, so what that rule needs; else null
  return { at: sec.at ?? null, latest, ebitda: sec.meta?.ebitda?.definition ?? null, why, hist, young: youngFacts(sec) }
}
const toUnix = (d) => (d ? Date.parse(d + 'T00:00:00Z') / 1000 : null)
const qn = (l) => { const m = /^Q([1-4]) (\d{4})$/.exec(l ?? ''); return m ? +m[2] * 4 + +m[1] : null }

/** SEC total debt as TradingView counts it: borrowings + lease liabilities (none tagged: 0). Borrowings not tagged
 *  count 0 only for a debt-free company (`free`: none in its latest 10-K) in a period with a balance sheet. */
const debtAt = (series, i, free) => {
  const d = val(series.total_debt?.[i]), l = val(series.leases?.[i])
  return d == null && (!free || (l == null && val(series.total_assets?.[i]) == null)) ? null : (d ?? 0) + (l ?? 0)
}
/** no borrowings tagged at the latest fiscal year end (the latest 10-K), or borrowings of 0 there (POST-HOC 2026-12-01:
 *  a memory maker repaid its loans and tagged 0; its next 10-Q tags none, and that is not "not reported") */
export const debtFree = (sec) => !(val(sec.fin?.series?.total_debt?.at(-1)) > 0)

/** One SEC history ({ labels, ends, series }) in the page's shape, kept to indexes `keep`. */
function shape(h, keep, free) {
  return { labels: keep.map((i) => h.labels[i]), series: Object.fromEntries(FIELDS.map((k) => [k, keep.map((i) => cell(k, h.series, i, free))])) }
}

/** The indexes of `labels` on or after TradingView's first label (`first`), else the last 16. */
function windowOf(labels, first, order) {
  const all = labels.map((_, i) => i)
  if (first == null || order(first) == null) return all.slice(-16)
  return all.filter((i) => order(labels[i]) != null && order(labels[i]) >= order(first))
}

/** The page's documents q/<sym> and cache/<sym> with the SEC series in place of TradingView's. */
export function secDocs(sym, tvQ, tvCache, sec) {
  const fy = windowOf(sec.fin.labels, tvCache?.fin?.labels?.[0], (l) => (Number.isInteger(+l) ? +l : null))
  const fq = isHalf(sec) ? [] : windowOf(sec.fq.labels, tvQ?.fq?.labels?.[0], qn) // (a half-year reporter: no quarters)
  const free = debtFree(sec), fin = fy.length ? shape(sec.fin, fy, free) : null, at = Date.parse(sec.at ?? '') || null
  const sources = sec.meta?.ebitda?.definition ? { sources: { ebitda: sec.meta.ebitda.definition } } : {}
  const cache = { ...(tvCache ?? { sym }), ...sources, fin, fyEnd: fy.length ? toUnix(sec.fin.ends[fy.at(-1)]) : null, missing: !fin, ...(at ? { fetchedAt: at } : {}), statements: 'sec' }
  const q = { ...(tvQ ?? { sym }), ...sources, fq: fq.length ? shape(sec.fq, fq, free) : null, fqEnd: fq.length ? toUnix(sec.fq.ends[fq.at(-1)]) : isHalf(sec) ? toUnix(sec.fh?.ends?.at(-1)) : null, ...(at ? { fetchedAt: at } : {}), statements: 'sec' }
  return { q, cache }
}

export const TTM_FIELDS = ['earnings_per_share_diluted_ttm', 'net_income_ttm', 'total_revenue_ttm', 'free_cash_flow_ttm', 'oper_income_ttm', 'gross_margin', 'total_debt_fq', 'cash_n_short_term_invest_fq', 'net_debt_fq']

/** The quote's twelve-month statement figures from the SEC quarters; all null without four consecutive quarters. */
export function secTtm(fq, free = false) {
  const none = { ...Object.fromEntries(TTM_FIELDS.map((k) => [k, null])), secTtm: null }
  const s = fq?.series ?? {}, n = (fq?.labels ?? []).map(qn)
  let i = n.length - 1
  while (i >= 0 && val(s.revenue?.[i]) == null && val(s.eps?.[i]) == null && val(s.net_income?.[i]) == null) i -= 1
  if (i < 3 || n[i] - n[i - 3] !== 3 || new Set(n.slice(i - 3, i + 1)).size !== 4) return none
  const w = [i - 3, i - 2, i - 1, i]
  const sum = (k) => { const v = w.map((j) => cell(k, s, j, free).value); return v.every((x) => x != null) ? v.reduce((a, b) => a + b, 0) : null }
  const rev = sum('revenue'), gp = sum('gross_profit'), debt = debtAt(s, i, free), cash = val(s.cash_sti?.[i])
  return {
    earnings_per_share_diluted_ttm: sum('eps'), net_income_ttm: sum('net_income'), total_revenue_ttm: rev, free_cash_flow_ttm: sum('fcf'),
    oper_income_ttm: sum('operating_income'), gross_margin: gp != null && rev > 0 ? (100 * gp) / rev : null,
    total_debt_fq: debt, cash_n_short_term_invest_fq: cash, net_debt_fq: debt != null && cash != null ? debt - cash : null,
    secTtm: { from: fq.labels[i - 3], to: fq.labels[i], end: fq.ends?.[i] ?? null },
  }
}

/** POST-HOC 2026-12-06 (the owner's decision on the valuation history; the rule is in scripts/site/zones.js, "history"): the
 *  twelve-month figures as investors had them, one step a day a results filing first made a quarter public (`fq.filed`,
 *  statements.js firstFiled; none: the quarter's end + 45 days, or + 75 for a fiscal year's last quarter), each step the
 *  secTtm above of the quarters public by that day. A step: { d: public from (YYYY-MM-DD), end: its last quarter's end,
 *  pe: EPS, ps: revenue, pfcf: free cash flow (the twelve months'), n: the share count, the twelve months' net income /
 *  EPS as a fiscal year's count is (EPS at least 0.05 either way), else the last quarter's diluted count when that
 *  quarter's EPS stands beside it (POST-HOC 2026-12-06, after the first run on the list: a count with no EPS was a count
 *  tagged in thousands, 23,075 for 23 million shares) }. A half-year reporter: none. */
export function ttmSteps(sec) {
  const fq = sec?.fq
  if (!fq?.labels?.length || !fq.ends || isHalf(sec)) return []
  const free = debtFree(sec), fy = (sec.fin?.ends ?? []).map(toUnix), plus = (e, n) => new Date((toUnix(e) + n * 86400) * 1000).toISOString().slice(0, 10)
  const day = fq.ends.map((e, i) => fq.filed?.[i] ?? plus(e, fy.some((f) => Math.abs(f - toUnix(e)) < 8 * 86400) ? 75 : 45))
  const out = []
  for (const d of [...new Set(day)].sort()) {
    const keep = day.map((x, i) => (x <= d ? i : -1)).filter((i) => i >= 0)
    const sub = { labels: keep.map((i) => fq.labels[i]), ends: keep.map((i) => fq.ends[i]), series: Object.fromEntries(Object.entries(fq.series).map(([k, v]) => [k, keep.map((i) => v[i])])) }
    const t = secTtm(sub, free)
    if (!t.secTtm) continue
    const j = sub.labels.lastIndexOf(t.secTtm.to), c = cell('diluted_shares', sub.series, j, free), ni = t.net_income_ttm, e = t.earnings_per_share_diluted_ttm
    const year = !!(ni && Math.abs(e) >= 0.05 && ni / e > 0)
    const n = year ? ni / e : c.value > 0 && !c.notEpsBasis && epsValue(sub.series.eps?.[j]) != null ? c.value : null
    // p: the days the count covers (C2 F1, POST-HOC 2026-12-06): twelve months' net income over EPS, or one quarter's count
    const x = { d, end: t.secTtm.end, pe: e, ps: t.total_revenue_ttm, pfcf: t.free_cash_flow_ttm, n, p: year ? 365 : 91 }
    const p = out.at(-1)
    if (p && p.end === x.end && ['pe', 'ps', 'pfcf', 'n'].every((k) => p[k] === x[k])) continue // a later filing that changed nothing
    out.push(x)
  }
  return out
}

export const isHalf = (sec) => sec?.foreign?.freq === 'half-year' && !!sec.fh
const HALF_LINES = new Set(['revenue', 'gross_profit', 'net_income', 'eps', 'fcf', 'operating_income'])
/** POST-HOC (2026-12-02): the quote's twelve-month figures of a half-year reporter: its last two half years (consecutive,
 *  the newer with revenue, EPS or net income) added up; debt and cash from the latest balance sheet (quarters or fiscal
 *  years) at or before the newer half's end. All null without two such halves. EBITDA is not in the half years. */
export function halfTtm(sec, free = false) {
  const none = { ...Object.fromEntries(TTM_FIELDS.map((k) => [k, null])), secTtm: null }
  const h = sec.fh, s = h?.series ?? {}, n = (h?.labels ?? []).map((l) => { const m = /^H([12]) (\d{4})$/.exec(l); return m ? +m[2] * 2 + +m[1] : null })
  let i = n.length - 1
  while (i >= 0 && val(s.revenue?.[i]) == null && val(s.eps?.[i]) == null && val(s.net_income?.[i]) == null) i -= 1
  if (i < 1 || n[i] == null || n[i] - n[i - 1] !== 1) return none
  const sum = (k) => { const v = [i - 1, i].map((j) => (k === 'eps' ? epsValue(s.eps?.[j]) : val(s[k]?.[j]))); return v.every((x) => x != null) ? v[0] + v[1] : null }
  const rev = sum('revenue'), gp = sum('gross_profit'), end = h.ends[i]
  // the balance sheet: the latest cell at or before the half's end, quarters or fiscal years
  const at = [sec.fq, sec.fin].flatMap((x) => (x?.ends ?? []).map((e, j) => ({ e, x, j }))).filter((c) => c.e <= end && (val(c.x.series.total_debt?.[c.j]) != null || val(c.x.series.leases?.[c.j]) != null || val(c.x.series.cash_sti?.[c.j]) != null)).sort((a, b) => a.e.localeCompare(b.e)).at(-1)
  const debt = at ? debtAt(at.x.series, at.j, free) : null, cash = at ? val(at.x.series.cash_sti?.[at.j]) : null
  return {
    earnings_per_share_diluted_ttm: sum('eps'), net_income_ttm: sum('net_income'), total_revenue_ttm: rev, free_cash_flow_ttm: sum('fcf'),
    oper_income_ttm: sum('operating_income'), gross_margin: gp != null && rev > 0 ? (100 * gp) / rev : null,
    total_debt_fq: debt, cash_n_short_term_invest_fq: cash, net_debt_fq: debt != null && cash != null ? debt - cash : null,
    secTtm: { from: h.labels[i - 1], to: h.labels[i], end, halves: true, balanceAt: at?.e ?? null },
  }
}

/** A quote (already at its close: engine freshQuote) with the SEC twelve-month figures `o` and the ratios on them.
 *  Self-contained: compute.cjs runs it inside the page. */
export function overlayQuote(q, o) {
  const pos = (x) => Number.isFinite(x) && x > 0, cap = q.market_cap_basic
  return { ...q, ...o,
    price_earnings_ttm: pos(o.earnings_per_share_diluted_ttm) && pos(q.close) ? q.close / o.earnings_per_share_diluted_ttm : null,
    price_sales_current: pos(cap) && pos(o.total_revenue_ttm) ? cap / o.total_revenue_ttm : null,
    price_free_cash_flow_ttm: pos(cap) && pos(o.free_cash_flow_ttm) ? cap / o.free_cash_flow_ttm : null }
}

/** Puts the SEC statements of <dir>/stocks into the export `store` (compute.cjs); returns { syms, ttm: { sym: o },
 *  info: { sym: secInfo }, qall: { sym: { labels, ends, rev, eps } } (every quarter, for the stock card),
 *  basis: { sym: { splits, shares } } (quotes.js splitBasis), counts: { sym: sharesNow } (quotes.js newerCount),
 *  steps: { sym: ttmSteps } (zones.js multipleHistory) }. */
export function applyStatements(store, dir) {
  const syms = [], ttm = {}, info = {}, qall = {}, basis = {}, counts = {}, steps = {}
  for (const f of fs.readdirSync(path.join(dir, 'stocks')).filter((x) => x.endsWith('.json'))) {
    const sec = JSON.parse(fs.readFileSync(path.join(dir, 'stocks', f), 'utf8')), sym = sec.sym
    if (!sym || !sec.fin || !sec.fq) continue
    const { q, cache } = secDocs(sym, store[`q/${sym}`], store[`cache/${sym}`], sec)
    store[`q/${sym}`] = q; store[`cache/${sym}`] = cache
    ttm[sym] = isHalf(sec) ? halfTtm(sec, debtFree(sec)) : secTtm(sec.fq, debtFree(sec))
    steps[sym] = ttmSteps(sec) // POST-HOC 2026-12-06: the valuation history's twelve months as investors had them (zones.js)
    info[sym] = secInfo(sec)
    // POST-HOC 2026-12-06 (the stock card's quarterly chart, card.js K3): every SEC quarter, not only the saved window
    if (!isHalf(sec)) { const h = shape(sec.fq, sec.fq.labels.map((_, i) => i), debtFree(sec)); qall[sym] = { labels: h.labels, ends: sec.fq.ends, rev: h.series.revenue.map(val), eps: h.series.eps.map(val) } }
    // POST-HOC 2026-12-06 (quotes.js header "split basis"): the split ledger and the latest diluted share count, on today's basis
    const sh = [sec.fq, sec.fin].map((x) => (x?.series?.diluted_shares ?? []).map(val).filter((v) => v > 0).at(-1)).find((v) => v > 0) ?? null
    if (sec.splits?.length) basis[sym] = { splits: sec.splits, shares: sh }
    if (sec.sharesNow?.v > 0) counts[sym] = sec.sharesNow // a foreign filer's dated count (POST-HOC 2026-12-06, quotes.js newerCount)
    syms.push(sym)
  }
  return { syms, ttm, info, qall, basis, counts, steps }
}
