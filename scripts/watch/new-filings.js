// Earnings watcher, part 1: which watched companies made a new results filing since the last check (2026-12-01, the
// owner: «اي شركه تعلن كل ربع تسويها اول مايعلنون … تبحث كل ٦ ساعات لين تنزل»). Run book: progress/EARNINGS-WATCH.md.
//
//   node scripts/watch/new-filings.js scan <state.json> <export dir> <out.json> [--since YYYY-MM-DD]
//   node scripts/watch/new-filings.js settle <state.json> [<refresh.json>]
//
// Rules (fixed before the first run):
// - Sources, both SEC's own: the daily form index (https://www.sec.gov/Archives/edgar/daily-index/<y>/QTR<n>/form.<yyyymmdd>.idx,
//   one request a day, found through the quarter folder's index.json). SEC's "Accessing EDGAR data" page: the indexes of a
//   business day are built that night from about 10 p.m. ET, and a filing submitted after 5:30 p.m. ET is in the next
//   business day's. So the day's filings come from the "Latest Filings" feed (browse-edgar?action=getcurrent, Atom, one
//   form type a request, 100 entries a page), which carries the acceptance time and an 8-K's items; it is paged back to
//   the newest indexed day (10 pages a form at most). The index catches whatever the feed did not show.
// - Watched: (a) the dashboard's US stocks (data/shariah/sec-inputs.json, their CIKs), (b) the US stocks of the owner's
//   lists outside data/fq (the export's lists, CIK from SEC's company_tickers.json), (c) the funds' held companies
//   (data/shariah/fund-companies.json). (b) is private: the state and the output name his stocks, so both stay in the
//   scratchpad, never in this repository.
// - A results filing: 10-Q, 10-K (and their transition forms), 20-F, 40-F, 6-K, each with its amendment, and an 8-K or
//   8-K/A with item 2.02 (Results of Operations). An 8-K seen only in the index gets its items from the company's
//   submissions JSON (one request a company). Half-year reporters file 6-Ks twice a year: nothing special.
// - State: `seen` (accessions settled, kept 40 days), `pending` (found, not settled yet), `last` (each company's newest
//   results filing known), `next` (its next results date), `lastIndexDay`. `scan` writes <state>.next and the run book's
//   `settle` makes it the state only after the refresh passed, so a failed run finds the same filings again. A 10-Q or
//   10-K whose numbers SEC's company facts do not carry yet stays pending and is retried each run, given up after
//   MAX_TRIES runs (two days at one run every 6 hours) and reported.
// - Next results date: the saved quote's earnings_release_next_date (the export's qsnap rows and azq documents, the
//   newest quote of a symbol wins). "Due": from 1 day before that date to DUE_LATE_DAYS after it with no results filing
//   from the day before it on. "Overdue": later than that, up to 60 days (an older date is a stale quote). An overdue
//   company's submissions are read (OVERDUE_CHECKS a run at most) before it is flagged: a filing found there is added
//   as pending, so it is refreshed too.
// - The site (POST-HOC 2026-12-02, Job A: the site rebuild ran only when the Shariah inputs changed, so 10-Qs of 30 Nov and
//   1 Dec that left them unchanged never reached the site's statements): a results filing (not an 8-K) of a stock on the
//   site (a US symbol of the owner's lists) is also kept in `site` until the site's statements hold it (`site` command:
//   the loaders' `src.filings` in <statements dir> list it, and for a 10-Q, 10-K, 20-F or 40-F with XBRL, company facts
//   hold it), and is given up after SITE_DAYS days (reported). The run book rebuilds the site while `site` is not empty.
//   `site` lives outside the scan/settle cycle of `pending`: a filing settled for the Shariah inputs can still wait here.
// - SEC: the contact header read here from SEC_USER_AGENT and handed to curl on stdin (sec-lib.js getter), sec.gov only,
//   one request every 500 ms at most (2 a second).
import { existsSync, readFileSync, writeFileSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getter, companies, extraTickers } from '../shariah/sec-lib.js';

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const SITE_DAYS = 10, MIN_GAP_MS = 500, MAX_TRIES = 8, DUE_LATE_DAYS = 2, OVERDUE_CHECKS = 40, SEEN_DAYS = 40, FEED_PAGES = 10;
export const FEED_FORMS = ['10-Q', '10-K', '20-F', '40-F', '6-K', '8-K'];
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d, n) => day(Date.parse(d) + n * 864e5);

