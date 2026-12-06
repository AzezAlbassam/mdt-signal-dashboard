// Pull option chains from MarketData for every ticker on the watchlist, fold each session's
// volume into a rolling 20-session history, and write one compact snapshot per ticker.
//
//   node options/snapshot.js <dataDir> [--add MSTR,HOOD] [--remove XYZ] [--only MSTR] [--sync us.json,funds.json] [--resummarize]
//
// <dataDir> holds watchlist.json, removed.json, history/<T>.json and receives <T>.json + index.json.
// Runs once a trading day from a scheduled task (options/daily.sh); the page reads the
// snapshots as static files. The account's token is added to every request by the network the
// task runs in, never by this code.

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { chainRows, mergeSession, averageVolume, tickerSummary, nyDate, parseOccSymbol, chainDeltas, daysToExpiry, HOLIDAYS, addDays, isTradingDay, BUCKETS, EUROPEAN } from './engine.js'
import { pathToFileURL } from 'node:url'

const UA = 'options-liquidity-snapshot/1.0'
const MARKETDATA = 'https://api.marketdata.app/v1/options/chain'
// Credits left today, as the source last reported them (the free plan has 100 a day; a dated
// chain costs 1 credit per 1,000 symbols returned, at least 1).
export const credits = { remaining: null }
const UNAVAILABLE = 'source unavailable this pass'
// One address at a time (see fetchChain): the block that follows a change of address is waited
// out once a pass; main() resets this.
let blockWaited = false

const readJson = async (p, fallback) => {
  try {
    return JSON.parse(await readFile(p, 'utf8'))
  } catch {
    return fallback
  }
}

const cleanTickers = (s) =>
  (s ?? '').split(/[,\s]+/).map((t) => t.trim().toUpperCase().replace(/^\$/, '')).filter((t) => /^[A-Z.]{1,6}$/.test(t))

/**
 * The tickers on the owner's site lists, to keep the engine in step with them: the stocks page's
 * list document ({ symbols: ['NASDAQ:MSTR', ...] }) and the funds list ({ funds: [{ sym }] }).
 * Only symbols on the US exchanges join (Tadawul's codes, currencies and the like have no US
 * options); a document of another shape adds nothing.
 */
export const siteTickers = (docs) => cleanTickers(docs.flatMap((d) => [
  ...(Array.isArray(d?.symbols) ? d.symbols : []).map((s) => /^(NASDAQ|NYSE|AMEX):([A-Z.]+)$/.exec(s)?.[2] ?? ''),
  ...(Array.isArray(d?.funds) ? d.funds : []).map((f) => (typeof f?.sym === 'string' ? f.sym : '')),
]).join(','))

// NYSE 13:00 early closes (the full-day holidays are in engine.js).
// ponytail: a hand list through 2028 (from the exchange rules); add the next years before then.
const EARLY_CLOSE = new Set(['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24'])

// The feed runs 15 minutes behind the market, so every clock time here is the market time
// its data shows plus LAG. Index-ETF options (SPY, QQQ, IWM) trade 15 minutes past the close.
const LAG = 15

/** New York clock on a trading day — minutes since midnight and the day's close — or null. */
function nyClock(now) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  )
  const date = `${p.year}-${p.month}-${p.day}`
  if (p.weekday === 'Sat' || p.weekday === 'Sun' || HOLIDAYS.has(date)) return null
  return { m: Number(p.hour) * 60 + Number(p.minute), close: EARLY_CLOSE.has(date) ? 780 : 960 }
}
const finalAt = (c) => c.close + 15 + LAG + 5 // the feed shows 5 minutes past the last options trade

/** Whether the feed shows the session trading: 9:30 to the close (+15 for index-ETF options). */
export function marketOpen(now = new Date()) {
  const c = nyClock(now)
  return c != null && c.m >= 570 + LAG && c.m < c.close + 15 + LAG
}

/** The latest moment at or before `now` when a trading day's volume became final in the feed. */
export function lastClose(now = new Date()) {
  let t = new Date(Math.floor(now.getTime() / 60000) * 60000)
  for (let i = 0; i < 6 * 1440; i += 1) {
    const c = nyClock(t)
    if (c && c.m === finalAt(c)) return t
    t = new Date(t.getTime() - 60000)
  }
  return null
}

/**
 * What a long-running job should do next. GitHub's scheduler can start a job hours late,
 * so one job stays alive through the session instead of trusting the clock to start it:
 *   - inside the quote window: snapshot about once an hour
 *   - shortly before the window or the close: wait for it
 *   - otherwise: one snapshot if the last close is not captured yet, then stop
 * Returns { action: 'run' } | { action: 'wait', seconds } | { action: 'stop' }.
 */
