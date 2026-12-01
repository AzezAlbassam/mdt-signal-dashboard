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

export const FIELDS = ['revenue', 'gross_profit', 'net_income', 'eps', 'fcf', 'ebitda', 'total_debt']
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
    const e = epsValue(series.eps_continuing?.[i]), sh = val(series.diluted_shares?.[i])
    const value = k === 'eps' ? e : e != null && sh > 0 ? e * sh : null
    return { value, basis: 'continuing operations', total: num(k, x), ...(value == null ? { why: 'discontinued operations in the period, and no continuing-operations EPS filed or derivable' } : {}) }
  }
  const value = num(k, x)
  return value == null && (x?.refused || x?.missing) ? { value, why: x.refused ?? x.missing } : { value }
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
  const fq = windowOf(sec.fq.labels, tvQ?.fq?.labels?.[0], qn)
  const free = debtFree(sec), fin = fy.length ? shape(sec.fin, fy, free) : null, at = Date.parse(sec.at ?? '') || null
  const sources = sec.meta?.ebitda?.definition ? { sources: { ebitda: sec.meta.ebitda.definition } } : {}
  const cache = { ...(tvCache ?? { sym }), ...sources, fin, fyEnd: fy.length ? toUnix(sec.fin.ends[fy.at(-1)]) : null, missing: !fin, ...(at ? { fetchedAt: at } : {}), statements: 'sec' }
  const q = { ...(tvQ ?? { sym }), ...sources, fq: fq.length ? shape(sec.fq, fq, free) : null, fqEnd: fq.length ? toUnix(sec.fq.ends[fq.at(-1)]) : null, ...(at ? { fetchedAt: at } : {}), statements: 'sec' }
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

/** A quote (already at its close: engine freshQuote) with the SEC twelve-month figures `o` and the ratios on them.
 *  Self-contained: compute.cjs runs it inside the page. */
export function overlayQuote(q, o) {
  const pos = (x) => Number.isFinite(x) && x > 0, cap = q.market_cap_basic
  return { ...q, ...o,
    price_earnings_ttm: pos(o.earnings_per_share_diluted_ttm) && pos(q.close) ? q.close / o.earnings_per_share_diluted_ttm : null,
    price_sales_current: pos(cap) && pos(o.total_revenue_ttm) ? cap / o.total_revenue_ttm : null,
    price_free_cash_flow_ttm: pos(cap) && pos(o.free_cash_flow_ttm) ? cap / o.free_cash_flow_ttm : null }
}

/** Puts the SEC statements of <dir>/stocks into the export `store` (compute.cjs); returns { syms, ttm: { sym: o } }. */
export function applyStatements(store, dir) {
  const syms = [], ttm = {}
  for (const f of fs.readdirSync(path.join(dir, 'stocks')).filter((x) => x.endsWith('.json'))) {
    const sec = JSON.parse(fs.readFileSync(path.join(dir, 'stocks', f), 'utf8')), sym = sec.sym
    if (!sym || !sec.fin || !sec.fq) continue
    const { q, cache } = secDocs(sym, store[`q/${sym}`], store[`cache/${sym}`], sec)
    store[`q/${sym}`] = q; store[`cache/${sym}`] = cache
    ttm[sym] = secTtm(sec.fq, debtFree(sec))
    syms.push(sym)
  }
  return { syms, ttm }
}
