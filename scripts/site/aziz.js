// Aziz Value: the owner's own fair price for a stock (2026-11-29: «ناخذ الافرج حق كل الموديلات ونحط هذا عزيز فاليو»).
// It is the plain average of the valuation models that give a value for the stock. Two guards, both stated on the
// stock's page with the model they leave out:
//   - a model that does not fit the kind of company is not counted (a bank's DCF; net cash, which is a floor);
//   - a model more than 3 times above, or under a third of, the median of the others is left out (the stocks page's
//     own outlier rule: Graham's formula on NVDA gives $39 beside six models between $165 and $387).
// Every model without a value says why (the owner: «إذا ما في بيانات تكتب ليش، مو داش ولا صفر»).

export const MODELS = [
  ['pe', 'P/E against its own history'], ['pen', 'P/E on 5-year average earnings'], ['peg', 'PEG (Lynch)'], ['dcf', 'Discounted cash flow'], ['graham', 'Graham number'],
  ['ev', 'EV/EBITDA against its own history'], ['ps', 'P/S against its own history'], ['pbj', 'P/B justified by ROE'], ['cash', 'Net cash per share'],
  // 'pb' (P/B against its own history) is in the engine's list but has no value for any stock yet (no saved book-value history), so it is not shown
]
const OUT = 3 // a model beyond 3x (or under a third of) the models' median is left out
const pos = (x) => Number.isFinite(x) && x > 0
const median = (v) => { const s = [...v].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 }

/** Why model `k` has no value for the computed stock `s` (scripts/site/compute.cjs), in plain words. */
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

/** { az, used, models: [{ k, name, v, used, why }], note } for one computed stock. */
export function azizValue(s) {
  const blank = (note) => ({ az: null, used: 0, note, models: MODELS.map(([k, name]) => ({ k, name, v: null, used: false, why: note })) })
  if (!s.q || !pos(s.q.close)) return blank('No saved price for this stock yet')
  if (s.noFin || !s.hasFin) return blank('No annual financial statements are saved for this stock')
  if (!s.fair) return blank('The engine could not value it from the saved statements')
  const f = s.fair, pre = f.profile === 'Pre-revenue'
  const models = MODELS.map(([k, name]) => {
    const v = pos(f.values?.[k]) ? f.values[k] : null
    if (v == null) return { k, name, v: null, used: false, why: whyMissing(k, s) }
    if (k === 'cash') return { k, name, v, used: false, why: pre ? 'With no sales yet this is all there is to count: a floor, not a valuation' : 'A floor, not a valuation: it is not averaged in' }
    if (k === 'dcf' && f.profile === 'Financial') return { k, name, v, used: false, why: "Not counted for a bank or insurer: its cash flow moves with deposits and loans, not with profit" }
    return { k, name, v, used: true, why: null }
  })
  if (pre) return { az: null, used: 0, note: 'It has no sales yet, so there is nothing to value', models }
  const live = models.filter((m) => m.used)
  if (live.length >= 3) {
    const med = median(live.map((m) => m.v))
    for (const m of live) if (m.v > OUT * med || m.v < med / OUT) { m.used = false; m.why = `Left out of the average: it is ${m.v > med ? 'more than 3 times' : 'under a third of'} the other models' middle value` }
  }
  const used = models.filter((m) => m.used)
  if (!used.length) return { az: null, used: 0, note: 'No valuation model gives a value for it', models }
  return { az: used.reduce((a, m) => a + m.v, 0) / used.length, used: used.length, note: null, models }
}
