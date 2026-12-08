// Builds the AzizValue snapshot from what the stocks page's engine computed (scripts/site/compute.cjs):
//   node scripts/site/snapshot.js <computed.json> [<export>/azsector/rows.json] > snapshot.json
// { v: 2, builtAt, stocks: [one short row per stock, for the lists and the wheel], funds: the funds' Shariah results,
//   details: { <bucket>: { <symbol>: the stock's page: every model, the key numbers, the yearly history, its Shariah
//   result; `fund:<symbol>`: a fund's holdings } } }
// 2026-12-01: each stock is read from the month its present business started (rule H, scripts/site/change.js: cutStock);
// an AI-infrastructure stock carries `ct` (its contracts panel) and `pr: 'ai'`, a crypto-treasury stock `tr` (its NAV panel)
// and `pr: 'treasury'`, a stock with a change of business `ch` (the evidence and, under 36 months, the sentence).
// 2026-12-01: `pring`, StockCharts' Pring Bottom Fisher for the Market page (scripts/site/pring.js; its series is StockCharts'
// data, so it comes only from the private database through compute.cjs, never from a file in this repository).
// 2026-12-01: `tg`, what would be left for the common shareholders (scripts/site/tangible.js, from the private documents
// aztang/bNN through compute.cjs: s.tangFacts): tangible book, net current assets and a liquidation value a share; two
// of them also in the key numbers, and `ptb` (price ÷ tangible book) on the list row for its sort. US stocks only.
// 2026-12-01: rules B, D, N, E and M (scripts/site/sector.js; its rows are `s.sector`, from the private document
// azsector/rows given as the second argument): `pr` is the rule, and a stock valued on cash and runway carries `sc`.
// 2026-12-01: the switch to SEC statements (compute.cjs --statements; scripts/site/shadow.js secInfo is `s.sec`): a key
// number with no value because its input is missing in the stock's SEC data says the SEC's reason instead of "Not
// reported by the data source"; each stock's details carry `src`, the statements it was computed on (the SEC: the newest
// filing read and the EBITDA definition), for the source line of the models list.
// 2026-12-01: delisted, acquired and renamed companies (scripts/site/delisted.js, the private document azdelist/rows
// through compute.cjs): a stock still on the lists with such an event has no Aziz Value and no signals, its reason as the
// note, and `dl` (what happened, when, to whom, the filing); one already swapped out of the lists is in `gone`, a row with
// its explanation only (no details, no price).
// 2026-12-01: rule L (scripts/site/young.js; its rows come with azsector/rows): a company listed recently carries `pr: 'L'`,
// its early valuation as `az` with `sus` (shown, not ranked) and L_NOTE, and `ly` in its details (the figures, the legs,
// the peers, the sales the price needs).
// 2026-12-01 (plan D4): `vw` in a stock's details, the views the stock page can switch to beside Aziz Value (the default):
// the sector analysts' view (`t`) and, where the backtest found one, a second option (`x`); scripts/site/views.js. The
// list row, the ranks and the signals stay on Aziz Value.
// 2026-12-01: `study` in a stock's details, a finished study's key figures as hand-read from public filings and quotes
// (scripts/site/data/studies.json, by symbol; each figure names its source and date): Oracle's debt and contracts first.
// 2026-12-01: `mv` on a stock's row, a move of its listing between exchanges (scripts/site/delisted.js R10, azdelist/rows
// `moves` through compute.cjs: s.moved): the one line its page shows under the card, with the filing. It keeps its value.
// 2026-12-01 (plan B2): `rrg`, the sector rotation graph for the Market page (scripts/site/rrg.js, from the public
// scripts/site/data/sectors.json). Gold joins `race` (plan A4) through market.json's `ytd.gold`.
// 2026-12-01 (plan B3): `contrib`, each stock's share of the S&P 500's gain this year (scripts/site/contrib.js, rules C1-C7),
// from the public scripts/site/data/spx-members.json and the computed stocks' saved prices and newest US session.
// 2026-12-01 (plan B4): `dy` in a stock's details, its dividend yield against its own history (scripts/site/dividend.js,
// rules Y1-Y7), only for a steady dividend record (Y3); the signal `dy` for every stock, with its reason when not read.
// 2026-12-01 (plan B7): each pace result carries `c`, the closes it was drawn from (6 significant digits), and the snapshot
// `cpi` (consumer prices from 2000), so the page can redraw the growth and risk lines from a later starting month with
// pace.js's own pace(), copied into the template word for word (test/site.test.js checks the copy).
// 2026-12-02 (plan B5): `bp` in a stock's details, its announced buyback programme and what remains of it (scripts/site/buybacks.js
// programmePanel, from scripts/sec/programmes.js through compute.cjs: s.bp), each figure with its filing and quoted line.
// 2026-12-02 (the Sectors page): `gp` on each stock row, its backtest group, and `sectors`, the page's panel
// (scripts/site/sectors.js, rules R1-R7), from the stocks themselves, the rotation graph and the public pages/sector-pe.json.
// The CLI reads each US stock's SIC from the rows file's `sic` (sector.js writes it beside `rows`).
// 2026-12-01 (plan B1): `izones`, the index zones tested on past years (scripts/site/zones-index.js,
// PROTOCOL-INDEX-ZONES.md), from the public scripts/site/data/indexes.json; absent until that file is saved.
// POST-HOC 2026-12-06 (rule V, scripts/site/every.js, the owner's note C3.4): a stock the rules leave with no value gets rule V's
// (`fb` on its row: the step and its sentence), and a value over 3 times or under a third of the price is held back only on
// evidence of a split or a data error (every.js farCheck), not by the bound alone (`suspect` is kept for the record).
// POST-HOC 2026-12-06 (the owner's notes of 2026-12-05, scripts/site/card.js rules K1-K6): each stock row carries `mc`
// (its market value, K2; `mcs` the filing when it is not TradingView's), `gr` (its letter, K1) and, under rule L, `ld`
// (its listing day); each stock's details `qs` (its quarters, K3) and `kf` (twelve months' sales and EPS with their
// growth, K4); the snapshot `est`, why the quarterly chart has no estimates (K6). The sector rotation graph (`rrg`, plan
// B2) is gone: the owner did not like it; the Sectors page's P/E history is the long series of
// scripts/site/data/sector-pe.json (scripts/sector-pe.js --sec, from 2009-2010) when it is saved.
// 2026-12-06 (plan B8): `gw` in a stock's details, its business's growth over 5 and 10 years (scripts/site/recession.js G1-G4),
// and `rc`, its 2008-2009 recession record and recession buy price (RC1-RC8), shown beside its zones.
// POST-HOC 2026-12-01 (the independent code review of that day, finding 4): the snapshot is valued at `asOf`, the newest
// saved quote's time (compute.cjs runs the page's engine at it and writes it; else the newest quoteAt), not at the build's
// clock: the own-history windows, the views and the engine's month moved with the day of the build. `builtAt` is that time,
// so the same data gives the same snapshot whenever it is built.
// 2026-12-06 (plan E7): `signals`, the Indicators tab (scripts/site/indicators.js), from the public
// scripts/site/data/indicators.json and StockCharts' private rows through compute.cjs (backfill, bpinfo, pring); its own
// Firestore document, site/signals, read when the tab opens. Absent until the data file is saved.
// The plain snapshot holds TradingView's numbers for the owner's own use: it stays out of the repository
// (scripts/site/seal.js seals it for the deploy workflow).
import fs from 'node:fs'
import { azizValue } from './aziz.js'
import { everyValue, farCheck } from './every.js'
import { peerMedians } from './models.js'
import { valuationChart } from './zones.js'
import { buybacks, programmePanel } from './buybacks.js'
import { signals, applying, shCode } from './signals.js'
import { pace, ownSeries, race } from './pace.js'
import { breadthPanel, rhPanel } from './breadth.js'
import { pringPanel } from './pring.js'
import { indicatorsPanel, DATA as INDICATORS } from './indicators.js'
import { listing } from './zones.js'
import { debtPanel } from './debt.js'
import { cutStock, contractsPanel, navOf, changeSentence, changeNote, monthsSince } from './change.js'
import { cashPanel, PIPELINE } from './sector.js'
import { tangiblePanel, priceToTangible } from './tangible.js'
import { L_NOTE } from './young.js'
import { views } from './views.js'
import { grade, capOf, quarterSeries, ttm, EST_NOTE } from './card.js'
import { sectorsPanel, groupKey, ruleCode } from './sectors.js'
import { izonesPanel } from './zones-index.js'
import { contribPanel } from './contrib.js'
import { dividendPanel } from './dividend.js'
import { recession, growth } from './recession.js'