/** sec-lib's getter (waits SEC's refusals out, then throws), at most one request every `gap` ms. */
export function pacedGetter(get = getter(), gap = MIN_GAP_MS) {
  let last = 0;
  return (url, json = true) => { const w = gap - (Date.now() - last); if (w > 0) sleep(w); last = Date.now(); return get(url, json); };
}

// 8-K items: '2.02,9.01' in the submissions JSON, 'Item 2.02: …' in the feed
export const itemsOf = (s) => String(s ?? '').split(/,\s*/).map((x) => x.trim()).filter(Boolean);
export const RESULTS_FORM = /^(10-QT?|10-KT?|20-F|40-F|6-K)(\/A)?$/;
export const isResults = (form, items = []) => RESULTS_FORM.test(form) || (/^8-K(\/A)?$/.test(form) && items.includes('2.02'));

/** form.<yyyymmdd>.idx -> [{form, name, cik, date, acc}]: fixed-width columns, read from the right (the form type
 *  and the company name hold single spaces; the CIK, the date filed and the file name do not). */
export function parseFormIndex(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^(\S.*?)\s{2,}(.*?)\s+(\d{1,10})\s+(\d{8})\s+(edgar\/data\/\S+)\s*$/);
    if (!m) continue;
    const [, form, name, cik, d, file] = m;
    out.push({ form: form.trim(), name: name.trim(), cik: cik.padStart(10, '0'), date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, acc: file.split('/').pop().replace(/\.txt$/, ''), src: 'index' });
  }
  return out;
}

const unxml = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** The Latest Filings Atom feed -> [{form, name, cik, acc, date, time, items}] */
export function parseCurrentFeed(xml) {
  return [...String(xml).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const t = unxml(e.match(/<title>([\s\S]*?)<\/title>/)?.[1]).match(/^(.*?) - (.*) \((\d{10})\) \(([^)]*)\)\s*$/);
    const s = unxml(e.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1]);
    return { form: e.match(/label="form type" term="([^"]+)"/)?.[1] ?? t?.[1], name: t?.[2] ?? null, cik: t?.[3], acc: e.match(/accession-number=([\d-]+)/)?.[1],
      date: s.match(/Filed:<\/b>\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? null, time: e.match(/<updated>(.*?)<\/updated>/)?.[1] ?? null,
      items: [...s.matchAll(/Item\s+(\d+\.\d{2})/g)].map((m) => m[1]), src: 'feed' };
  }).filter((x) => x.cik && x.acc && x.form);
}

/** cik -> {cik, dash: [tickers], own: [tickers], fund} for the three watched groups */
export function watchSet({ dash = {}, fundCos = {}, own = [], cikOf = {} }) {
  const w = new Map();
  const at = (cik) => { if (!w.has(cik)) w.set(cik, { cik, dash: [], own: [], fund: false }); return w.get(cik); };
  for (const [t, r] of Object.entries(dash)) if (r?.cik) at(r.cik).dash.push(t);
  for (const t of own) { const cik = cikOf[t] ?? cikOf[t.replace(/\./g, '-')]; if (cik) at(cik).own.push(t); }
  for (const cik of Object.keys(fundCos)) at(cik).fund = true;
  return w;
}

/** One entry per accession and company, the feed's (time, items) over the index's; only watched companies, only
 *  accessions not seen or pending; RESULTS forms and every 8-K (an index 8-K's items are read afterwards). */
export function candidates(entries, watch, state) {
  const by = new Map();
  for (const e of entries) {
    if (!watch.has(e.cik) || state.seen[e.acc] || state.pending[e.acc]) continue;
    if (!RESULTS_FORM.test(e.form) && !/^8-K(\/A)?$/.test(e.form)) continue;
    const k = `${e.acc}|${e.cik}`, o = by.get(k);
    by.set(k, o ? (e.src === 'feed' ? { ...o, ...e } : { ...e, ...o }) : e);
  }
  return [...by.values()];
}

