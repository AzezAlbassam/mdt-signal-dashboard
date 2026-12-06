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

/** Where a group's series starts and why: its first month with a P/E, and the reason it is not earlier. `pe` is the
 *  group's series on `months`; `earliest` the first month any fiscal year is usable at all; `before` the number of its
 *  companies with a price and a profitable fiscal year on record in the month before its start. */
export function startOf(pe, months, earliest, before, min) {
  const i = pe.findIndex((x) => x != null)
  if (i < 0) return null
  const from = months[i]
  if (from <= earliest) return { from, why: `the SEC's structured statements start with fiscal ${+earliest.slice(0, 4) - 1}, counted from ${mon(earliest)}; no earlier year is read` }
  return { from, why: `before it, fewer than ${min} of its companies had both a monthly price and a profitable fiscal year on record (${before}); the SEC's structured statements reach fiscal 2008-2009 for few companies, TradingView's saved years start in 2010` }
}