const fin = (x) => (Number.isFinite(x) ? x : null)
const r4 = (x) => (Number.isFinite(x) ? +x.toPrecision(6) : null)
const day = (ms) => new Date(ms).toISOString().slice(0, 10)
// An Aziz Value over 3 times the price, or under a third of it, is nearly always a share split the statements have not
// caught up with, or a data error (SNDK after its split: $3,332 against a $73.61 price). It is shown, not ranked.
export const suspect = (az, close) => (!(az > 0 && close > 0) ? null : az > 3 * close ? 'Its Aziz Value comes out over 3 times the price. That usually means a share split or a data error, so it is not ranked' : az < close / 3 ? 'Its Aziz Value comes out under a third of the price. That usually means a share split or a data error, so it is not ranked' : null)
// the bucket of a symbol, so a stock's details are one small document. POST-HOC 2026-12-08 (plan A4d): 64 buckets, not
// the stocks page's 32 (the largest details document neared Firestore's 1 MiB); the site's template and build.js carry
// the same rule. `dbBucketOf` stays the stocks page's own bucket (qsnap, fvlog, azdebt, aztang in the stocks database).
export const bucketOf = (sym, n = 64) => `b${String([...sym].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % n).padStart(2, '0')}`
export const dbBucketOf = (sym) => bucketOf(sym, 32)

