// Shared SEC fetch for the stock loader (sec-load.js) and the fund loader (fund-load.js).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { secInputs, factsAsOf, withReads, revenueLike } from '../../engine/sec-facts.js';
import { quarterOn } from '../../engine/funds.js';
import { foreignInputs, fxRates, archiveCache } from '../sec/foreign-shariah.js';

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// The contact header SEC requires goes to SEC's own hosts only (fix review 2026-11-22: it had been sent to FRED too);
// other sites get curl's own default client name (FRED drops an unknown one)
export const uaFor = (url, ua) => (/(^|\.)sec\.gov$/.test(new URL(url).hostname) ? ua : null);

// GET with SEC's required contact header. A 404 is no data (null); a 403 or 429 (SEC's rate limit, which lasts about
// ten minutes) or a server error is waited out, doubling from 30 s, with a sixth try after about 15 minutes (fix review
// 2026-11-22: a throttled fetch had read as a company without numbers). Still refused then, the run stops: the loaders
// write at the end, so nothing is written (final check 2026-11-22: the fifth try came before the block lifted). A
// server error or a dropped connection that lasts reads as no data, as before. SEC_BACKOFF_MS shortens the wait in tests.
export function getter() {
  const UA = process.env.SEC_USER_AGENT;
  if (!UA) throw new Error('SEC_USER_AGENT is not set');
  const base = +(process.env.SEC_BACKOFF_MS ?? 30e3);
  return (url, json = true) => {
    const ua = uaFor(url, UA);
    let code = 0, refused = false;
    for (let i = 0; i < 6; i++) {
      if (i) sleep(base * 2 ** (i - 1));
      try {
        sleep(150);
        // the contact header goes to curl on stdin (-H @-), never on its command line, where `ps` would show it
        const out = execFileSync('curl', ['-s', '--max-time', '60', '-w', '\n%{http_code}', ...(ua ? ['-H', '@-'] : []), url], { maxBuffer: 1 << 28, ...(ua ? { input: `User-Agent: ${ua}\n` } : {}) }).toString();
        const cut = out.lastIndexOf('\n'), body = out.slice(0, cut);
        code = +out.slice(cut + 1);
        refused ||= code === 403 || code === 429;
        if (code === 200) return json ? JSON.parse(body) : body;
        if (code === 404) return null;
      } catch { code = 0; /* a dropped connection or a broken body: try again */ }
    }
    // (a refusal on any try, whatever the last one got: review of the final check, five 429s and then a 503 read as none)
    if (refused) throw new Error(`SEC refused ${url} (HTTP 403/429) for about 15 minutes: stopped, nothing written`);
    return null;
  };
}

// Entries that had numbers last time and have none now (a refused or failed fetch reads as 'no XBRL facts'), or lost
// their industry code (a refused submissions fetch): the weekly run stops on more than a few (audit 2026-11-22)
// (and a foreign filer whose quarter came from its 6-K last time and does not now: a refused or failed document fetch)
export const newErrors = (prev, next) => Object.entries(next).filter(([k, v]) => prev?.[k] && !prev[k].error && (v?.error || (prev[k].sic && !v?.sic) || (prev[k].fx && prev[k].period && !v?.period)))
  .map(([k, v]) => `${k} (${v?.error ?? (v?.sic ? `no 6-K quarter: ${v?.foreignError ?? 'none'}` : 'no SIC')})`);
export const MAX_NEW_ERRORS = 5;
// funds that had their holdings last time and have none now (a refused N-PORT fetch): any one stops the run (fix review
// round 2: XLK and SPUS would have been published as «ما لقينا تقرير مكوناته»)
export const lostFunds = (prev, next) => next.filter((f) => !f.rows && f.err && prev.find((p) => p.sym === f.sym)?.rows).map((f) => `${f.sym} (${f.err})`);