export function plan(now, lastAttempt, lastSuccess = lastAttempt) {
  const c = nyClock(now)
  const since = lastAttempt ? (now - lastAttempt) / 60000 : Infinity
  const close = lastClose(now)
  // Captured means a pass succeeded after the close; a failed attempt does not count.
  const closeCaptured = lastSuccess && close && lastSuccess >= close
  const start = 600 + LAG
  // The first pass waits three minutes into the window: the busiest chains are stamped a
  // minute before they are fetched, and one stamped before the window is not today's quotes.
  const first = start + 3
  if (c && c.m >= start && c.m < c.close - 10 + LAG) {
    if (c.m < first) return { action: 'wait', seconds: (first - c.m) * 60 }
    if (since >= 55) return { action: 'run' }
    return { action: 'wait', seconds: Math.round(Math.min(60 - since, c.close - 10 + LAG - c.m) * 60) + 30 }
  }
  if (c && c.m < start && start - c.m <= 150) {
    if (!closeCaptured && since >= 55) return { action: 'run' }
    return { action: 'wait', seconds: (first - c.m) * 60 }
  }
  if (c && c.m >= c.close - 10 + LAG && c.m < finalAt(c)) return { action: 'wait', seconds: (finalAt(c) - c.m) * 60 + 30 }
  if (closeCaptured) return { action: 'stop' }
  // The close pass failed: try again about hourly through the evening, not all night.
  if (since < 55) return c && c.m < finalAt(c) + 180 ? { action: 'wait', seconds: Math.round((60 - since) * 60) } : { action: 'stop' }
  return { action: 'run' }
}

/**
 * When quotes are representative: 10:00 to 10 minutes before the close, New York. Spreads
 * in the first half hour and the last minutes are routinely two to three times wider.
 */
export function quoteWindow(now = new Date()) {
  const c = nyClock(now)
  return c != null && c.m >= 600 + LAG && c.m < c.close - 10 + LAG
}

/**
 * The moment after which the page should call the data late. The pass runs once a trading
 * day, shortly after the source rolls the previous session in at 9:30 New York (a scheduled
 * start can be late); the next one is due the next trading day, so the data is late from
 * 14:00 that day.
 */
export function staleAfter(now) {
  let t = new Date(Math.floor(now.getTime() / 60000) * 60000 + 12 * 3600000)
  for (let i = 0; i < 8 * 1440; i += 1) {
    const c = nyClock(t)
    if (c && c.m === 840) return t.toISOString()
    t = new Date(t.getTime() + 60000)
  }
  return null
}

/**
 * The trading day a missing chain counts against: today on a trading day, else the last one.
 * A pass on a weekend or holiday sees that day's chains again and adds no news.
 */
export function missDay(now) {
  return nyDate(nyClock(now) ? now : lastClose(now) ?? now)
}

/** When the chain itself was last updated, per the source's own stamp (UTC); null if unknown. */
function chainTime(raw, now) {
  const ts = raw?.timestamp
  if (typeof ts !== 'string') return null
  const d = new Date(`${ts.replace(' ', 'T')}Z`)
  return Number.isNaN(d.getTime()) || d > now ? null : d
}

/** The figures index.json carries for one ticker, from the contracts the page will read. */
function entryOf(snap, contracts, today) {
  const s = tickerSummary(contracts, today)
  return {
    price: snap.price, ...(snap.priceEstimated && { priceEstimated: true }), contracts: snap.rows.length, session: snap.session, historySessions: snap.historySessions, fetchedAt: snap.fetchedAt,
    tier: s.tier, medianSpread: s.medianSpread == null ? null : Math.round(s.medianSpread * 1000) / 1000,
    capacity: s.capacity, caps: s.caps, oi: s.oi,
  }
}

// While a session is still trading its volume is partial: ADV averages completed sessions only.
const completedSessions = (history, session, at) =>
  (history?.dates?.length ?? 0) - (marketOpen(at) && session === nyDate(at) && history?.dates?.at(-1) === session ? 1 : 0)

const COLS = ['sym', 'exp', 'type', 'strike', 'bid', 'ask', 'bidSize', 'volume', 'oi', 'delta', 'adv', 'sessions']


/**
 * The newest session the free and trial plans can read: a session's chains roll in at 9:30
 * New York on the next trading day (Thursday's on Friday morning, Friday's on Monday's).
 */
export function rolledSession(now) {
  const today = nyDate(now)
  const c = nyClock(now)
  for (let d = addDays(today, -1), i = 0; i < 15; d = addDays(d, -1), i += 1) {
    if (!isTradingDay(d)) continue
    let next = addDays(d, 1)
    while (!isTradingDay(next)) next = addDays(next, 1)
    if (next < today || (next === today && c && c.m >= 570)) return d
  }
  return null
}

const RATE = 0.04 // the flat rate engine.js reads deltas with

