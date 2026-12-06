// Is the company buying back its own shares? (the owner, 2026-11-29: «كم قاعده تنزل الأسهم على مر السنين لان الشركة
// تشتري أسهمها», and a way to list only the companies that do.)
// The share count of each fiscal year is the one behind its diluted EPS (net income / EPS), plus today's count. A year
// whose count is more than 5 times, or under a fifth of, the middle count is dropped: with EPS near zero the division
// means nothing. So is a year that stands more than 40% away from two neighbours that agree with each other (a bank's
// loss year: Wells Fargo 2020). A count that falls more than 30% in one year is not read as a buyback at all: a reverse
// split, a bankruptcy or a change of share basis is likelier (the largest real one in the list is about 21% a year).
// Today's count is market value over price (the quote's own count covers one share class only: Alphabet), and is shown
// only when it is within 25% of the last fiscal year's. "A year" below is the yearly rate of change over the last 5 fiscal years (fewer when fewer are saved,
// never under 3): at -1% a year or lower it is buying back, at +1% or more it is issuing shares.
// Announced programmes for the future: programmePanel below (plan B5).
const pos = (x) => Number.isFinite(x) && x > 0
const cagr = (a, b, n) => (pos(a) && pos(b) && n > 0 ? (b / a) ** (1 / n) - 1 : null)

export function buybacks(s) {
  const rows = (s.hist ?? []).filter((r) => pos(r.shares))
  if (rows.length < 4) return { none: rows.length ? `Only ${rows.length} fiscal years with a usable share count are saved: too few to see a direction` : 'No fiscal year with a usable share count is saved for this stock' }
  const mid = rows.map((r) => r.shares).sort((a, b) => a - b)[Math.floor(rows.length / 2)]
  const sane = rows.filter((r) => r.shares <= 5 * mid && r.shares >= mid / 5)
  const ok = sane.filter((r, i) => { const a = sane[i - 1]?.shares, b = sane[i + 1]?.shares; return !(a && b && Math.abs(a / b - 1) <= 0.25 && Math.abs(r.shares / ((a + b) / 2) - 1) > 0.4) })
  if (ok.length < 4) return { none: 'Its saved share counts jump too much from year to year to read a direction' }
  // C2 B1-B3 (POST-HOC 2026-12-06): the 30% check reads every year with a count BEFORE the middle-count filter (which
  // dropped the years after a reverse split, hiding it), per year of the gap (not per row); the window is the last 5
  // years by date; the total starts after the last break of the whole record
  // every year with a count, less only a single year far from two neighbours that agree (EPS near zero, a loss year)
  const all = rows.filter((r, i) => { const a = rows[i - 1]?.shares, b = rows[i + 1]?.shares; return !(a && b && Math.abs(a / b - 1) <= 0.25 && Math.abs(r.shares / ((a + b) / 2) - 1) > 0.4) })
  const fell = (w) => w.some((r, i) => i && (r.shares / w[i - 1].shares) ** (1 / Math.max(1, r.y - w[i - 1].y)) < 0.7)
  const last = ok.at(-1), from = ok.find((r) => r.y >= last.y - 5)
  if (fell(all.filter((r, i, w) => r.y >= all.at(-1).y - 5 || w[i + 1]?.y > all.at(-1).y - 5))) return { none: 'Its share count fell by more than 30% in a single year: a reverse split or a restructuring is likelier than a buyback, so no direction is read' }
  if (last.y !== all.at(-1).y) return { none: `Its latest share count (${all.at(-1).y}) is more than 5 times, or under a fifth of, its middle count: a change of share basis is likelier than a buyback, so no direction is read` }
  if (from === last) return { none: `No usable share count is saved for the 5 years before ${last.y}` }
  const cut = all.findLastIndex((r, i) => i && fell([all[i - 1], r])), first = ok.find((r) => cut < 0 || r.y >= all[cut].y)
  const year = cagr(from.shares, last.shares, last.y - from.y), q = s.q ?? {}
  const today = pos(q.market_cap_basic) && pos(q.close) ? q.market_cap_basic / q.close : null, now = today && Math.abs(today / last.shares - 1) <= 0.25 ? Math.round(today) : null
  return { years: ok.map((r) => [r.y, Math.round(r.shares)]), now, span: last.y - from.y, year: +year.toFixed(4), total: +(last.shares / first.shares - 1).toFixed(4), since: first.y,
    kind: year <= -0.01 ? 'buying' : year >= 0.01 ? 'issuing' : 'steady',
    // how much of the growth in EPS came from fewer shares: EPS growth against net-income growth, same years
    eps: cagr(from.eps, last.eps, last.y - from.y), ni: cagr(from.ni, last.ni, last.y - from.y) }
}

// Announced programmes (plan B5): read from the filings by scripts/sec/programmes.js (rules P1-P7 in its header).
// P8 (2026-12-02, before the first run): the share of market value is the remaining amount over the quote's market value
// (a remaining count of shares is valued at the quote's close); more than the whole market value is not shown, since a
// misread unit is likelier than a programme bigger than the company. Not a signal: nothing here is backtested.
export function programmePanel(bp, q = {}) {
  if (!bp) return { none: "Its SEC filings were not read for buyback programmes: it is not a US 10-K or 10-Q filer on the site's SEC statements" }
  const filing = bp.filing ?? null
  if (bp.none) return { none: bp.none, filing }
  const cap = pos(q.market_cap_basic) ? q.market_cap_basic : null, r = bp.rem
  let rem = null, pct = null, remWhy = null
  if (!r) remWhy = `Its ${filing.form} states no amount remaining`
  else if (r.bad) remWhy = `In its ${filing.form}, ${r.bad}`
  else {
    const usd = r.unit === 'shares' ? (pos(q.close) ? r.shares * q.close : null) : r.usd
    pct = cap && usd != null ? usd / cap : null
    if (pct > 1) { remWhy = `Its ${filing.form} reads as more than the company's whole market value, so a unit was probably misread and it is not shown`; pct = null }
    else rem = { usd, ...(r.unit === 'shares' ? { shares: r.shares } : {}), from: r.from, quote: r.quote, ...(r.xbrl ? { xbrl: r.xbrl } : {}), ...(r.unitFrom ? { unitFrom: r.unitFrom } : {}) }
  }
  const p = bp.prog
  return { filing, rem, remWhy, pct: pct == null ? null : +pct.toFixed(4), cap, prog: p ? { usd: p.usd, date: p.date, expiry: p.expiry ?? null, quote: p.quote, src: { form: p.src.form, accn: p.src.accn, filed: p.src.filed, url: p.src.url, ...(p.src.exhibit ? { exhibit: p.src.exhibit } : {}) } } : null }
}