// A foreign filer's share count is on the basis of its US security (an ADS of k ordinary shares: foreign-shariah.js,
// c.fx.ads), so a fund's price must be too. A holding of the home-market share (a non-US ISIN: TSMC's TW0002330008, SK
// hynix's KR7000660001) is 1/k of an ADS: its price x k. The ADS itself has a US ISIN, or no ISIN and the US ticker. With
// k unknown, or no way to tell which security is held, there is no price on that basis (null: the holding stays unjudged).
export function onUsSecurity(price, h, c, usTicker) {
  if (!(price > 0) || !c?.fx || c.fx.ads === 1) return price;
  if (!(c.fx.ads > 0)) return null;
  if (/^US/.test(h.isin ?? '') || (!h.isin && h.ticker && h.ticker === usTicker)) return price;
  return h.isin ? price * c.fx.ads : null;
}

// Which near-line holdings get their quarter average first (band-needed.json): those whose answer can change a fund's
// verdict (verification 2026-11-22: 8 of the first 10 could change none). In a passing fund, a pass that would turn
// unknown, or an unknown whose fail would cross 5% (final check 2026-11-22: an unknown row's weight is already in the
// sum: DHI's 0.103% in SPUS was counted twice); in an unjudged fund under 5% non-compliant, an unknown that would pass
// it, or any row whose fail would cross 5%; never a fund past its 150 days.
export const canFlip = (f, x) => {
  if (f.old || !(f.badWeight < 0.05)) return false;
  const w = Math.abs(x.w), sum = f.badWeight + f.unknownWeight;
  if (f.state === 'مختلط جائز') return x.s === 'ما ينحكم' ? f.badWeight + w >= 0.05 : sum + w >= 0.05;
  return (x.s === 'ما ينحكم' && sum - w < 0.05) || f.badWeight + w >= 0.05;
};

// The average daily close over a quarter from saved bars ({date: [...], close: [...]}): only when the bars run from the
// quarter's start (give or take a long weekend) to past its end, with 40 trading days or more; else null. The stock page
// carries these, so its verdict does not wait for TradingView (2026-11-23).
export function barsQuarterAvg(b, start, end) {
  const days = (b?.date ?? []).map((d, i) => [d, b.close[i]]).filter(([d, c]) => d >= start && d <= end && c > 0);
  if (days.length < 40 || !(b.date.at(-1) >= end) || (Date.parse(days[0][0]) - Date.parse(start)) / 864e5 > 5 || (Date.parse(end) - Date.parse(days.at(-1)[0])) / 864e5 > 5) return null;
  return { a: days.reduce((s, [, c]) => s + c, 0) / days.length, n: days.length, last: b.date.at(-1) };
}

// ticker -> CIK and the list of companies (SEC company_tickers.json)
export function companies(get) {
  const rows = Object.values(get('https://www.sec.gov/files/company_tickers.json') ?? {}).map((r) => ({ cik: String(r.cik_str).padStart(10, '0'), ticker: r.ticker, title: r.title }));
  if (rows.length < 5000) throw new Error('SEC company list did not load');
  return [...rows, ...MISSING.filter((m) => !rows.some((r) => r.ticker === m.ticker))];
}
// POST-HOC 2026-12-07: listed companies SEC's ticker file leaves out, each checked against the company's own SEC
// submissions (name and ticker) on the date given. SEC's own row wins if the file gains the ticker.
const MISSING = [{ cik: '0001428439', ticker: 'ROKU', title: 'ROKU, INC' }]; // submissions: ROKU, INC, tickers [ROKU], Nasdaq (2026-12-07)

// ICE BofA US Corporate Index effective yield (A8), daily, percent -> average over a period; another FRED series by id
// (DTB3: the 3-month Treasury bill, for the interest a fund earns on its own bills and money funds)
export function yieldAverager(get, id = 'BAMLC0A0CMEY') {
  const yields = (get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, false) ?? '').trim().split('\n').slice(1)
    .map((l) => l.split(',')).filter(([, v]) => v && v !== '.').map(([d, v]) => [d, +v]);
  if (!yields.length) throw new Error('FRED yield series did not load');
  return (a, b) => { const v = yields.filter(([d]) => d >= a && d <= b).map(([, y]) => y); return v.length ? v.reduce((s, y) => s + y, 0) / v.length : null; };
}