/**
 * The underlying's price from put-call parity, S = C − P + K·e^(−rT), for a chain that comes
 * without it (the HGX index: underlyingPrice null on every row, so no delta can be read).
 * Read in the nearest expiry at least a week out, at the strikes where call and put are quoted
 * tightest (nearest the money on a tie): the median of the three tightest, so one stale quote
 * cannot set it. Index options are European, so parity holds at every strike.
 * ponytail: no dividend term — about 0.2% a month at a 2% yield, enough for a delta band.
 */
function parityPrice(priced, day) {
  const quoted = new Map(priced.filter((o) => o.mid != null && daysToExpiry(o.expiry, day) >= 7).map((o) => [`${o.root} ${o.expiry} ${o.strike} ${o.type}`, o]))
  const pairs = []
  for (const c of quoted.values()) {
    const p = c.type === 'C' && quoted.get(`${c.root} ${c.expiry} ${c.strike} P`)
    if (p) pairs.push({ expiry: c.expiry, wide: c.ask - c.bid + p.ask - p.bid, atm: Math.abs(c.mid - p.mid), S: c.mid - p.mid + c.strike * Math.exp(-RATE * c.T) })
  }
  const nearest = pairs.map((x) => x.expiry).sort()[0]
  const best = pairs.filter((x) => x.expiry === nearest).sort((a, b) => a.wide - b.wide || a.atm - b.atm).slice(0, 3)
  const S = best.length === 3 ? best.map((x) => x.S).sort((a, b) => a - b)[1] : best[0]?.S
  return S > 0 ? S : null
}

/**
 * MarketData's columnar chain as the rows chainRows reads. Delta always comes from chainDeltas:
 * each expiry's smile and dividends, read from its own quotes (measured 2026-12-06 on 8 chains:
 * the source's deltas turn the wrong way between strikes 469 times, chainDeltas' never, and they
 * differ by over 0.1 on 16% of MSTR's and 21% of EOSE's contracts). The chain's time
 * is its newest quote; quotes stamped at or after the close are closing quotes (eod), which
 * are wider than the session's and are labelled so. chainSize is every symbol returned (what
 * the request cost), before any is dropped. `deltas` is chainDeltas; a test passes its own to
 * see what the method is given.
 */
export function fromMarketData(j, deltas = chainDeltas) {
  const n = j?.s === 'ok' ? j.optionSymbol?.length ?? 0 : 0
  const at = (k, i) => j[k]?.[i] ?? null
  let S = n ? j.underlyingPrice?.find((x) => x > 0) ?? null : null
  let newest = 0
  for (let i = 0; i < n; i += 1) newest = Math.max(newest, at('updated', i) ?? 0)
  const options = []
  const priced = []
  for (let i = 0; i < n; i += 1) {
    const sym = at('optionSymbol', i)
    const p = parseOccSymbol(sym)
    if (!p) continue
    const bid = at('bid', i)
    const ask = at('ask', i)
    const last = at('last', i)
    const stamp = at('updated', i) ?? newest
    const mid = bid > 0 && ask >= bid ? (bid + ask) / 2 : null
    priced.push({ ...p, T: (Date.parse(`${p.expiry}T21:00:00Z`) - stamp * 1000) / (365 * 86400000), mid, price: mid ?? (last > 0 ? last : null), bid, ask })
    options.push({
      option: sym, bid, ask, bid_size: at('bidSize', i), ask_size: at('askSize', i), last_trade_price: last,
      volume: at('volume', i), open_interest: at('openInterest', i), iv: at('iv', i), delta: at('delta', i),
      last_trade_time: stamp ? nyDate(new Date(stamp * 1000)) : '',
    })
  }
  const estimated = S == null && newest ? parityPrice(priced, nyDate(new Date(newest * 1000))) : null
  S ??= estimated
  // The source's own deltas, when it sends them, are read contract by contract from each quote:
  // a deep put on a wide quote reads -0.85 where it is -1 and lands in the band. Never used.
  const computed = deltas(priced, S)
  options.forEach((o, i) => { o.delta = computed[i] })
  const time = newest ? new Date(newest * 1000) : null
  const c = time && nyClock(time)
  return {
    timestamp: time ? time.toISOString().slice(0, 19).replace('T', ' ') : undefined,
    eod: !c || c.m >= c.close,
    chainSize: n,
    ...(estimated != null && { priceEstimated: true }),
    data: { current_price: S, options },
  }
}

/**
 * A session's end-of-day chain, asked for by its date: priced per 1,000 symbols, where an
 * undated request is priced per symbol (SPY alone cost 5,029 credits). Expiries a week to
 * 2,200 days out (SPX lists five Decembers ahead). `check` asks only for the calls of MarketData's
 * default expiration (the next monthly after the date): a few hundred symbols, 1 credit.
 */