/** The key numbers of a stock, each with its value or the reason it has none. */
export function keyNumbers(s, tg = null) {
  const q = s.q ?? {}, lost = Number.isFinite(q.earnings_per_share_diluted_ttm) && q.earnings_per_share_diluted_ttm <= 0
  const N = 'Not reported by the data source', w = s.statements === 'sec' ? s.sec?.why ?? {} : {}
  // the SEC's reason, when the number's input `x` is missing in the stock's SEC data (else null)
  const sec = (line, ...x) => (x.every(Number.isFinite) ? null : w[line] ?? (w.ttm ? `In its SEC filings, ${w.ttm}` : null))
  const row = (k, label, v, unit, why) => ({ k, label, v: fin(v), unit, why: Number.isFinite(v) ? null : why })
  const runway = q.free_cash_flow_ttm < 0 && q.cash_n_short_term_invest_fq > 0 ? q.cash_n_short_term_invest_fq / -q.free_cash_flow_ttm : null
  const tgWhy = !tg ? (s.market === 'sa' ? 'Saudi companies do not file with the SEC; their balance sheets are not read here' : 'Its SEC balance sheet has not been read for this panel yet') : tg.none ?? (tg.fin ? 'Does not fit a bank or an insurer: its assets are loans and securities, and its balance sheet has no current assets' : tg.why)
  const margin = Number.isFinite(q.net_income_ttm) && q.total_revenue_ttm > 0 ? (100 * q.net_income_ttm) / q.total_revenue_ttm : null
  return [
    row('cap', 'Market value', q.market_cap_basic, 'money', N),
    row('pe', 'P/E', s.peNow, 'x', lost ? 'It lost money over the last 12 months, so there is no P/E' : sec('eps', q.earnings_per_share_diluted_ttm) ?? N),
    row('fpe', 'Forward P/E', q.non_gaap_price_to_earnings_per_share_forecast_next_fy > 0 ? q.non_gaap_price_to_earnings_per_share_forecast_next_fy : null, 'x', 'No analyst forecast of positive earnings for next year'),
    row('ps', 'P/S', q.price_sales_current, 'x', sec('revenue', q.total_revenue_ttm) ?? (q.total_revenue_ttm > 0 ? N : 'It has no sales yet')),
    row('pb', 'P/B', q.price_book_fq > 0 ? q.price_book_fq : null, 'x', 'Book value is negative or not reported'),
    row('ev', 'EV/EBITDA', q.enterprise_value_ebitda_ttm > 0 ? q.enterprise_value_ebitda_ttm : null, 'x', 'EBITDA is negative or not reported'),
    row('rev', 'Sales, last 12 months', q.total_revenue_ttm, 'money', sec('revenue', q.total_revenue_ttm) ?? N),
    row('ni', 'Profit, last 12 months', q.net_income_ttm, 'money', sec('net_income', q.net_income_ttm) ?? N),
    row('margin', 'Net margin', margin, '%', sec('revenue', q.total_revenue_ttm) ?? sec('net_income', q.net_income_ttm) ?? (q.total_revenue_ttm > 0 ? N : 'It has no sales yet')),
    row('gm', 'Gross margin', q.gross_margin, '%', sec('gross_profit', q.gross_margin) ?? sec('revenue', q.total_revenue_ttm) ?? N),
    row('fcf', 'Free cash flow, last 12 months', q.free_cash_flow_ttm, 'money', sec('fcf', q.free_cash_flow_ttm) ?? N),
    row('roe', 'Return on equity', q.return_on_equity, '%', N),
    row('de', 'Debt to equity', q.debt_to_equity, 'x', N),
    row('div', 'Dividend yield', q.dividends_yield > 0 ? q.dividends_yield : null, '%', 'It pays no dividend'),
    row('beta', 'Beta (5 years)', q.beta_5_year, 'x', N),
    row('target', "Analysts' 1-year target", q.price_target_1y, 'price', 'No analyst publishes a target for it'),
    row('hi', '52-week high', q.price_52_week_high, 'price', N),
    row('lo', '52-week low', q.price_52_week_low, 'price', N),
    row('tbps', 'Tangible book a share', tg?.tb, 'price', tgWhy),
    row('ncav', 'Net current assets a share', tg?.ncav, 'price', tgWhy),
    row('runway', 'Cash runway at the current burn', runway, 'years', Number.isFinite(q.free_cash_flow_ttm) && q.free_cash_flow_ttm >= 0 ? 'It is not burning cash: free cash flow is positive' : sec('fcf', q.free_cash_flow_ttm) ?? sec('cash_sti', q.cash_n_short_term_invest_fq) ?? 'Cash or free cash flow is not reported'),
  ]
}