// 0.00% convertible notes read from the filings (data/shariah/zero-coupon.json). POST-HOC 2026-12-07 (plan M17/N1): they
// COUNT as borrowing in the debt test (our reading of the research, Al Rajhi Capital did not answer; not a fatwa).
// ZERO_COUNTS = false puts them back in the high reading only, as before
export const ZERO_COUNTS = true;
const ZERO = (() => { try { return JSON.parse(readFileSync(new URL('../../data/shariah/zero-coupon.json', import.meta.url), 'utf8')).companies ?? {}; } catch { return {}; } })();
export const zeroCouponOf = (cik) => (ZERO_COUNTS ? null : ZERO[cik] ?? null);
// a hand read of the debt with 0.00% notes read beside it (debt.zero): one figure, the notes included
export const countZero = (read) => (ZERO_COUNTS && read?.debt?.zero > 0
  ? { ...read, debt: { ...read.debt, v: read.debt.v + read.debt.zero, zero: 0, where: `${read.debt.where} (with the 0.00% convertible notes, ${read.debt.zero})` } } : read);

// does SEC's data hold any fact from a filing made on or after that date?
// (only a 10-Q's or 10-K's facts: a prospectus's fee exhibit filed later is not the report, POST-HOC 2026-12-07)
const factsFiledFrom = (cf, d) => Object.values(cf.facts ?? {}).some((nsx) => Object.values(nsx).some((t) => Object.values(t.units ?? {}).some((us) => us.some((x) => x.filed >= d && /^10-[QK]/.test(x.form ?? '')))));

// A foreign private issuer: a 20-F, 40-F or 6-K among its filings of the last 400 days
export const foreignFiler = (sub, today = new Date().toISOString().slice(0, 10)) => {
  const r = sub?.filings?.recent ?? {}, from = new Date(Date.parse(today) - 400 * 864e5).toISOString().slice(0, 10);
  return (r.form ?? []).some((f, i) => /^(20-F|40-F|6-K)/.test(f) && r.filingDate[i] >= from);
};
// What the foreign path needs (scripts/sec/foreign-shariah.js): the getter, kept on disk for filing documents when
// SEC_ARCHIVE_CACHE names a folder; FRED's exchange and 3-month rates; the corporate yield
export const foreignContext = (get, avgYield) => {
  const cached = archiveCache(get, process.env.SEC_ARCHIVE_CACHE);
  // annualFacts: the latest 20-F / 40-F's own XBRL instance where companyfacts lacks it (it lacked the IFRS annual reports
  // of June year ends filed in the autumn of 2026 on 2026-12-07), for the annual path of foreign-shariah.js
  // annualRevenueFree (review 2026-12-07, POST-HOC): that report's own XBRL shows a year ending on D without revenue (revenueFree)
  return { get: cached, fx: fxRates(get), avgYield, annualFacts: (cik, cf, sub) => withMissingFiling(cik, cf, sub, cached, /^(20|40)-F$/, true),
    annualRevenueFree: (cik, sub, D) => revenueFree(cik, sub, cached, D, /^(20|40)-F$/) === D };
};
// No quarter from companyfacts for a 20-F / 40-F / 6-K filer: its quarter from the 6-K (XBRL or the exhibits' tables).
// The foreign result replaces the US one only when it has a period; else the US one stays, with the reason in `foreign`.
function orForeign(us, cik, sub, cf, fctx, read = null) {
  if (us.period || !fctx || !foreignFiler(sub)) return us;
  const f = foreignInputs(cik, sub, cf, { ...fctx, read }); // (a hand read settles a failed revenue check: foreign-shariah.js)
  return f.period ? withReads(f, read) : { ...us, foreignError: f.foreignError ?? 'no quarter', ...(f.foreign ? { foreign: f.foreign } : {}) };
}

// Plan N4 (fund history, 2026-12-06): one company's inputs as they stood on a past date, from its companyfacts and
// submissions already fetched: only facts filed by then, a quarter ending within 200 days of it, a withdrawal notice
// (8-K item 4.02) filed by then and after the quarter's report. No foreign 6-K path (the history reads SEC's data only).
// Plan N3 (POST-HOC 2026-12-07): the figures read by hand from filings, by CIK (data/shariah/filing-reads.json)
let READS = null;
export const savedReads = () => (READS ??= existsSync('data/shariah/filing-reads.json') ? JSON.parse(readFileSync('data/shariah/filing-reads.json', 'utf8')).reads : {});