/** A filing's items and acceptance time from the company's submissions JSON */
export function fromSubmissions(sub, acc) {
  const r = sub?.filings?.recent ?? {}, i = (r.accessionNumber ?? []).indexOf(acc);
  return i < 0 ? null : { items: itemsOf(r.items?.[i]), time: r.acceptanceDateTime?.[i] ?? null, date: r.filingDate?.[i] ?? null, form: r.form?.[i] };
}
/** The newest results filing in a submissions JSON filed on or after a date */
export function resultsSince(sub, from) {
  const r = sub?.filings?.recent ?? {};
  for (let i = 0; i < (r.form ?? []).length; i++) if (r.filingDate[i] >= from && isResults(r.form[i], itemsOf(r.items?.[i])))
    return { form: r.form[i], acc: r.accessionNumber[i], date: r.filingDate[i], time: r.acceptanceDateTime?.[i] ?? null, items: itemsOf(r.items?.[i]), src: 'submissions' };
  return null;
}

export function loadState(file, today, since = null) {
  const s = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  // without a state (the first run, or a cleared scratchpad): the last 3 days, the weekly refresh covers what is older
  return { lastIndexDay: since ? addDays(since, -1) : s.lastIndexDay ?? addDays(today, -4), seen: s.seen ?? {}, pending: s.pending ?? {}, last: s.last ?? {}, next: s.next ?? {}, site: s.site ?? {}, siteDone: s.siteDone ?? {} };
}
export function prune(state, today) {
  const from = addDays(today, -SEEN_DAYS);
  for (const [a, x] of Object.entries(state.seen)) if ((x.date ?? x) < from) delete state.seen[a];
  for (const [a, d] of Object.entries(state.siteDone ?? {})) if (d < from) delete state.siteDone[a];
  return state;
}
const newer = (a, b) => (!a || (b.date ?? '') >= (a.date ?? '') ? b : a);
export function addPending(state, f) {
  state.pending[f.acc] = { cik: f.cik, form: f.form, date: f.date, time: f.time ?? null, items: f.items ?? [], src: f.src, tries: 0 };
  state.last[f.cik] = newer(state.last[f.cik], { form: f.form, acc: f.acc, date: f.date });
}

/** After the refresh: settled accessions go to `seen`; retried ones count a try, given up at MAX_TRIES (returned). */
export function settle(state, { settled = [], retry = [] } = {}) {
  const gaveUp = [];
  for (const a of settled) { const p = state.pending[a]; if (p) { state.seen[a] = { date: p.date, cik: p.cik }; delete state.pending[a]; } }
  for (const a of retry) {
    const p = state.pending[a];
    if (!p) continue;
    if (++p.tries >= MAX_TRIES) { state.seen[a] = { date: p.date, cik: p.cik, gaveUp: true }; delete state.pending[a]; gaveUp.push({ acc: a, ...p }); }
  }
  return gaveUp;
}

/** The site's US symbols (the export's lists, as load-statements.js reads them) by CIK */
export function siteSymbols(dir, cikOf) {
  const by = {};
  for (const f of existsSync(`${dir}/lists`) ? readdirSync(`${dir}/lists`).filter((x) => x.endsWith('.json')) : []) {
    const d = JSON.parse(readFileSync(`${dir}/lists/${f}`, 'utf8'));
    for (const sym of (d.data ?? d).symbols ?? []) {
      if (!sym.includes(':') || sym.startsWith('TADAWUL:')) continue;
      const t = sym.split(':')[1], cik = cikOf[t] ?? cikOf[t.replace(/\./g, '-')] ?? cikOf[t.replace('/', '-')];
      if (cik && !(by[cik] ??= []).includes(sym)) by[cik].push(sym);
    }
  }
  return by;
}
/** pending results filings (not 8-Ks) of site stocks go into state.site, once: one the site already held or gave up on
 *  (state.siteDone, set by siteCheck) is not added again while it waits in pending (fixed 2026-12-06) */
