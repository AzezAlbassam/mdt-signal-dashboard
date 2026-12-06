// The SEC's fiscal years before TradingView's saved ones, for the long sector P/E series (scripts/sector-pe.js --sec).
// POST-HOC 2026-12-06 (the owner, plan B2: "extend the sector valuation cards back as far as the data honestly allows").
// RULES, written before the first run:
// Y1 TradingView's saved fiscal years start in 2010 at the earliest; the SEC's structured statements (scripts/sec/
//    load-statements.js, <out>/stocks/<EXCHANGE>_<TICKER>.json `fin`, EPS already on today's split basis) reach fiscal
//    2008-2009. Only years BEFORE 2010 are added, so every month from May 2011 on is the stocks page's series unchanged.
// Y2 Only for a stock whose first TradingView year is 2010 and whose SEC file holds that year with a diluted EPS within 5%
//    of TradingView's (the same fiscal-year label and the same split basis); otherwise nothing is added.
// Y3 Only an unbroken run of years back from 2009, each with EPS and net income; a gap ends the run (a stale year is never
//    carried across one).
// Y4 The SEC figure is the one in the filing the loader read (often the comparative column of a later 10-K), not
//    necessarily the first one published; restatements, if any, are in it.
// Plan A7, 2026-12-06, written before the first run with them (data only; the group P/E and its 5-company floor unchanged):
// Y5 With `--deep <folder of azdeep documents>` (scripts/deep/pine-build.mjs, rules R1-R6: TradingView's older fiscal years
//    through Pine, kept only where they agree with the SEC's within 2% in a shared year), the document's years before the
//    first year already held (after Y1-Y3) are put before it, only for a stock whose document holds that first year with
//    a diluted EPS within 5% of the one held (the same basis), and only an unbroken run back, each year with EPS and net
//    income (as Y3).
// Y6 A group's start reason then names both sources of the years before 2010 (startOf's `deep`: the number of stocks with
//    Y5 years).
export const CUT = 2010

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const mon = (m) => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`
const val = (x) => (Number.isFinite(x?.value) ? x.value : null)

/** Y1-Y3: the fiscal years to put before `funds` (parseFundamentals records, oldest first) from the SEC file `sec`. */
export function secYears(sec, funds, tol = 0.05) {
  const tv0 = funds?.[0], L = sec?.fin?.labels ?? [], S = sec?.fin?.series ?? {}
  if (tv0?.year !== CUT) return []
  const j = L.indexOf(String(CUT)), a = val(S.eps?.[j]), b = tv0.eps
  if (j < 0 || a == null || b == null || Math.abs(a - b) > tol * Math.max(Math.abs(a), Math.abs(b))) return []
  const add = []
  for (let i = j - 1, y = CUT - 1; i >= 0 && +L[i] === y; i -= 1, y -= 1) {
    const eps = val(S.eps?.[i]), ni = val(S.net_income?.[i])
    if (eps == null || ni == null) break
    add.unshift({ year: y, eps, ni, rev: val(S.revenue?.[i]) })
  }
  return add
}

/** Y5: the fiscal years to put before `funds` (oldest first) from `rows` ({ year: [sales, net income, EPS, FCF] }). */
export function deepYears(rows, funds, tol = 0.05) {
  const f0 = funds?.[0], d = f0 && rows?.[f0.year], a = d?.[2], b = f0?.eps
  if (a == null || b == null || Math.abs(a - b) > tol * Math.max(Math.abs(a), Math.abs(b))) return []
  const add = []
  for (let y = f0.year - 1; rows[y]?.[2] != null && rows[y]?.[1] != null; y -= 1) add.unshift({ year: y, eps: rows[y][2], ni: rows[y][1], rev: rows[y][0] })
  return add
}

/** Where a group's series starts and why: its first month with a P/E, and the reason it is not earlier. `pe` is the
 *  group's series on `months`; `earliest` the first month any fiscal year is usable at all; `before` the number of its
 *  companies with a price and a profitable fiscal year on record in the month before its start. */
export function startOf(pe, months, earliest, before, min, deep = 0) {
  const i = pe.findIndex((x) => x != null)
  if (i < 0) return null
  const from = months[i]
  if (deep && from <= earliest) return { from, why: `the oldest fiscal year read is ${+earliest.slice(0, 4) - 1} (TradingView's, read through Pine and checked against the SEC's filings in a shared year), counted from ${mon(earliest)}; TradingView keeps 20 fiscal years, so no earlier year is read` }
  if (deep) return { from, why: `before it, fewer than ${min} of its companies had both a monthly price and a profitable fiscal year on record (${before}); years before 2010 come from the SEC's structured statements (fiscal 2008-2009) and TradingView's older years read through Pine (from fiscal 2006), held for ${deep} companies` }
  if (from <= earliest) return { from, why: `the SEC's structured statements start with fiscal ${+earliest.slice(0, 4) - 1}, counted from ${mon(earliest)}; no earlier year is read` }
  return { from, why: `before it, fewer than ${min} of its companies had both a monthly price and a profitable fiscal year on record (${before}); the SEC's structured statements reach fiscal 2008-2009 for few companies, TradingView's saved years start in 2010` }
}