// the reads a newer quarter has left behind (re-read them: progress/SHARIAH-PLAN.md N3); a company no longer loaded is not named
export function staleReads(stocks, reads = savedReads()) {
  const byCik = Object.fromEntries(Object.values(stocks).filter((r) => r?.cik).map((r) => [r.cik, r]));
  return Object.entries(reads).filter(([cik]) => byCik[cik]).filter(([cik, x]) => byCik[cik].period?.end !== x.end)
    .map(([cik, x]) => `${x.t} (read for ${x.end}, now ${byCik[cik].period?.end ?? 'no quarter'})`);
}

export function inputsAt(cik, cf, sub, asOf, avgYield, reads = savedReads()) {
  if (!cf) return { cik, error: 'no XBRL facts', sic: sub?.sic ?? null };
  const past = factsAsOf(cf, asOf), minEnd = new Date(Date.parse(asOf) - 200 * 864e5).toISOString().slice(0, 10);
  // review 2026-12-07 (POST-HOC): a 6-K's revenue read never makes a US-path quarter here either (inputsFor's guard): it
  // gave the history a "6-K" quarter the live path never builds, in the read's own currency
  const read = countZero(reads?.[cik]), revenueRead = read?.revenue?.filed <= asOf && /^10-[QK]/.test(read.revenue.form ?? '10-Q') ? read.revenue : null;
  const probe = secInputs(past, { yieldPct: 0, minEnd, revenueRead });
  const y = probe.period ? avgYield(probe.period.start, probe.period.end) : null;
  const r = withReads(probe.period ? secInputs(past, { yieldPct: y, minEnd, sic: sub?.sic, zeroCoupon: zeroCouponOf(cik), revenueRead }) : probe, read);
  const rec = sub?.filings?.recent ?? {};
  const nonReliance = r.period ? (rec.form ?? []).map((f, i) => ({ f, d: rec.filingDate[i], items: rec.items?.[i] ?? '' }))
    .find((x) => x.f === '8-K' && /(^|,)\s*4\.02\b/.test(x.items) && x.d > r.period.filed && x.d <= asOf)?.d ?? null : null;
  return { cik, sic: sub?.sic ?? null, sicDescription: sub?.sicDescription ?? null, yieldPct: y, ...r, ...(nonReliance ? { nonReliance } : {}) };
}