/** The statements a stock was computed on, for the models list's source line: { kind: 'sec', form, end, filed, ebitda }
 *  (the newest filing read; shadow.js secInfo), { kind: 'tradingview' }, or null (computed before the switch) */
export function statementsSource(s) {
  if (s.statements === 'sec') { const l = s.sec?.latest ?? {}; return { kind: 'sec', form: l.form ?? null, end: l.end ?? null, filed: l.filed ?? null, at: s.sec?.at ? s.sec.at.slice(0, 10) : null, ebitda: s.sec?.ebitda ?? null } }
  return s.statements === 'tradingview' ? { kind: 'tradingview' } : null
}

// what the page draws for a crypto-treasury company (rule T): the NAV and its parts, or the reason there is none
function treasuryPanel(s) {
  const t = s.treasury, n = s.nav ?? {}, src = (x) => (x ? { tag: x.tag ?? null, end: x.end ?? t.end ?? null, form: x.form ?? t.form ?? null, accn: x.accn ?? t.accn ?? null, ...(x.quote ? { quote: x.quote } : {}) } : null)
  if (t.preferredOf) return { none: n.why, preferredOf: t.preferredOf }
  return { coin: t.coin, coinName: t.coinName, end: t.end, form: t.form, accn: t.accn, filed: t.filed, policy: t.policy ?? null, from: s.change?.from ?? null, by: s.change?.by ?? null,
    ...(n.per > 0 ? { per: n.per, mnav: n.mnav, nav: n.nav, coins: n.coins, other: n.other, cash: n.cash, debt: n.debt, pref: n.pref, units: n.units, shares: n.shares, price: n.price, priceB: n.priceB } : { none: n.why }),
    src: { units: src(t.units), cash: src(t.cash), debt: src(t.debt), pref: src(t.pref), shares: src(t.shares), fair: src(t.fair) } }
}