async function fetchChain(ticker, now = new Date(), check = false) {
  const day = rolledSession(now)
  const which = check ? 'side=call' : `expiration=all&from=${addDays(day, 7)}&to=${addDays(day, 2200)}`
  const url = `${MARKETDATA}/${encodeURIComponent(ticker)}/?date=${day}&${which}`
  let status = 0
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      // A request that hangs is a failed attempt: one dead connection must not hold the pass.
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) })
      const left = Number(res.headers.get('x-api-ratelimit-remaining') ?? NaN)
      if (Number.isFinite(left)) credits.remaining = left
      status = res.status
      if (status === 200 || status === 203) return fromMarketData(await res.json())
      const body = await res.json().catch(() => null)
      if (status === 404 && body?.s === 'no_data') throw Object.assign(new Error('no listed options'), { noOptions: true })
      // One address at a time: when the network's way out changes, MarketData blocks the
      // account for five minutes. Wait it out on the same connection, then ask again — once a
      // pass: a way out that keeps changing would spend the pass waiting, so a second block
      // stops it like the day's credits running out, and the rest waits for the next run.
      if (status === 403 && body?.blockedIP) {
        if (blockWaited) throw Object.assign(new Error('MarketData blocked the account again: the address changed twice this pass'), { budget: true, blocked: true })
        blockWaited = true
        await new Promise((r) => setTimeout(r, 330000))
        continue
      }
      // The account itself is refused (no key, wrong key, plan): no other ticker will do better.
      if (status === 401 || status === 402 || status === 403) throw Object.assign(new Error(`MarketData refused the account (${status} ${body?.errmsg ?? ''})`.trim()), { fatal: true })
      if (status === 429) throw Object.assign(new Error(CREDITS_GONE), { budget: true })
    } catch (e) {
      if (e.noOptions || e.fatal || e.budget) throw e
      status = e.name === 'TimeoutError' ? 'no answer in 60 s' : String(e.cause?.code ?? e.message)
    }
    await new Promise((r) => setTimeout(r, 5000 * attempt))
  }
  throw new Error(`MarketData did not answer (${status})`)
}

const CREDITS_GONE = "MarketData's daily credits are used up (they reset at 9:30 New York)"

export async function snapshotTicker(ticker, dataDir, now) {
  const raw = await fetchChain(ticker, now)
  const today = nyDate(now)
  const { rows, volumes, session, totalVolume, price } = chainRows(raw, ticker, today)
  if (rows.length === 0) throw Object.assign(new Error('no listed options'), { noOptions: true })
  // A chain missing a whole field (a renamed column, a broken feed) would size every contract
  // at zero and still pass validation: count it as a failed fetch, keep the last snapshot.
  // (A field that is there but zero is real: some small chains have no quotes at all.)
  const listed = raw?.data?.options ?? []
  for (const [k, what] of [['bid', 'bid prices'], ['ask', 'ask prices'], ['open_interest', 'open interest']]) {
    if (listed.length >= 20 && !listed.some((o) => o[k] != null)) throw new Error(`chain came back without ${what}`)
  }
  const quoted = rows.filter((r) => r.bid > 0)
  if (quoted.filter((r) => r.delta == null).length > quoted.length / 2) throw new Error('chain came back without deltas')

  // History: one figure per contract per session, the day's final volume.
  const histPath = join(dataDir, 'history', `${ticker}.json`)
  let history = await readJson(histPath, null)
  if (session && totalVolume > 0) {
    history = mergeSession(history, session, volumes)
    await writeFile(histPath, JSON.stringify(history))
  }

  // Quotes count as representative only when the chain itself is from the quote window: a
  // source can return a chain it last updated before today's open. Otherwise keep the last
  // representative quotes for any contract that already has them.
  const dataTime = chainTime(raw, now) ?? now
  const fresh = !raw.eod && quoteWindow(dataTime)
  const completed = completedSessions(history, session, now)
  const prev = await readJson(join(dataDir, `${ticker}.json`), null)
  const prevQuotes = new Map()
  if (prev?.rows) {
    const ci = Object.fromEntries(prev.cols.map((c, i) => [c, i]))
    for (const r of prev.rows) prevQuotes.set(r[ci.sym], { bid: r[ci.bid], ask: r[ci.ask], bidSize: r[ci.bidSize] })
  }
  // Only the same session's intraday quotes are better than its closing ones.
  const keepPrev = !fresh && Boolean(prev?.quotesIntraday) && nyDate(new Date(prev.quotesFrom)) === nyDate(dataTime)
  const quotesFrom = keepPrev ? prev.quotesFrom : dataTime.toISOString()
  const quotesIntraday = fresh || keepPrev

  const expiries = [...new Set(rows.map((r) => r.expiry))].sort()
  const expIndex = new Map(expiries.map((e, i) => [e, i]))
  const contracts = rows.map((r) => {
    const q = keepPrev && prevQuotes.has(r.sym) ? prevQuotes.get(r.sym) : r
    const { adv, sessions } = averageVolume(history?.vol?.[r.sym]?.slice(0, completed))
    // Round here, once: the summary below must be computed from exactly the values the
    // page will read, or a contract on a delta boundary counts in one and not the other.
    const delta = r.delta == null ? null : Math.round(r.delta * 1000) / 1000
    return { ...r, bid: q.bid, ask: q.ask, bidSize: q.bidSize, delta, adv: Math.round(adv * 10) / 10, sessions }
  })
  const out = contracts.map((c) => [
    c.sym, expIndex.get(c.expiry), c.type, c.strike, c.bid, c.ask, c.bidSize, c.volume, c.oi, c.delta, c.adv, c.sessions,
  ])
  const snap = {
    ticker,
    price,
    ...(raw.priceEstimated && { priceEstimated: true }), // from put-call parity: the source sent no price
    cboeTimestamp: raw.timestamp ?? null,
    fetchedAt: now.toISOString(),
    quotesFrom,
    quotesIntraday,
    session,
    historySessions: completed,
    sessionInProgress: completed < (history?.dates?.length ?? 0),
    historyDates: history?.dates ?? [],
    expiries,
    cols: COLS,
    rows: out,
  }
  await writeFile(join(dataDir, `${ticker}.json`), JSON.stringify(snap))
  // The chain's size prices its next request (see main).
  return { ...entryOf(snap, contracts, today), chainSize: raw.chainSize }
}