export function siteAdd(state, pending, symsByCik) {
  for (const [acc, p] of Object.entries(pending)) if (RESULTS_FORM.test(p.form) && symsByCik[p.cik]?.length && !state.site[acc] && !state.siteDone?.[acc])
    state.site[acc] = { cik: p.cik, form: p.form, date: p.date, syms: symsByCik[p.cik] };
}
/** whether the statements folder holds a site filing for every symbol of it (see the header) */
export function siteHeld(dir, f, acc) {
  const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'));
  return f.syms.every((sym) => {
    if (!['domestic', 'foreign'].includes(index[sym]?.type)) return true;   // not read from the SEC (no CIK, no XBRL facts …)
    const file = sym.replace(/[^A-Za-z0-9._-]/g, '_') + '.json', p = [`${dir}/foreign/${file}`, `${dir}/stocks/${file}`].find(existsSync);
    const x = p ? JSON.parse(readFileSync(p, 'utf8')).src?.filings?.find((g) => g.accn === acc) : null;
    return !!x && x.facts !== false;
  });
}
/** drops the held filings and those older than SITE_DAYS from state.site: { held, gaveUp, waiting } (accessions) */
export function siteCheck(state, dir, today) {
  const out = { held: [], gaveUp: [], waiting: [] };
  for (const [acc, f] of Object.entries(state.site)) {
    const k = siteHeld(dir, f, acc) ? 'held' : f.date < addDays(today, -SITE_DAYS) ? 'gaveUp' : 'waiting';
    out[k].push(acc);
    if (k !== 'waiting') { delete state.site[acc]; (state.siteDone ??= {})[acc] = f.date; }
  }
  return out;
}

/** symbol -> {d: next results date (unix seconds), at} from an export's qsnap rows and azq documents, newest quote first */
export function nextDates(dir) {
  const best = {};
  const see = (sym, at, row) => { if (sym && Number.isFinite(row?.earnings_release_next_date) && !(best[sym]?.at >= at)) best[sym] = { d: row.earnings_release_next_date, at }; };
  const docs = (sub) => (existsSync(`${dir}/${sub}`) ? readdirSync(`${dir}/${sub}`).filter((f) => f.endsWith('.json')).map((f) => { const d = JSON.parse(readFileSync(`${dir}/${sub}/${f}`, 'utf8')); return d.data ?? d; }) : []);
  for (const d of docs('qsnap')) for (const v of Object.values(d.rows ?? {})) see(v?.sym, v?.at ?? 0, v?.row);
  for (const d of docs('azq')) for (const [sym, row] of Object.entries(d.rows ?? {})) see(sym, d.at ?? 0, row);
  return best;
}

/** due and overdue companies: next = {cik: {t, d}} (d in unix seconds), last = {cik: {date}} */
export function dueReport(next, last, nowMs) {
  const today = day(nowMs), due = [], overdue = [];
  for (const [cik, n] of Object.entries(next)) {
    const d = day(n.d * 1000);
    if (last[cik]?.date >= addDays(d, -1)) continue;                     // reported for that date
    if (today >= addDays(d, -1) && today <= addDays(d, DUE_LATE_DAYS)) due.push({ cik, t: n.t, date: d });
    else if (today > addDays(d, DUE_LATE_DAYS) && today <= addDays(d, 60)) overdue.push({ cik, t: n.t, date: d, daysLate: Math.round((Date.parse(today) - Date.parse(d)) / 864e5) });
  }
  return { due: due.sort((a, b) => (a.date < b.date ? -1 : 1)), overdue: overdue.sort((a, b) => b.daysLate - a.daysLate) };
}

// quarters (y, n) from the day after `from` to `to`
function quarters(from, to) {
  const out = [];
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) { const q = `${d.slice(0, 4)}/QTR${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}`; if (!out.includes(q)) out.push(q); }
  return out;
}