// Plan N3 (POST-HOC 2026-12-07): the end date of the company's latest 10-Q or 10-K (within the window) when that filing's own
// XBRL shows a net income line and no revenue line in any taxonomy (custom ones too), in any period ending on that date,
// segments included; else null. A pre-revenue company (Lithium Americas, Structure Therapeutics) is then screened on
// revenue 0 (secInputs noRevenue). ponytail: any name with Revenue, Sales or Turnover counts as revenue (only names that
// are plainly costs are not): a broad match can only leave a company unjudged, never fail one wrongly.
// review 2026-12-07 (POST-HOC): `forms` names the report scanned, so the annual path of foreign-shariah.js asks the same of
// a 20-F / 40-F (its own test saw less: no custom tag, no segment); a report under IFRS has its net result in ifrs-full
export function revenueFree(cik, sub, get, minEnd, forms = /^10-[QK]$/) {
  const rec = sub?.filings?.recent ?? {}, i = (rec.form ?? []).findIndex((f) => forms.test(f));
  if (i < 0 || !(rec.reportDate?.[i] >= minEnd) || !rec.accessionNumber?.[i]) return null;
  const end = rec.reportDate[i], dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${rec.accessionNumber[i].replace(/-/g, '')}`;
  const names = get(`${dir}/index.json`)?.directory?.item?.map((x) => x.name) ?? [];
  const inst = names.find((n) => /_htm\.xml$/.test(n)) ?? names.find((n) => /\.xml$/.test(n) && !/(_cal|_def|_lab|_pre|FilingSummary|primary_doc)/i.test(n));
  const x = inst ? get(`${dir}/${inst}`, false) : null;
  if (!x) return null;
  const ctx = {};
  for (const m of x.matchAll(/<(?:xbrli:)?context id="([^"]+)">([\s\S]*?)<\/(?:xbrli:)?context>/g))
    if (/<(?:xbrli:)?startDate>/.test(m[2]) && /<(?:xbrli:)?endDate>([^<]+)/.exec(m[2])?.[1] === end) ctx[m[1]] = /segment>/.test(m[2]) ? 'dim' : 'total';
  let loss = false;
  // a fact is <ns:name ... contextRef="c">value</ns:name>; a self-closed one is nil (no value)
  for (const m of x.matchAll(/<([A-Za-z0-9_-]+):([A-Za-z0-9_]+)\s([^>]*?)(\/>|>([^<]*)<\/\1:\2>)/g)) {
    const [, nsp, name, attrs, end, raw] = m, c = /contextRef="([^"]+)"/.exec(attrs)?.[1];
    if (!ctx[c] || end === '/>') continue;
    const v = /^\s*-?[\d.]+\s*$/.test(raw) ? Number(raw) : NaN;
    if (revenueLike(name) && v !== 0) return null;
    if ((nsp === 'us-gaap' || nsp === 'ifrs-full') && /^(NetIncomeLoss|ProfitLoss)$/.test(name) && ctx[c] === 'total' && Number.isFinite(v)) loss = true;
  }
  return loss ? end : null;
}

// POST-HOC 2026-12-07 (plan N3): SEC's companyfacts can lack a 10-Q or 10-K that was filed (a utility's and a data-centre
// REIT's third-quarter 10-Qs of 2026-10-30 were absent from it on 2026-12-07, while later prospectus fee exhibits were in).
// The latest such filing's own XBRL instance then supplies its facts as companyfacts would carry them: contexts without a
// dimension (a combined filing's subsidiaries are dimensioned), one entry per fact, the unit named as companyfacts names it
// ('USD', 'shares', 'USD/shares', other currency codes). Returns a new object; cf itself is not changed.
// (coverOnly: a filing whose only facts in companyfacts are its cover's (dei) counts as missing: the IFRS annual reports)
export function withMissingFiling(cik, cf, sub, get, forms = /^10-[QK]$/, coverOnly = false) {
  const rec = sub?.filings?.recent ?? {}, i = (rec.form ?? []).findIndex((f) => forms.test(f));
  if (i < 0 || !rec.accessionNumber?.[i]) return cf;
  const accn = rec.accessionNumber[i], form = rec.form[i], filed = rec.filingDate[i];
  const has = Object.entries(cf?.facts ?? {}).some(([n, ns]) => !(coverOnly && n === 'dei') && Object.values(ns).some((t) => Object.values(t.units ?? {}).some((us) => us.some((x) => x.accn === accn))));
  if (has) return cf;
  const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${accn.replace(/-/g, '')}`;
  const names = get(`${dir}/index.json`)?.directory?.item?.map((x) => x.name) ?? [];
  const inst = names.find((n) => /_htm\.xml$/.test(n)) ?? names.find((n) => /\.xml$/.test(n) && !/(_cal|_def|_lab|_pre|FilingSummary|primary_doc)/i.test(n));
  const x = inst ? get(`${dir}/${inst}`, false) : null;
  if (!x) return cf;
  const ctx = {}, units = {};
  for (const m of x.matchAll(/<(?:xbrli:)?context id="([^"]+)">([\s\S]*?)<\/(?:xbrli:)?context>/g)) {
    if (/segment>/.test(m[2])) continue;
    const s = /<(?:xbrli:)?startDate>([^<]+)/.exec(m[2])?.[1], e = /<(?:xbrli:)?(?:endDate|instant)>([^<]+)/.exec(m[2])?.[1];
    if (e) ctx[m[1]] = s ? { start: s.trim(), end: e.trim() } : { end: e.trim() };
  }
  const meas = (t) => [...t.matchAll(/<(?:xbrli:)?measure>([^<]+)</g)].map((m) => m[1].trim().split(':').pop());
  for (const m of x.matchAll(/<(?:xbrli:)?unit id="([^"]+)">([\s\S]*?)<\/(?:xbrli:)?unit>/g)) {
    const num = /unitNumerator>([\s\S]*?)<\/(?:xbrli:)?unitNumerator/.exec(m[2]), den = /unitDenominator>([\s\S]*?)<\/(?:xbrli:)?unitDenominator/.exec(m[2]);
    units[m[1]] = num && den ? `${meas(num[1])[0]}/${meas(den[1])[0]}` : meas(m[2])[0];
  }
  const facts = JSON.parse(JSON.stringify(cf?.facts ?? {})), seen = new Set();
  for (const m of x.matchAll(/<(us-gaap|dei|ifrs-full):([A-Za-z0-9_]+)\s([^>]*?)(?:\/>|>([^<]*)<\/\1:\2>)/g)) {
    const [, ns, name, attrs, raw] = m, c = ctx[/contextRef="([^"]+)"/.exec(attrs)?.[1]], u = units[/unitRef="([^"]+)"/.exec(attrs)?.[1]];
    if (!c || !u || raw == null || !/^\s*-?\d+(\.\d+)?\s*$/.test(raw)) continue;
    const key = `${ns}:${name}|${u}|${c.start ?? ''}|${c.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ((((facts[ns] ??= {})[name] ??= { units: {} }).units[u] ??= [])).push({ ...(c.start ? { start: c.start } : {}), end: c.end, val: Number(raw), accn, form, filed });
  }
  return seen.size ? { ...cf, facts } : cf;
}

// One company's inputs (or {error}). SEC_CACHE: a folder of companyfacts saved earlier the same day (<cik>.json).
// fctx (foreignContext): try the foreign path when companyfacts gives no quarter (2026-12-01).
export function inputsFor(cik, get, avgYield, fctx = null, reads = savedReads()) {
  const cached = process.env.SEC_CACHE && existsSync(`${process.env.SEC_CACHE}/${cik}.json`);
  let cf = cached ? JSON.parse(readFileSync(`${process.env.SEC_CACHE}/${cik}.json`)) : get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
  const sub = get(`https://data.sec.gov/submissions/CIK${cik}.json`);
  if (!cf) return orForeign({ cik, error: 'no XBRL facts', sic: sub?.sic ?? null }, cik, sub, cf, fctx, countZero(reads?.[cik]));
  cf = withMissingFiling(cik, cf, sub, get);
  const minEnd = new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10);
  // (a 6-K's revenue read only settles the foreign reader's check: foreign-shariah.js; never a US-path quarter)
  const read = countZero(reads?.[cik]), revenueRead = read?.revenue && /^10-[QK]/.test(read.revenue.form ?? '10-Q') ? read.revenue : null;
  let probe = secInputs(cf, { yieldPct: 0, minEnd, revenueRead });
  const noRevenue = probe.period ? null : revenueFree(cik, sub, get, minEnd);
  if (noRevenue) probe = secInputs(cf, { yieldPct: 0, minEnd, noRevenue });
  const y = probe.period ? avgYield(probe.period.start, probe.period.end) : null;
  const r = withReads(probe.period ? secInputs(cf, { yieldPct: y, minEnd, sic: sub?.sic, zeroCoupon: zeroCouponOf(cik), noRevenue, revenueRead }) : probe, read);
  // T4 freshness: is there a 10-Q/10-K newer than the period we used?
  const rec = sub?.filings?.recent ?? {};
  const latest = (rec.form ?? []).map((f, i) => ({ f, d: rec.filingDate[i], p: rec.reportDate[i] })).find((x) => /^10-[QK]/.test(x.f));
  // a non-reliance notice (8-K item 4.02) filed after the report in use: its figures are withdrawn until SEC's data carries
  // the quarter refiled or a newer one, which moves period.filed past the notice (final check 2026-11-22: Datavault AI's
  // Q2 2026 10-Q, 8-K of 2026-10-26; a 10-K/A of the withdrawn year leaves the withdrawn quarter in use)
  const filed = (rec.form ?? []).map((f, i) => ({ f, d: rec.filingDate[i], items: rec.items?.[i] ?? '' }));
  const nonReliance = r.period ? filed.find((x) => x.f === '8-K' && /(^|,)\s*4\.02\b/.test(x.items) && x.d > r.period.filed)?.d ?? null : null;
  return orForeign({ cik, sic: sub?.sic ?? null, sicDescription: sub?.sicDescription ?? null, yieldPct: y, ...r, ...(nonReliance ? { nonReliance } : {}),
    // (a stale entry too: NextEra's figures stop at 2026-03-31 while 10-Qs were filed after; final check 2026-11-22. inData:
    // SEC's data has facts from that filing on, so only its revenue is under tags we do not read: APA, TMC)
    newerFiling: latest && (r.period ? latest.p > r.period.end : r.stale && latest.p > r.stale)
      ? (r.period ? latest : { ...latest, inData: factsFiledFrom(cf, latest.d) })
      : null }, cik, sub, cf, fctx, read);
}