/**
 * Recompute a stored snapshot with the current engine, without asking the source: ADV from
 * the history, then the index figures. Run after the method changes, so the list and the tool
 * agree before the next pass.
 */
export async function resummarize(ticker, dataDir) {
  const path = join(dataDir, `${ticker}.json`)
  const snap = await readJson(path, null)
  if (!snap?.rows) return null
  const history = await readJson(join(dataDir, 'history', `${ticker}.json`), null)
  const at = new Date(snap.fetchedAt)
  // Snapshots written before chainTime() was checked: a chain older than its label.
  const ct = chainTime({ timestamp: snap.cboeTimestamp }, at)
  if (ct && snap.quotesFrom && ct < new Date(snap.quotesFrom)) {
    snap.quotesFrom = ct.toISOString()
    snap.quotesIntraday = quoteWindow(ct)
  }
  // Which sessions were complete was decided when the snapshot was taken; keep that.
  const completed = snap.historySessions ?? 0
  const ci = Object.fromEntries(snap.cols.map((c, i) => [c, i]))
  const contracts = snap.rows.map((r) => {
    const { adv, sessions } = averageVolume(history?.vol?.[r[ci.sym]]?.slice(0, completed))
    r[ci.adv] = Math.round(adv * 10) / 10
    r[ci.sessions] = sessions
    return {
      sym: r[ci.sym], expiry: snap.expiries[r[ci.exp]], type: r[ci.type], strike: r[ci.strike], bid: r[ci.bid], ask: r[ci.ask],
      bidSize: r[ci.bidSize], volume: r[ci.volume], oi: r[ci.oi], delta: r[ci.delta], adv: r[ci.adv], sessions: r[ci.sessions],
    }
  })
  await writeFile(path, JSON.stringify(snap))
  return entryOf(snap, contracts, nyDate(at))
}