function scan([stateFile, dir, outFile, ...rest]) {
  if (!stateFile || !dir || !outFile) throw new Error('usage: new-filings.js scan <state.json> <export dir> <out.json> [--since YYYY-MM-DD]');
  const now = Date.now(), today = day(now), si = rest.indexOf('--since');
  const state = prune(loadState(stateFile, today, si >= 0 ? rest[si + 1] : null), today);
  const get = pacedGetter();
  let requests = 0;
  const g = (url, json) => { requests++; return get(url, json); };
  const cos = companies(g), cikOf = {}, tickerOf = {};
  for (const c of cos) { cikOf[c.ticker] ??= c.cik; tickerOf[c.cik] ??= c.ticker; }
  const watch = watchSet({ dash: JSON.parse(readFileSync('data/shariah/sec-inputs.json', 'utf8')).stocks,
    fundCos: JSON.parse(readFileSync('data/shariah/fund-companies.json', 'utf8')).companies, own: extraTickers(dir), cikOf });

  // the daily indexes not read yet
  const entries = [], indexDays = [];
  for (const q of quarters(state.lastIndexDay, today)) {
    const files = (g(`https://www.sec.gov/Archives/edgar/daily-index/${q}/index.json`)?.directory?.item ?? []).map((x) => x.name)
      .filter((n) => /^form\.\d{8}\.idx$/.test(n)).map((n) => [`${n.slice(5, 9)}-${n.slice(9, 11)}-${n.slice(11, 13)}`, n])
      .filter(([d]) => d > state.lastIndexDay && d <= today).sort();
    for (const [d, n] of files) {
      const text = g(`https://www.sec.gov/Archives/edgar/daily-index/${q}/${n}`, false);
      if (text == null) throw new Error(`daily index ${n} listed but not served: stopped`);
      entries.push(...parseFormIndex(text));
      indexDays.push(d);
    }
  }
  if (indexDays.length) state.lastIndexDay = indexDays.at(-1);
  // the feed, back to the newest indexed day
  let feedPages = 0;
  for (const form of FEED_FORMS) for (let p = 0; p < FEED_PAGES; p++) {
    const xml = g(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=${encodeURIComponent(form)}&company=&dateb=&owner=include&start=${p * 100}&count=100&output=atom`, false);
    if (xml == null || !/<feed/.test(xml)) throw new Error(`Latest Filings feed did not answer for ${form}: stopped`);
    const page = parseCurrentFeed(xml);
    feedPages++;
    entries.push(...page);
    if (page.length < 100 || page.some((e) => e.date && e.date <= state.lastIndexDay)) break;
  }

  const subs = new Map();
  const subOf = (cik) => { if (!subs.has(cik)) subs.set(cik, g(`https://data.sec.gov/submissions/CIK${cik}.json`)); return subs.get(cik); };
  for (let c of candidates(entries, watch, state)) {
    if (/^8-K/.test(c.form) && c.src === 'index') c = { ...c, ...(fromSubmissions(subOf(c.cik), c.acc) ?? {}), src: 'index' };
    if (isResults(c.form, c.items)) addPending(state, c);
  }

  // next results dates of the watched companies, then the due and the overdue
  state.next = {};
  for (const [sym, v] of Object.entries(nextDates(dir))) {
    if (sym.startsWith('TADAWUL:') || !sym.includes(':')) continue;
    const t = sym.split(':')[1], cik = cikOf[t] ?? cikOf[t.replace(/\./g, '-')];
    if (cik && watch.has(cik)) state.next[cik] = { t, d: v.d };
  }
  let { due, overdue } = dueReport(state.next, state.last, now);
  const checked = new Set(overdue.slice(0, OVERDUE_CHECKS).map((o) => o.cik));   // the latest first; the rest next run
  for (const o of overdue.slice(0, OVERDUE_CHECKS)) {
    const f = resultsSince(subOf(o.cik), addDays(o.date, -1));
    if (f && !state.seen[f.acc] && !state.pending[f.acc]) addPending(state, { ...f, cik: o.cik });
    else if (f) state.last[o.cik] = newer(state.last[o.cik], f);
  }
  ({ due, overdue } = dueReport(state.next, state.last, now));
  overdue = overdue.map((o) => ({ ...o, checked: checked.has(o.cik) }));   // checked: SEC's own list of its filings has none since

  siteAdd(state, state.pending, siteSymbols(dir, cikOf));
  const name = (cik) => entries.find((e) => e.cik === cik)?.name ?? null;
  const byCik = new Map();
  for (const [acc, p] of Object.entries(state.pending)) {
    const w = watch.get(p.cik) ?? { dash: [], own: [], fund: false };
    if (!byCik.has(p.cik)) byCik.set(p.cik, { cik: p.cik, ticker: w.dash[0] ?? w.own[0] ?? tickerOf[p.cik] ?? null, name: name(p.cik), dash: w.dash, own: w.own, fund: w.fund, filings: [] });
    byCik.get(p.cik).filings.push({ form: p.form, acc, date: p.date, time: p.time, items: p.items, tries: p.tries });
  }
  const label = (x) => ({ ...x, ticker: watch.get(x.cik)?.dash[0] ?? x.t ?? tickerOf[x.cik] });
  const out = { checkedAt: new Date(now).toISOString(), lastIndexDay: state.lastIndexDay, indexDays, feedPages, requests, watched: watch.size,
    companies: [...byCik.values()], due: due.map(label), overdue: overdue.map(label), overdueUnchecked: overdue.filter((o) => !o.checked).length,
    site: Object.entries(state.site).map(([acc, f]) => ({ acc, ...f })) };
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  writeFileSync(`${stateFile}.next`, JSON.stringify(state));
  console.log(`watched ${watch.size} companies; indexes ${indexDays.join(' ') || 'none new'}; feed pages ${feedPages}; ${requests} requests`);
  console.log(`new results filings: ${out.companies.length} companies (${Object.keys(state.pending).length} filings); due ${due.length}; overdue ${overdue.length} (${out.overdueUnchecked} not checked yet)`);
  console.log(`waiting for the site: ${out.site.length} filings${out.site.length ? ` (${out.site.map((f) => `${f.syms.join('/')} ${f.form} ${f.date}`).join(', ')})` : ''}`);
}

/** After the site's statements were rebuilt: `site <state.json> <statements dir>` (the run's <state>.next when a scan left one) */
function siteCmd([stateFile, dir]) {
  if (!stateFile || !dir) throw new Error('usage: new-filings.js site <state.json> <statements dir>');
  const file = existsSync(`${stateFile}.next`) ? `${stateFile}.next` : stateFile, state = loadState(file, day(Date.now())), before = { ...state.site };
  const r = siteCheck(state, dir, day(Date.now()));
  writeFileSync(`${file}.tmp`, JSON.stringify(state));
  renameSync(`${file}.tmp`, file);
  const show = (accs, from) => accs.map((a) => { const f = from[a]; return f ? `${f.syms.join('/')} ${f.form} ${a} filed ${f.date}` : a; });
  console.log(`site: held ${r.held.length}, still waiting ${r.waiting.length}, gave up ${r.gaveUp.length}`);
  for (const x of show(r.waiting, before)) console.log(`WAITING FOR THE SITE: ${x}`);
  for (const x of show(r.gaveUp, before)) console.log(`SITE GAVE UP after ${SITE_DAYS} days: ${x}`);
}

function settleCmd([stateFile, refreshFile]) {
  if (!stateFile || !existsSync(`${stateFile}.next`)) throw new Error('usage: new-filings.js settle <state.json> [<refresh.json>] (after a scan)');
  const state = JSON.parse(readFileSync(`${stateFile}.next`, 'utf8'));
  // (without a refresh: nothing settles, only the indexes read and the dates are kept)
  const r = refreshFile ? JSON.parse(readFileSync(refreshFile, 'utf8')) : {};
  const gaveUp = settle(state, r);
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state));
  renameSync(`${stateFile}.tmp`, stateFile);
  unlinkSync(`${stateFile}.next`);
  console.log(`settled ${r.settled?.length ?? 0}, retried ${r.retry?.length ?? 0}, still pending ${Object.keys(state.pending).length}`);
  for (const x of gaveUp) console.log(`GAVE UP: ${x.cik} ${x.form} ${x.acc} filed ${x.date}: SEC's company facts still lack it after ${MAX_TRIES} runs`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'scan') scan(args);
  else if (cmd === 'settle') settleCmd(args);
  else if (cmd === 'site') siteCmd(args);
  else { console.error('usage: new-filings.js scan|settle|site …'); process.exit(1); }
}