// the forecast P/E and the profit analysts expect, for the map of the two (fiscal year in progress: see fwdlog.js)
/** What the page says about a delisted, acquired or renamed company (scripts/site/delisted.js row). */
/** The line a moved stock's page shows under its card (scripts/site/delisted.js R10 `moves`, attached by its new symbol). */
export const mvOf = (m) => ({ from: m.from, to: m.to, date: m.date ?? null, line: m.line, src: m.src ? { form: m.src.form, filed: m.src.filed, url: m.src.url } : null })
export const dlOf = (r) => ({ kind: r.kind, date: r.date, by: r.by ?? null, line: r.line, short: r.short, successor: r.successor ?? null, src: r.src ? { form: r.src.form, filed: r.src.filed, items: r.src.items, url: r.src.url } : null })

const forward = (q) => { const e = q.earnings_per_share_forecast_next_fy, c = q.close, cap = q.market_cap_basic; return e > 0 && c > 0 && cap > 0 ? { fp: +(c / e).toFixed(2), xp: Math.round(e * cap / c) } : {} }

/** The time the data is valued at: compute.cjs's asOf, else the newest quote's time, else the clock (no quote at all). */
export const asOfOf = (computed) => computed.asOf ?? (Math.max(0, ...(computed.stocks ?? []).map((s) => s.quoteAt ?? 0)) || Date.now())
export function buildSnapshot(computed, now = asOfOf(computed), market = null) {
  const stocks = [], details = {}, peers = peerMedians(computed.stocks), secRows = []
  // rule H (scripts/site/change.js): each stock from the month its present business started; rule P's members; rule T's NAV
  const members = computed.stocks.filter((s) => s.ai && s.q?.close > 0)
  for (const s0 of computed.stocks) {
    const s = cutStock(s0), q0 = s0.q ?? {}
    if (s.treasury) s.nav = navOf(s.treasury, market?.coins ? Object.fromEntries(Object.entries(market.coins).map(([k, v]) => [k, v.d])) : null, s.quoteAt ? day(s.quoteAt) : day(now), q0.close)
    const q = s.q ?? {}, a = everyValue(s, azizValue(s, peers, now), peers, now), far = farCheck(s, a.az, a.models, a.profile), fb = [a.fb, far && { k: 'V1', line: far.line }].filter((x) => x?.line), [x, t] = s.sym.split(':')
    const bb = buybacks(s), val = valuationChart(s)
    // growth and risk lines, from the company's own first month; its own market's consumer prices (B9: Saudi from GASTAT)
    const own = s.px?.t?.length ? ownSeries(s, listing(s).i) : null, cpiOf = s.market === 'us' ? market?.cpi : s.market === 'sa' ? market?.cpiSa : null
    const pc = s.change && !s.px?.t?.length ? { none: changeSentence(s.change, q.description, s.quoteAt ?? now) ?? 'No monthly prices are saved since its present business started' } : !cpiOf ? { none: s.market === 'us' || s.market === 'sa' ? 'No consumer-price series is saved' : 'No consumer-price series is saved for this market, so the inflation lines are not drawn' }
      : !own ? { none: s.px?.t?.length ? 'Its saved monthly prices are more than a month older than its quote' : 'No monthly prices are saved for this stock' } : own.months.length < 13 ? { none: `Only ${own.months.length} months of its own prices are saved` } : { ...pace(own.months, own.closes, cpiOf), c: own.closes.map(r4), ...(s.market === 'sa' ? { cpi: 'sa' } : {}) }
    const dy = dividendPanel(s, now), sig = signals(s, val, bb, pc, dy)
    const tg = s.market === 'us' ? tangiblePanel(s.tangFacts, q) : null, ptb = priceToTangible(tg), dl = s.delist ? dlOf(s.delist) : null
    const vw = dl ? null : views(s, peers, now), rk = ruleCode(s0, a.profile), gp = groupKey(s0, rk)
    const ly = a.profile === 'L' ? { ...s.sector, ...a.young } : null, mc = capOf(q, ly), qs = quarterSeries(s.qall, s.quarters, ly) // rule L's figures: the page's `ly`
    stocks.push({ sym: s.sym, s: t, x, m: s.market, ...(gp ? { gp } : {}), fav: !!s.fav, n: q.description ?? '', sec: q.sector ?? '', cur: q.currency ?? (s.market === 'sa' ? 'SAR' : 'USD'), c: fin(q.close), ch: Number.isFinite(q.change) ? +q.change.toFixed(2) : null,
      lg: /^[a-z0-9-]{1,80}$/.test(s.logo ?? '') ? s.logo : null, az: r4(a.az), u: a.used, nf: a.families.length, note: a.note ?? (far && !far.rank ? far.line : null), sus: !a.note && !!far && !far.rank, ...(fb.length ? { fb } : {}), ...(a.profile ? { pr: a.profile } : {}), p: Number.isFinite(q.net_income_ttm) ? q.net_income_ttm > 0 : null, b: bb.year ?? null, sg: applying(sig), sh: shCode(s.shariah), ...forward(q), ...(ptb != null ? { ptb } : {}), at: s.quoteAt ? day(s.quoteAt) : null, ...(a.profile === 'L' ? { note: a.az > 0 ? L_NOTE : a.note, sus: a.az > 0 } : {}), ...(dl ? { az: null, u: 0, nf: 0, note: dl.short, sus: false, sg: {}, dl } : {}), ...(s.moved ? { mv: mvOf(s.moved) } : {}), ...(mc ? { mc: Math.round(mc.v), ...(mc.src ? { mcs: mc.src } : {}) } : {}), ...(a.profile === 'L' && s.sector?.listed ? { ld: s.sector.listed } : {}) })
    ;(details[bucketOf(s.sym)] ??= {})[s.sym] = { models: a.models.map((m) => ({ k: m.k, name: m.name, fam: m.fam, v: r4(m.v), used: m.used, why: m.why })), fams: a.families.map((x) => ({ k: x.k, name: x.name, v: r4(x.v), n: x.n })), profile: s.fair?.profile ?? null, blend: r4(s.fair?.blend), ind: q.industry ?? '',
      src: statementsSource(s), val, gw: growth(s), rc: recession(s), bb, bp: programmePanel(s.bp, q), sig, shariah: s.shariah ?? null, pace: pc, ...(dy.steady ? { dy } : {}), ...(sig.debt.on === true ? { debt: debtPanel(s) } : {}), key: keyNumbers(s, tg), ...(tg ? { tg } : {}), years: s.years ?? [],
      ...(s.change ? { ch: { kind: s.change.kind, from: s.change.from, was: s.change.was ?? null, src: s.change.src ?? null, months: monthsSince(s.change.from, s.quoteAt ?? now), cut: changeSentence(s.change, q.description, s.quoteAt ?? now), note: changeNote(s.change) } } : s.checked ? { checked: s.checked } : {}),
      ...(s.ai ? { ct: contractsPanel(s, members, s.quoteAt ?? now) } : {}), ...(s.treasury ? { tr: treasuryPanel(s) } : {}), ...(PIPELINE.includes(a.profile) ? { sc: cashPanel(s) } : {}), ...(a.profile === 'L' ? { ly: { ...s.sector, ...a.young } } : {}), ...(vw ? { vw } : {}), ...(s.study ? { study: s.study } : {}), score: Number.isFinite(s.score) ? +s.score.toFixed(1) : null, earn: fin(q.earnings_release_next_date), ...(dl ? { dl } : {}) }
    const o = stocks.at(-1)
    o.gr = o.az > 0 && o.c > 0 && !o.sus ? grade(o.c / o.az - 1) : null // K1, on the row as the list ranks it
    if (qs) { const d = details[bucketOf(s.sym)][s.sym]; d.qs = qs; d.kf = { rev: ttm(qs.l, qs.r), eps: ttm(qs.l, qs.p) } }
    secRows.push({ m: o.m, gp: o.gp ?? null, d: o.az > 0 && o.c > 0 && !o.sus ? o.c / o.az - 1 : null, rk, tvs: q.sector ?? null, tvi: q.industry ?? null, kind: vw?.t?.kind ?? null, vv: vw?.t?.v > 0 })
  }
  const sectors = sectorsPanel(secRows, { pe: market?.sectorPe ?? null })
  // the same two lines for the indexes, from 2000 where the series reaches that far
  const idx = market?.idx ? Object.fromEntries(Object.entries(market.idx).map(([k, x]) => { const ms = Object.keys(x.c).filter((m) => m >= '2000-01').sort(); return [k, { name: x.name, src: x.src, ...pace(ms, ms.map((m) => x.c[m]), market.cpi), c: ms.map((m) => r4(x.c[m])) }] })) : null
  // plan B7: the consumer prices from 2000 (the earliest start of any line), so the page can redraw both lines from a later month
  const cpi = market?.cpi ? Object.fromEntries(Object.entries(market.cpi).filter(([m]) => m >= '2000-01')) : null
  const cpiSa = market?.cpiSa ? Object.fromEntries(Object.entries(market.cpiSa).filter(([m]) => m >= '2000-01')) : null
  // The Shariah results are the stocks page's, word for word (compute.cjs): each stock's in its details, the funds here.
  // A fund's holdings are long (about 330 KB for 40 funds), so they wait in the details under `fund:<symbol>`, read when
  // the fund is opened; the list keeps each fund's verdict, weights, dates and calculator.
  const funds = computed.funds ? { ...computed.funds, list: computed.funds.list.map(({ bad, top, hist, ...head }) => head) } : null
  // (plan N4: its past verdicts, quarter by quarter, wait there too)
  // review 2026-12-07 (POST-HOC): the row of the card's own report is the card's verdict (the page says so), and the
  // history file can be older than the fund data, so that row takes the card's figures here
  const histOf = (f) => f.hist.map((h) => (h.live && h.as_of === f.as_of && h.filed === f.filed ? { ...h, state: f.state, badWeight: f.badWeight, unknownWeight: f.unknownWeight, purificationPct: f.purificationPct, purificationCoveredWeight: f.purificationCoveredWeight } : h))
  for (const f of computed.funds?.list ?? []) (details[bucketOf(`fund:${f.sym}`)] ??= {})[`fund:${f.sym}`] = { bad: f.bad, top: f.top, ...(f.hist ? { hist: histOf(f) } : {}) }
  const gone = (computed.gone ?? []).map((r) => { const [x, t] = r.sym.split(':'); return { sym: r.sym, s: t, x, m: 'us', n: r.was ?? r.name ?? '', note: r.short, dl: dlOf(r) } })
  return { v: 2, builtAt: new Date(now).toISOString(), stocks, details, ...(gone.length ? { gone } : {}), ...(funds ? { funds, shAt: computed.shariahBuilt ?? null } : {}), ...(cpi ? { cpi } : {}), ...(cpiSa ? { cpiSa, cpiSaSrc: market.cpiSaSrc } : {}), ...(idx ? { idx, cpiSrc: market.cpiSrc, marketAt: market.fetched, race: race(market.ytd) } : {}), ...(computed.rhcompq && !rhPanel(computed.rhcompq.rows).none ? { breadth: rhPanel(computed.rhcompq.rows) } : market?.breadth ? { breadth: { ...breadthPanel(market.breadth), src: market.breadth.src, fetched: market.breadth.fetched } } : {}), sectors, est: EST_NOTE, ...(market?.indexes ? { izones: izonesPanel(market.indexes) } : {}), ...(market?.spx && computed.usClose ? { contrib: contribPanel(market.spx, computed.stocks, computed.usClose) } : {}), ...(computed.pring ? { pring: { ...pringPanel(computed.pring.rows), err: computed.pring.meta?.d10err ?? null } } : {}), ...(market?.indicators ? { signals: indicatorsPanel({ ...market.indicators.s, fetched: market.indicators.fetched }, { backfill: computed.backfill, bpinfo: computed.bpinfo?.rows, pring: computed.pring?.rows }) } : {}) }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, sectorFile] = process.argv.slice(2) // sectorFile: azsector/rows (scripts/site/sector.js), optional
  if (!file) { console.error('usage: node scripts/site/snapshot.js <computed.json> [azsector rows.json]'); process.exit(1) }
  const computed = JSON.parse(fs.readFileSync(file, 'utf8')), rowsFile = sectorFile ? JSON.parse(fs.readFileSync(sectorFile, 'utf8')) : {}, sector = rowsFile.rows ?? {}, sics = rowsFile.sic ?? {}
  for (const s of computed.stocks) { s.sector = sector[s.sym] ?? null; s.sic = sics[s.sym] ?? null } // sic: every US stock's SEC SIC, as sector.js read it (the Sectors page)
  const studies = JSON.parse(fs.readFileSync(new URL('./data/studies.json', import.meta.url), 'utf8'))
  for (const s of computed.stocks) if (studies[s.sym]) s.study = studies[s.sym]
  const snap = buildSnapshot(computed, asOfOf(computed), { ...JSON.parse(fs.readFileSync(new URL('./data/market.json', import.meta.url), 'utf8')), ...(fs.existsSync(new URL('./data/breadth.json', import.meta.url)) ? { breadth: JSON.parse(fs.readFileSync(new URL('./data/breadth.json', import.meta.url), 'utf8')) } : {}), ...(() => { const f = ['./data/sector-pe.json', '../../pages/sector-pe.json'].map((x) => new URL(x, import.meta.url)).find((u) => fs.existsSync(u)); return f ? { sectorPe: JSON.parse(fs.readFileSync(f, 'utf8')) } : {} })(), ...(fs.existsSync(new URL('./data/spx-members.json', import.meta.url)) ? { spx: JSON.parse(fs.readFileSync(new URL('./data/spx-members.json', import.meta.url), 'utf8')) } : {}), ...(fs.existsSync(new URL('./data/indexes.json', import.meta.url)) ? { indexes: JSON.parse(fs.readFileSync(new URL('./data/indexes.json', import.meta.url), 'utf8')) } : {}), ...(fs.existsSync(INDICATORS) ? { indicators: JSON.parse(fs.readFileSync(INDICATORS, 'utf8')) } : {}) })
  for (const w of snap.signals?.warn ?? []) console.error(`indicators: ${w}`)
  const valued = snap.stocks.filter((o) => o.az > 0).length
  if (snap.stocks.length < 5 || !valued) { console.error(`only ${snap.stocks.length} stocks, ${valued} valued: the computation looks incomplete`); process.exit(1) }
  console.error(`${snap.stocks.length} stocks, ${valued} with an Aziz Value (${snap.stocks.filter((o) => o.sus).length} of them not ranked), ${snap.stocks.filter((o) => o.fav).length} favourites`)
  process.stdout.write(JSON.stringify(snap))
}