export async function main() {
  // A pass must end, be saved and be flagged well inside the scheduled session's limits. Its
  // 40 minutes count from here, so the source check, a block waited out and the retries all
  // come out of them; past the budget nothing new is fetched.
  const budget = Date.now() + 40 * 60000
  blockWaited = false
  const [dataDir, ...rest] = process.argv.slice(2)
  if (rest.includes('--plan')) {
    const idx = await readJson(join(dataDir ?? '.', 'index.json'), null)
    // Pace by the last attempt, or a dead source is hammered; the close counts only once a
    // pass succeeded after it.
    const at = (s) => (s ? new Date(s) : null)
    const p = plan(new Date(), at(idx?.attemptedAt ?? idx?.updatedAt), at(idx?.updatedAt))
    console.log(p.action === 'wait' ? `wait ${p.seconds}` : p.action)
    return
  }
  if (!dataDir) throw new Error('usage: node options/snapshot.js <dataDir> [--add T,..] [--remove T,..] [--only T,..] [--sync list.json,..] [--resummarize]')
  if (rest.includes('--resummarize')) {
    const index = await readJson(join(dataDir, 'index.json'), null)
    if (!index?.tickers) throw new Error(`no index.json in ${dataDir}`)
    let n = 0
    for (const [t, e] of Object.entries(index.tickers)) {
      const s = e.noOptions ? null : await resummarize(t, dataDir)
      if (s) { index.tickers[t] = { ...e, ...s }; n += 1 }
    }
    if (!index.staleAfter && index.updatedAt) index.staleAfter = staleAfter(new Date(index.updatedAt))
    await writeFile(join(dataDir, 'index.json'), JSON.stringify(index, null, 2))
    console.log(`resummarized ${n} tickers with the current engine`)
    return
  }
  const arg = (name) => {
    const i = rest.indexOf(name)
    return i >= 0 ? rest[i + 1] : ''
  }
  await mkdir(join(dataDir, 'history'), { recursive: true })

  // Watchlist = the seed in the repo ∪ what was added since − what was removed since.
  const seed = await readJson(new URL('./watchlist.json', import.meta.url), [])
  const stored = await readJson(join(dataDir, 'watchlist.json'), [])
  const removed = new Set(await readJson(join(dataDir, 'removed.json'), []))
  const add = cleanTickers(arg('--add'))
  for (const t of add) removed.delete(t)
  for (const t of cleanTickers(arg('--remove'))) {
    removed.add(t)
    await rm(join(dataDir, `${t}.json`), { force: true }) // the page must not find it and show it as current
  }
  // --sync a.json,b.json: every ticker on the site's lists joins, except one removed by hand.
  // A list that cannot be read costs the day's additions, never the day's data.
  const synced = siteTickers(await Promise.all((arg('--sync') ?? '').split(',').filter(Boolean).map((f) =>
    readFile(f, 'utf8').then(JSON.parse).catch((e) => { console.log(`sync skipped ${f}: ${e.message}`); return null }))))
  const watchlist = [...new Set([...seed, ...stored, ...add, ...synced])].filter((t) => !removed.has(t))
  await writeFile(join(dataDir, 'watchlist.json'), JSON.stringify(watchlist))
  await writeFile(join(dataDir, 'removed.json'), JSON.stringify([...removed]))

  // --only refreshes tickers on the list; anything else would leave a snapshot nobody updates.
  const only = cleanTickers(arg('--only'))
  const targets = only.length ? only.filter((t) => watchlist.includes(t)) : watchlist
  if (only.length > targets.length) console.log(`--only: not on the list, skipped: ${only.filter((t) => !targets.includes(t)).join(', ')}`)
  const prevIndex = await readJson(join(dataDir, 'index.json'), { tickers: {} })
  // An entry written for other durations (the list of them changed) is recomputed from its
  // snapshot: a ticker this pass does not refetch would otherwise fail the independent check.
  for (const [t, e] of Object.entries(prevIndex.tickers ?? {})) {
    if (!e.caps || e.caps.C?.length === BUCKETS.length) continue
    const again = await resummarize(t, dataDir)
    if (again) prevIndex.tickers[t] = { ...e, ...again }
  }
  const now = new Date()
  // A partial run (--only) refreshes its tickers but is not a pass: it neither moves the
  // schedule's clock nor tells the page the whole list is fresh.
  const index = only.length
    ? { updatedAt: prevIndex.updatedAt, attemptedAt: prevIndex.attemptedAt, staleAfter: prevIndex.staleAfter, marketOpen: marketOpen(now), tickers: {} }
    : { updatedAt: now.toISOString(), attemptedAt: now.toISOString(), staleAfter: staleAfter(now), marketOpen: marketOpen(now), tickers: {} }
  for (const t of watchlist) if (prevIndex.tickers?.[t]) index.tickers[t] = prevIndex.tickers[t]

  // An end-of-day chain is final once its session has rolled in: a ticker that already has that
  // session (and no error) is not asked again, and one without options is asked once a session,
  // so the day's second run and runs on weekends and holidays cost nothing. --only always asks.
  const rolled = rolledSession(now)
  const current = (t) => {
    const p = prevIndex.tickers?.[t]
    return p?.noOptions ? p.checked === rolled : Boolean(p && p.session === rolled && !p.error && !p.pending)
  }
  const due = only.length ? targets : targets.filter((t) => !current(t))
  // Nothing refreshed, so the clocks stay; only a removal changes the index, and it must still
  // reach the page (its snapshot is gone).
  const unchanged = async (why) => {
    console.log(`nothing to refresh: ${why}`)
    if (Object.keys(index.tickers).length !== Object.keys(prevIndex.tickers ?? {}).length) {
      await writeFile(join(dataDir, 'index.json'), JSON.stringify({ ...prevIndex, tickers: index.tickers }, null, 2))
    }
  }
  if (!due.length) {
    await unchanged(only.length ? 'none of the --only tickers is on the list' : `every ticker already has session ${rolled}`)
    return
  }
  if (due.length < targets.length) console.log(`${targets.length - due.length} tickers already have session ${rolled}: not asked again`)

  const outageExit = async (why) => {
    // Only what this pass set out to refresh is flagged: a ticker with the newest session lacks nothing.
    for (const t of due) {
      const prev = prevIndex.tickers?.[t]
      if (index.tickers[t] !== prev) continue // refreshed before the source went away
      index.tickers[t] = prev?.noOptions ? prev : { ...(prev ?? { pending: true }), error: UNAVAILABLE }
    }
    index.updatedAt = prevIndex.updatedAt ?? index.updatedAt
    index.staleAfter = prevIndex.staleAfter ?? index.staleAfter
    console.log(`OUTAGE: ${why} — nothing more fetched, counted or removed`)
    await writeFile(join(dataDir, 'index.json'), JSON.stringify(index, null, 2))
    process.exitCode = 1
  }

  // Stalest first, so a pass the day's credits cannot finish refreshes the oldest data;
  // tickers known to have no options last. What a missing chain means is decided only after
  // the whole pass (below).
  const wasListed = (t) => { const p = prevIndex.tickers?.[t]; return Boolean(p && !p.noOptions && p.price != null) }
  const age = (t) => { const p = prevIndex.tickers?.[t]; return p?.noOptions ? '~' : p?.fetchedAt ?? '' }
  const queue = [...due].sort((a, b) => (age(a) < age(b) ? -1 : age(a) > age(b) ? 1 : 0)) // not localeCompare: it puts '~' first
  let noOptions = 0
  let stop = null // why fetching ended early: the account refused, no credits left today, or a second block
  const failed = [] // [ticker, its first error]
  const lost = []
  const unseen = []
  const attempted = []
  const run = async (t) => {
    if (!attempted.includes(t)) attempted.push(t)
    try {
      index.tickers[t] = await snapshotTicker(t, dataDir, new Date())
      return true
    } catch (e) {
      if (e.fatal || e.budget) { stop ??= e; attempted.splice(attempted.lastIndexOf(t), 1); queue.unshift(t); return true }
      if (!e.noOptions) return e
      if (wasListed(t)) lost.push(t)
      else unseen.push(t)
      return true
    }
  }

  // One small request answers for the source before anything else is asked: the calls of one
  // SPY expiration, 1 credit where SPY's whole chain costs about 10. If it is refused or comes
  // back empty, nothing can be refreshed: keep everything as it is, flagged. The day's credits
  // already gone is not the source gone: nothing is flagged or written until they reset. SPY
  // itself waits its turn in the queue. (--only answers for itself.)
  if (!only.length) {
    const why = await fetchChain('SPY', now, true).then((raw) => (raw.data.options.length ? null : new Error('no listed options')), (e) => e)
    if (why?.budget && !why.blocked) { await unchanged(why.message); return }
    if (why) { await outageExit(`no chain for SPY (${why.message})`); return }
  }

  // What a chain will cost: 1 credit per 1,000 symbols it came back with last time; before
  // that, from the contracts kept (about 6 in 10 of the symbols returned), with one to spare;
  // before any fetch, a guess on the dear side.
  const cost = (t) => {
    const p = prevIndex.tickers?.[t]
    if (p?.chainSize != null) return Math.max(1, Math.ceil(p.chainSize / 1000))
    // Never fetched: a stock's chain is 1 to 5 credits, an index's 9 to 28 (SPX: 27,264 symbols).
    return !p || p.pending ? (EUROPEAN.has(t) ? 30 : 3) : Math.ceil((p.contracts ?? 0) / 600) + 1
  }
  // MarketData serves any request while 1 credit is left, whatever it then costs, so every
  // fetch leaves 1 for the next run's check. One too dear for what is left is skipped and the
  // cheaper ones behind it still go: no fixed reserve sits unspent at the end of the day.
  const affordable = (t) => credits.remaining == null || credits.remaining >= cost(t) + 1
  const more = () => !stop && Date.now() < budget && !(credits.remaining != null && credits.remaining < 2)
  const worker = async () => {
    while (more()) {
      const i = queue.findIndex(affordable)
      if (i < 0) break
      const [t] = queue.splice(i, 1)
      const r = await run(t)
      if (r !== true) failed.push([t, r])
    }
  }
  // One request at a time, so they share one connection and one address (see fetchChain).
  await Promise.all(Array.from({ length: 1 }, worker))
  if (stop?.fatal) { await outageExit(stop.message); return }
  // What the pass did not reach keeps its last data and goes first next time. The day's credits
  // stopping it is the free plan's rotation working as meant; a second block or the time
  // budget means the pass did not do its job (see incomplete, below).
  const creditStop = stop ? !stop.blocked : credits.remaining != null && (credits.remaining < 2 || !queue.some(affordable))
  if (creditStop && !attempted.length) { await unchanged(CREDITS_GONE); return } // the check took the last of them
  const short = stop?.message ?? (creditStop ? `${credits.remaining} credits left` : null)
  const waiting = queue.splice(0)
  if (waiting.length) console.log(`${waiting.length} tickers wait for the next pass (${short ?? 'time budget'})`)
  let failures = 0
  let listedFailures = 0 // a new ticker that fails says nothing about the source
  for (const [t, first] of failed) {
    let r = first
    if (more() && affordable(t)) {
      await new Promise((res) => setTimeout(res, 1500))
      r = await run(t)
      if (r === true) continue
    }
    failures += 1
    if (wasListed(t)) listedFailures += 1
    // A ticker never fetched yet stays pending, so the page does not grade it.
    index.tickers[t] = { ...(index.tickers[t] ?? { pending: true }), error: String(r.message ?? r) }
    console.log(`${t}: FAILED — ${r.message ?? r}`)
  }
  // A few listed tickers losing their chain is news about those tickers. Most of them
  // losing it at once is the source being down — on 20 Nov 2026 Cboe closed its feed to
  // outside callers and every ticker came back empty — and must not erase anything: keep
  // the last snapshots, flag them, count nothing, keep the last good time, fail the run.
  const listed = attempted.filter(wasListed)
  const outage = listed.length >= 10 && lost.length + listedFailures > 0.2 * listed.length
  // One miss per trading day, not per pass: hourly passes must not turn one bad day into
  // three. (Counts from before lastMiss existed were per pass, so they start over.)
  const day = missDay(now)
  const miss = (prev) => {
    const counted = prev?.lastMiss ? prev.misses ?? 0 : 0
    return prev?.lastMiss === day ? { misses: counted, lastMiss: day } : { misses: counted + 1, lastMiss: day }
  }
  for (const t of lost) {
    const prev = prevIndex.tickers[t]
    if (outage) { index.tickers[t] = { ...prev, error: UNAVAILABLE }; continue }
    const m = miss(prev)
    if (m.misses < 3) { index.tickers[t] = { ...prev, error: 'no chain returned', ...m }; continue }
    noOptions += 1
    index.tickers[t] = { noOptions: true, checked: rolled }
    await rm(join(dataDir, `${t}.json`), { force: true })
  }
  // A ticker never seen with a chain (a newly added one) stays pending: during an outage the
  // answer says nothing, and otherwise it takes empty answers on three trading days — the
  // source also answers empty, now and then, for a symbol that has options. One known to have
  // none records the session it was asked for, so it is asked once a session.
  for (const t of unseen) {
    const prev = prevIndex.tickers?.[t]
    if (prev?.noOptions) { index.tickers[t] = outage ? prev : { ...prev, checked: rolled }; continue }
    if (outage) { index.tickers[t] = { ...(prev ?? { pending: true }), error: UNAVAILABLE }; continue }
    const m = miss(prev)
    if (m.misses < 3) { index.tickers[t] = { ...(prev ?? {}), pending: true, error: 'no chain returned', ...m }; continue }
    noOptions += 1
    index.tickers[t] = { noOptions: true, checked: rolled }
    await rm(join(dataDir, `${t}.json`), { force: true })
  }
  // A pass the time budget or a second block stopped before it asked for half of what it set
  // out to did not do its job: the page keeps the last full update's time, and calls the data
  // late when it is.
  const incomplete = !outage && !creditStop && waiting.length > due.length / 2
  if (outage || incomplete) {
    index.updatedAt = prevIndex.updatedAt ?? index.updatedAt
    index.staleAfter = prevIndex.staleAfter ?? index.staleAfter
  } else if (!only.length) {
    // The source answered, so a ticker this pass did not reach is only waiting its turn (the
    // page dates each one). Left flagged, one outage would hold the "last update failed" banner
    // until the rotation came round to every ticker: about 11 days on the free plan.
    for (const [t, e] of Object.entries(index.tickers)) {
      if (e.error === UNAVAILABLE) { const { error, ...rest } = e; index.tickers[t] = rest }
    }
  }
  console.log(`retried ${failed.length} after throttling`)
  // Exactly one summary line per pass: this one, OUTAGE:, INCOMPLETE: or "nothing to refresh:".
  const counts = `${attempted.length} of ${due.length} tickers fetched: ${attempted.length - failures - lost.length - unseen.length} with options, ${unseen.length} with none returned (${noOptions} now marked without), ${lost.length} lost their chain, ${failures} failed; credits left ${credits.remaining ?? 'unknown'}`
  if (outage) console.log(`OUTAGE: ${lost.length + failures} of ${listed.length} listed tickers unreachable — nothing counted or removed (${counts})`)
  else if (incomplete) console.log(`INCOMPLETE: ${short ?? 'the time budget ran out'}, with ${waiting.length} of ${due.length} tickers not asked; the last full update's time is kept (${counts})`)
  else console.log(counts)
  await writeFile(join(dataDir, 'index.json'), JSON.stringify(index, null, 2))
  if (outage || incomplete || failures > targets.length / 2) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