// The weekly loader's tickers: the US files of data/fq (public; 519 on 2026-11-30)
export const fqTickers = () => readdirSync('data/fq').map((f) => f.replace('.json', '')).filter((s) => !s.startsWith('TADAWUL_')).map((s) => s.split('_').slice(1).join('_'));

// SEC inputs for each ticker, {error: 'no CIK'} when SEC lists no company under it
export function loadTickers(tickers, get, reads = savedReads()) {
  const cikOf = Object.fromEntries(companies(get).map((c) => [c.ticker, c.cik]));
  const avgYield = yieldAverager(get), stocks = {}, fctx = foreignContext(get, avgYield);
  for (const t of tickers) {
    const cik = cikOf[t] ?? cikOf[t.replace('.', '-')];
    stocks[t] = cik ? inputsFor(cik, get, avgYield, fctx, reads) : { error: 'no CIK' };
    process.stderr.write('.');
  }
  return stocks;
}

// What the stocks page carries per stock: only the fields it reads (fix review 2026-11-22: dropping debtHigh or
// illicitHigh changed verdicts unnoticed), and each stock's quarter-average close from the daily bars saved in the repo
// (TradingView 1D, split-adjusted as of their last bar), so the verdict shows without a live price (2026-11-23). Not
// where a split may fall after the last bar: the share count would be on another basis. The same for the inputs built
// into the page (build-stocks-page.js) and for those kept in its database (sec-extra.js).
// (fx: a foreign filer's currency and the rates its figures were converted at, which the page names)
export const KEEP = ['cik', 'sic', 'sicDescription', 'revenueTag', 'period', 'revenue', 'illicit', 'illicitHigh', 'illicitOpen', 'illicitPublished', 'illicitTag', 'illicitEstimated', 'estimate', 'illicitFloor', 'illicitFloorTag', 'illicitFloorRead', 'illicitFloorCash', 'illicitRead', 'debtRead', 'revenueRead', 'revenueReversal', 'debt', 'debtHigh', 'debtPartial', 'debtParts', 'debtUpperBound', 'debtUpperBoundRead', 'bookEquity', 'bookEquityRead', 'illicitCeil', 'illicitPositive', 'shares', 'sharesMV', 'sharesRead', 'yieldPct', 'newerFiling', 'nonReliance', 'error', 'stale', 'fx', 'foreignError'];
const savedQuarterPrices = () => (existsSync('data/shariah/quarter-prices.json') ? JSON.parse(readFileSync('data/shariah/quarter-prices.json', 'utf8')).prices : {});
export function pageInputs(all, qp = savedQuarterPrices()) {
  const stocks = Object.fromEntries(Object.entries(all).map(([t, r]) => [t, Object.fromEntries(KEEP.filter((k) => r[k] != null).map((k) => [k, r[k]]))]));
  const files = new Map();
  for (const dir of ['data/us/bars', 'data/study11/bars']) if (existsSync(dir)) for (const f of readdirSync(dir)) files.set(f.replace(/\.json\.gz$/, '').replace(/^[A-Z]+_/, '').replace(/\./g, '-'), `${dir}/${f}`);
  const avg = {};
  for (const [t, r] of Object.entries(all)) {
    if (!r.period || !files.has(t)) continue;
    const b = JSON.parse(gunzipSync(readFileSync(files.get(t)))), q = barsQuarterAvg(b, r.period.start, r.period.end);
    if (q && !(r.splitRatio && r.splitWindow?.[1] > q.last)) avg[t] = { a: +q.a.toFixed(4), n: q.n, s: r.period.start, e: r.period.end };
  }
  // plan N3 (POST-HOC 2026-12-07): else the average kept in quarter-prices.json (TradingView's bars, fetched for the funds'
  // holdings and the site's stocks), for the same quarter, put on the share basis after a split (fund-load's quarterOn);
  // none when the bars' side of a split is unknown or the average has too few days to be the quarter's
  for (const [t, r] of Object.entries(all)) {
    const k = qp?.[t];
    if (avg[t] || !r.period || !k || k.start !== r.period.start || k.end !== r.period.end || !(k.n >= 40)) continue;
    const q = quarterOn(k, r);
    if (q.alt == null && q.avg > 0) avg[t] = { a: +q.avg.toFixed(4), n: q.n, s: r.period.start, e: r.period.end };
  }
  return { stocks, avg };
}

// ---- The US stocks of the owner's list that data/fq does not hold (2026-11-30, «ويكون مواكب اي شي نضيفه»). His list is
// private and this repository public, so their inputs are kept in the stocks page's database (documents secx/b0 …),
// never in data/shariah or the built page (sec-extra.js).
const docOf = (file) => { const d = JSON.parse(readFileSync(file, 'utf8')); return d.data ?? d; };
// tickers as the page keys them (the part after "EXCHANGE:"), from an export of the database (<dir>/lists/<id>.json)
export function extraTickers(dir, have = fqTickers()) {
  const own = new Set(have), all = new Set(), out = new Set();
  for (const f of readdirSync(`${dir}/lists`).filter((x) => x.endsWith('.json'))) for (const s of docOf(`${dir}/lists/${f}`).symbols ?? []) {
    if (s.startsWith('TADAWUL:') || !s.includes(':')) continue;
    const t = s.split(':')[1];
    all.add(t);
    if (!own.has(t)) out.add(t);
  }
  // (an export that lost the lists would empty the collection)
  if (!all.size) throw new Error(`no stock in the lists of ${dir}: export the collection lists first`);
  return [...out].sort();
}
// ponytail: fixed buckets, about 0.5 KB a stock; 8 documents hold some 16,000 stocks under 1 MB each
export const SECX_DOCS = 8;
const bucket = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % SECX_DOCS;
// a key without dots, as the page keys its saved quotes (qsnap); the ticker itself is in t
export function secxDocs(stocks, avg, at) {
  const docs = Array.from({ length: SECX_DOCS }, () => ({ at, rows: {} }));
  for (const [t, r] of Object.entries(stocks)) docs[bucket(t)].rows[t.replace(/[^A-Za-z0-9_-]/g, '_')] = { t, in: r, ...(avg[t] ? { avg: avg[t] } : {}) };
  return docs;
}
// plan N3 (POST-HOC 2026-12-07): the hand reads of companies only on the private list are kept in the database document
// secx/rules ({companies, reads}, written by hand like secx/bN, never in a file of this repository); a public read wins
export function secxReads(dir, pub = savedReads()) {
  const f = `${dir}/secx/rules.json`;
  return { ...(existsSync(f) ? docOf(f).reads ?? {} : {}), ...pub };
}
// review 2026-12-07 (POST-HOC): the quarter averages of stocks only on the private list are kept the same way, in the
// document secx/qp ({prices}, the shape of quarter-prices.json; merge-quarter-prices.js writes it when QP_FILE names
// it), never in data/shariah: 52 of them had been merged into the public file. A public average wins.
export function secxQp(dir, pub = savedQuarterPrices()) {
  const f = `${dir}/secx/qp.json`;
  return { ...(existsSync(f) ? docOf(f).prices ?? {} : {}), ...pub };
}
// last week's inputs from the export (<dir>/secx/*.json), for the stop on stocks newly without SEC numbers
export function prevSecx(dir) {
  if (!existsSync(`${dir}/secx`)) return {};
  return Object.fromEntries(readdirSync(`${dir}/secx`).filter((x) => x.endsWith('.json')).flatMap((f) => Object.values(docOf(`${dir}/secx/${f}`).rows ?? {}).map((x) => [x.t, x.in])));
}
