// Load the SEC statements (scripts/sec/statements.js) of every US stock of the owner's lists.
//   node scripts/sec/load-statements.js <export dir> <out dir> [cache dir] [hand list.json]
// <export dir>: an export of the stocks page's database (lists/<id>.json hold the symbols). Writes, in <out dir>:
//   stocks/<EXCHANGE>_<TICKER>.json  one company's { fq, fin, meta, splits, ... } (buildStatements)
//   golden/<TICKER>.json             the same for the companies of test/fixtures/sec-golden.json
//   index.json                       per symbol: domestic | foreign | none | no CIK | no XBRL facts, with its CIK
//   foreign.txt                      the 20-F / 40-F / 6-K filers (another loader's job)
// The output names the owner's stocks: it goes to the scratchpad only, never into the repository.
// SEC is read through scripts/sec/fetch.js (cache, 3 requests a second at most, the contact header from the environment).
// For the Q4 EPS (statements.js POST-HOC), the earnings releases of the last RELEASE_YEARS (default 4) fiscal years are read
// too: the 8-K item 2.02 filing index and its exhibit 99.1.
// POST-HOC (2026-12-01, after the comparison of Aziz Value on SEC statements): where company facts leave a line empty in
// the site's window (the last 16 quarters and 10 fiscal years: revenue, capex, EPS, and borrowings in a quarter of a
// company whose latest 10-K tags them), the filings that report those periods are read in their own XBRL (instance,
// calculation and label linkbases from the filing index; scripts/sec/xbrl.js maps the company's own elements and the
// listed share class), newest filing first, a filing's comparative columns counting for the periods they cover. Their
// values are added under the standard tag for those periods only, each with its element and accession, and the
// statements are built again. The instances are not cached (megabytes each); their extract is, as
// xbrlx_<cik>_<accession>.json in the cache. What stays empty is counted per line in the stock's `ext.remaining`.
// POST-HOC (2026-12-01, second round; statements.js header, decisions 2 and 4): the latest 10-K's own XBRL is read for
// every 10-K filer (latestTenK, filingCandidates): where its gains on disposals sit in its income statement (xbrl.js
// gainPlacement, for EBITDA), and the purchase-of-PP&E lines of its investing section (capexLines). When those lines add
// up, for the 10-K's year, to more than 1% away from the loader's PP&E capex (capexAllLines), the filings covering the
// site's window are read too and their lines' sums go in as loader:CapexAllLines (s.capexLines says what was read).
// Banks, brokers and insurers are not read for capex (no free cash flow for them). The revenue tag its income statement
// uses goes first in the revenue chain (statements.js `revenueTag`).
// POST-HOC (2026-12-01, third round; xbrl.js header): [hand list.json] is the per-company hand list of the company's own
// elements that ARE capex (the private stocks database, collection azsec, document hand: it names the owner's stocks, so
// it is never a file of this repository). Shape: { companies: { "<CIK, 10 digits>": { elements: [{ element: "<local
// name, no prefix>", quote, source }] } } }. Only the elements and their CIK are read here; the quote and source are the
// evidence, for the reader. A listed element counts in that company's capex lines (capexLines), nowhere else.
// POST-HOC (2026-12-01, third round, after the final run): a window year whose filings link their cash-flow statement in
// no calculation role gets its capex lines from company facts (olderYears).
// POST-HOC (2026-12-01, fifth round, after the SEC accuracy study; statements.js header): the latest 10-K's balance-sheet
// borrowing lines (xbrl.js debtFace) go to the statements as `face` (scripts/site/debt.js balanceAt), and its borrowing
// lines filed per segment only are added up and put in for their dates (xbrl.js candidates, format 4; holdsFor).
// POST-HOC (2026-12-02, Job A, after a fresh cache showed 10-Qs of 30 Nov and 1 Dec missing from the site): each company's
// submissions record is read again when the cached one is older than SUB_MAX_AGE_MS (SEC_SUBMISSIONS_MAX_AGE_H, default 3
// hours), and its company facts when they lack a results filing with XBRL of the last SRC_DAYS days (factsFor). Before,
// fetch.js kept both for ever and the loader rebuilt every company from its first run's records. Each statements file
// carries `src.filings`: the results filings of its submissions in that window, and for the XBRL originals whether company
// facts hold them (`facts`), which the earnings watcher reads to know the site holds a filing (scripts/watch/new-filings.js).
// POST-HOC (2026-12-02, after Job B; test/sec-loader-1202b.test.js): a 10-Q or 10-K with XBRL of the window (WINDOW quarters
// back) of which company facts hold no fact at all (filingsNotInFacts) is read whole: every us-gaap line the loader reads,
// from the filing's extract, for the periods company facts lack. A utility's 10-Qs of July and October 2026 were missing from
// its company facts read on 2 December: their EPS came in through the gaps' reading, their net income ("NET INCOME
// ATTRIBUTABLE TO NEE | 4,775") stayed empty. `ext.notInFacts` lists such filings.
// POST-HOC (2026-12-06, after the site build of 6 December; test/sec-posthoc-1206.test.js):
//   splits      the item 5.03 8-Ks filed after the latest 10-Q / 10-K are read (splitEightKs): one that effects a stock split
//               dates it for the statements (statements.js header, "split ledger", POST-HOC 2026-12-06). A flash-memory
//               maker's 8-for-1 split of 19 November 2026 was in no filing's share counts yet.
//   TRA         a company whose latest 10-K names a Tax Receivable Agreement (an Up-C) has each of its us-gaap notes- and
//               loans-payable facts of the last YEARS years checked against the label its own filing gives the element
//               (traFacts): one labelled as a Tax Receivable Agreement payable is not borrowing and is left out of the
//               company facts (dropFacts), and not put back from a filing's extract. An oilfield-power company's 10-Qs of
//               2023-2024 tag "Current portion of payables related to Tax Receivable Agreement | 2,684" as
//               NotesPayableCurrent and "Payables related to Tax Receivable Agreement" as LongTermNotesPayable.
//   shares      a filing read whole (filingsNotInFacts) is read in format 6, which keeps its weighted share counts
//               (xbrl.js header): the utility's June and September 2026 quarters had no diluted share count.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { secGet } from './fetch.js';
import { join } from 'node:path';
import { buildStatements, filerType, mergePredecessor, rowsOf, firstReport, annualReports, releaseEps, releaseRows, applyReleases, TAGS, span, addDays, announcedSplit, intangiblesWhyNot } from './statements.js';
import { parseInstance, parseCalc, parseLabels, candidates, mapCandidates, inject, capexLines, capexSums, gainPlacement, statementRevenueTag, debtFace, needsMembers, DEBT_LINES } from './xbrl.js';
import { balanceAt } from '../site/debt.js';

const symbolsOf = (dir) => [...new Set(readdirSync(`${dir}/lists`).filter((f) => f.endsWith('.json'))
  .flatMap((f) => { const d = JSON.parse(readFileSync(`${dir}/lists/${f}`, 'utf8')); return (d.data ?? d).symbols ?? []; })
  .filter((s) => s.includes(':') && !s.startsWith('TADAWUL:')))].sort();

const letters = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
const samePrefix = (a, b, n = 6) => letters(a).slice(0, n).length === n && letters(a).slice(0, n) === letters(b).slice(0, n);

/** A predecessor registrant: when the company's own facts hold under 3 fiscal years of cash from operations, an
 *  accession-number prefix that is another CIK whose company facts carry a name with the same first 6 letters. */
export function predecessorOf(cf, get) {
  const years = new Set(rowsOf(cf, 'NetCashProvidedByUsedInOperatingActivities').filter((x) => /^10-K/.test(x.form)).map((x) => x.end));
  if (years.size >= 3) return null;
  const own = String(cf.cik).padStart(10, '0'), prefixes = new Set();
  for (const t of Object.values(cf.facts?.['us-gaap'] ?? {})) for (const rows of Object.values(t.units ?? {})) for (const x of rows) prefixes.add(x.accn.slice(0, 10));
  for (const p of [...prefixes].filter((p) => p !== own).sort()) {
    const old = get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${p}.json`);
    if (old?.facts && samePrefix(old.entityName, cf.entityName)) return old;
  }
  return null;
}

/** an HTML document as text, one table row per line with its cells joined by " | " */
export function htmlToRows(html) {
  const ent = (s) => s.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#\d+;|&\w+;/g, ' ');
  return String(html).replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, tr) => `\n${[...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => ent(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()).filter((c) => c && c !== '$' && c !== ')').join(' | ')}\n`)
    .replace(/<\/(p|div|h\d|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n').map((l) => ent(l).replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** The earnings releases (8-K item 2.02, exhibit 99.1) filed within 75 days after each of the last `years` fiscal-year
 *  ends whose Q4 EPS is derived (or, POST-HOC, missing): [{ end, accn, filed, doc, eps: [diluted EPS figures it prints],
 *  rows: its diluted EPS and net income rows with every number (statements.js releaseRows) }] */
export function releasesFor(s, sub, get, years = 4) {
  const r = sub?.filings?.recent, cik = +s.cik, out = [];
  if (!r) return out;
  for (const end of s.fin.ends.slice(-years)) {
    const i = s.fq.ends.indexOf(end);
    if (i < 0 || !(s.fq.series.eps[i].derived || s.fq.series.eps[i].value == null)) continue;
    const j = r.form.findIndex((f, k) => f === '8-K' && /(^|,)\s*2\.02/.test(r.items?.[k] ?? '') && r.filingDate[k] > end && (Date.parse(r.filingDate[k]) - Date.parse(end)) / 864e5 <= 75);
    if (j < 0) continue;
    const acc = r.accessionNumber[j].replace(/-/g, ''), idx = get(`https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/index.json`);
    // the exhibits, ex-99-named first (NVDA names its release q4fy26pr.htm, KO ...ex-9.htm): the first, of at most 3,
    // that prints a diluted EPS
    const names = (idx?.directory?.item ?? []).map((x) => x.name).filter((n) => /\.html?$/i.test(n) && !/index/i.test(n) && n !== r.primaryDocument[j] && !/^R\d+\.htm/i.test(n));
    for (const ex of [...names.filter((n) => /ex.?99|ex-?9\b|exhibit99/i.test(n)), ...names.filter((n) => !/ex.?99|ex-?9\b|exhibit99/i.test(n))].slice(0, 3)) {
      const html = get(`https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/${ex}`, false), text = html ? htmlToRows(html) : '', eps = releaseEps(text);
      if (eps.length) { out.push({ end, accn: r.accessionNumber[j], filed: r.filingDate[j], doc: ex, eps, rows: releaseRows(text) }); break; }
    }
  }
  return out;
}

/** POST-HOC 2026-12-06 (header "splits"): the stock splits effected by the item 5.03 8-Ks filed after the latest 10-Q or
 *  10-K: [{ ratio, date (the 8-K's filing date), accn, quote }] */
export function splitEightKs(cik, sub, get) {
  const r = sub?.filings?.recent, out = [];
  if (!r?.form) return out;
  const last = r.form.reduce((d, f, i) => (/^10-[QK]/.test(f) && r.filingDate[i] > d ? r.filingDate[i] : d), '');
  r.form.forEach((f, i) => {
    if (f !== '8-K' || !/(^|,)\s*5\.03/.test(r.items?.[i] ?? '') || r.filingDate[i] <= last) return;
    const html = get(`https://www.sec.gov/Archives/edgar/data/${+cik}/${r.accessionNumber[i].replace(/-/g, '')}/${r.primaryDocument[i]}`, false), text = html ? htmlToRows(html) : '';
    const ratio = announcedSplit(text);
    if (ratio) out.push({ ratio, date: r.filingDate[i], accn: r.accessionNumber[i], quote: /[^.]*\bstock split\b[^.]*/i.exec(text)?.[0].trim().slice(0, 300) ?? '' });
  });
  return out;
}

export const TRA = /tax receivable agreements?\b|\bTRA\b/i;
/** POST-HOC 2026-12-06 (header "TRA"): [{ tag, accn, label }], the company-facts borrowing facts its own filing labels as a
 *  Tax Receivable Agreement payable, for a company whose latest 10-K's extract (`c10`) names such an agreement.
 *  ponytail: notes- and loans-payable tags only (where the filings put them); a TRA filed under a debt-named tag is not looked for */
export function traFacts(cf, c10, candidatesOf, sub, from) {
  if (!c10 || c10.none || !Object.values(c10.labels ?? {}).flat().some((l) => TRA.test(l))) return [];
  const r = sub?.filings?.recent ?? {}, report = new Map((r.accessionNumber ?? []).map((a, i) => [a, r.reportDate?.[i]])), out = [], read = new Map();
  for (const [tag, t] of Object.entries(cf.facts?.['us-gaap'] ?? {})) {
    if (!(DEBT_LINES.has(tag) || DEBT_TAGS.includes(tag)) || !/Notes|Loans/.test(tag)) continue;
    for (const x of t.units?.USD ?? []) {
      if (x.start || x.end < from || !/^10-[KQ]/.test(x.form) || out.some((o) => o.tag === tag && o.accn === x.accn)) continue;
      if (!read.has(x.accn)) read.set(x.accn, candidatesOf({ accn: x.accn, form: x.form.replace(/\/A$/, ''), filed: x.filed, report: report.get(x.accn) ?? x.end }));
      const label = [].concat(read.get(x.accn)?.labels?.[`us-gaap:${tag}`] ?? []).find((l) => TRA.test(l));
      if (label) out.push({ tag, accn: x.accn, label });
    }
  }
  return out;
}
/** company facts without the facts of `list` ([{ tag, accn }]) */
export function dropFacts(cf, list) {
  const g = { ...cf.facts['us-gaap'] };
  for (const tag of new Set(list.map((x) => x.tag))) {
    const bad = new Set(list.filter((x) => x.tag === tag).map((x) => x.accn));
    g[tag] = { ...g[tag], units: { ...g[tag].units, USD: g[tag].units.USD.filter((x) => !bad.has(x.accn)) } };
  }
  return { ...cf, facts: { ...cf.facts, 'us-gaap': g } };
}

/** The company's first annual report (10-K, 10-K405, 10-KSB, 10-KT) in its submissions, older pages read when the recent
 *  list's first one is from 2009 or later (earlier ones change nothing: XBRL facts start in 2009): { filed, period, accn }
 *  or null. The site values a company as listed: fiscal years ending before this report's year are left out
 *  (statements.js `listed`). A successor issuer (an 8-K12B or 8-K12G3 among its filings: a holding-company
 *  reorganisation or redomicile, BlackRock 2024, Broadcom 2018) was listed before its own first 10-K: null. */
export function firstTenK(sub, get) {
  let first = null, successor = false;
  const scan = (r) => r?.form?.forEach((f, i) => {
    if (/^8-K12[BG]/.test(f)) successor = true;
    if (/^10-K(405|SB|T)?$/.test(f) && (!first || r.filingDate[i] < first.filed)) first = { filed: r.filingDate[i], period: r.reportDate?.[i] || null, accn: r.accessionNumber[i] };
  });
  scan(sub?.filings?.recent);
  for (const page of sub?.filings?.files ?? []) if (!first || (first.filed >= '2009-01-01' && page.filingFrom < first.filed)) scan(get(`https://data.sec.gov/submissions/${page.name}`));
  return successor ? null : first;
}

/** POST-HOC (2026-12-01, fourth round): the 10-Ks in the submissions, for a fiscal year after the last one the statements
 *  hold, of which company facts hold no fact: filed without XBRL (a 2026 listing's first 10-K carries no inline XBRL and no
 *  instance, so its year is in no SEC data the loader reads). [{ accn, period, filed }]; the site says so instead of
 *  "no 10-K yet". */
export function tenKsWithoutFacts(sub, cf, after = '') {
  const have = new Set();
  for (const ns of Object.values(cf?.facts ?? {})) for (const t of Object.values(ns)) for (const rows of Object.values(t.units ?? {})) for (const x of rows) have.add(x.accn);
  const r = sub?.filings?.recent, out = [];
  r?.form?.forEach((f, i) => { if (/^10-KT?$/.test(f) && (r.reportDate?.[i] ?? '') > after && !have.has(r.accessionNumber[i])) out.push({ accn: r.accessionNumber[i], period: r.reportDate[i], filed: r.filingDate[i] }); });
  return out;
}

export const WINDOW = 16, YEARS = 10; // ponytail: 10 fiscal years for the XBRL reading (each filing costs 4 requests at 3 a second); 16 if older years matter
const v = (x) => Number.isFinite(x?.value);
/** The lines company facts left empty in the site's window: [{ field, kind: 'q' | 'y', end }] (see the header) */
export function gapsOf(s) {
  const out = [], fin = ['bank', 'broker', 'insurer'].includes(s.kind), free = !(s.fin.series.total_debt.at(-1)?.value > 0);
  for (const [p, kind] of [[s.fq, 'q'], [s.fin, 'y']]) for (let i = Math.max(0, p.labels.length - (kind === 'q' ? WINDOW : YEARS)); i < p.labels.length; i++) {
    const has = (f) => v(p.series[f][i]), end = p.ends[i], ni = has('net_income');
    if (ni && !has('revenue') && !p.series.revenue[i]?.refused) out.push({ field: 'revenue', kind, end });
    if (!fin && has('cfo') && !has('capex')) out.push({ field: 'capex', kind, end });
    if (ni && !has('eps') && !p.series.eps[i]?.refused) out.push({ field: 'eps', kind, end });
    if (kind === 'q' && !free && has('total_assets') && !has('total_debt')) out.push({ field: 'borrowings', kind, end });
  }
  return out;
}

/** The filings to read for `gaps`, newest first (each filing's comparative columns cover the year before: a 10-K's
 *  income and cash-flow statements cover three years, a 10-Q the same quarter a year earlier; balance sheets only
 *  their own date): [{ accn, form, report, filed, primary }] */
export function filingsFor(gaps, s, sub) {
  const r = sub?.filings?.recent, all = [];
  if (!r?.form) return all;
  r.form.forEach((f, i) => { if (/^10-[KQ]$/.test(f) && +(r.isXBRL?.[i] ?? 1) && r.reportDate[i]) all.push({ accn: r.accessionNumber[i], form: f, report: r.reportDate[i], filed: r.filingDate[i], primary: r.primaryDocument[i] }); });
  all.sort((a, b) => b.report.localeCompare(a.report));
  const chosen = new Map(), near = (a, b) => Math.abs(span(a, b)) <= 10;
  const covers = (f, end, kind) => kind === 'y' ? f.form === '10-K' && span(end, f.report) >= -10 && span(end, f.report) <= 741 : kind === 'b' ? near(f.report, end) : f.form === '10-Q' && (near(f.report, end) || Math.abs(span(end, f.report) - 364) <= 10);
  const need = (end, kind) => {
    if ([...chosen.values()].some((f) => covers(f, end, kind))) return;
    const f = all.find((x) => covers(x, end, kind));
    if (f) chosen.set(f.accn, f);
  };
  const yearEnd = (e) => s.fin.ends.some((y) => near(y, e));
  for (const g of [...gaps].sort((a, b) => b.end.localeCompare(a.end))) {
    if (g.field === 'borrowings') { need(g.end, 'b'); continue; }
    if (g.kind === 'y') { need(g.end, 'y'); continue; }
    if (!yearEnd(g.end)) { need(g.end, 'q'); continue; }
    need(g.end, 'y'); // a fiscal Q4: the year from a 10-K, the nine months from the third quarter's 10-Q
    const k = s.fq.ends.indexOf(g.end);
    if (k > 0) need(s.fq.ends[k - 1], 'q');
  }
  return [...chosen.values()];
}

// the us-gaap elements the loader already reads (company facts hold them): not mapped again
const READ = new Set([...Object.values(TAGS).flat(), 'LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', 'DebtCurrent', 'LongTermDebtCurrent',
  'LongTermDebtAndCapitalLeaseObligationsCurrent', 'NotesPayableCurrent', 'ShortTermBorrowings', 'CommercialPaper', 'OtherShortTermBorrowings', 'LongTermDebt',
  'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'DebtLongtermAndShorttermCombinedAmount',
  // read by rule as NOT these lines (statements.js header): acquisitions of oil and gas properties, businesses, intangibles
  'PaymentsToAcquireOilAndGasProperty', 'PaymentsToAcquireBusinessesNetOfCashAcquired', 'PaymentsToAcquireIntangibleAssets', 'FinanceLeasePrincipalPayments'].map((t) => `us-gaap:${t}`));

// the loader's own us-gaap lines, read from the filing's instance when company facts lack them for a period (POST-HOC:
// a car-rental company's 10-Q for June 2026 files us-gaap:Revenues in its instance; company facts do not hold it)
const DEBT_TAGS = ['LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'LongTermNotesPayable', 'DebtCurrent', 'LongTermDebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent',
  'NotesPayableCurrent', 'ShortTermBorrowings', 'CommercialPaper', 'OtherShortTermBorrowings', 'LongTermDebt', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'DebtLongtermAndShorttermCombinedAmount'];
const OWN = new Set([...TAGS.revenue, ...TAGS.revenue_fin, ...TAGS.capex_ppe, ...TAGS.eps, ...DEBT_TAGS, ...DEBT_LINES].map((t) => `us-gaap:${t}`));
// (POST-HOC 2026-12-02) a filing company facts do not hold at all: every us-gaap line the loader reads, from its instance
const OWN_ALL = new Set([...OWN, ...Object.values(TAGS).flat().filter((t) => !t.includes(':')).map((t) => `us-gaap:${t}`)]);
/** The 10-Q and 10-K originals with XBRL of the site's window (report date on or after `from`) of which company facts hold
 *  no fact at all (POST-HOC 2026-12-02: a utility's 10-Qs of July and October 2026 were missing from its company facts read
 *  on 2 December, so its quarters had EPS, from the filings' own XBRL, and no net income): [{ accn, form, report, filed }] */
export function filingsNotInFacts(sub, cf, from) {
  const have = accnsOf(cf), r = sub?.filings?.recent, out = [];
  r?.form?.forEach((f, i) => { if (/^10-[KQ]$/.test(f) && +(r.isXBRL?.[i] ?? 1) && (r.reportDate?.[i] ?? '') >= from && !have.has(r.accessionNumber[i])) out.push({ accn: r.accessionNumber[i], form: f, report: r.reportDate[i], filed: r.filingDate[i], primary: r.primaryDocument?.[i] }); });
  return out;
}

/** One filing's candidates (xbrl.js candidates: its statements' facts, labels and calculation arcs), from the cache or
 *  read from its instance and linkbases (then cached) */
export function filingCandidates(cik, f, get, cacheDir, shares = false) {
  const acc = f.accn.replace(/-/g, ''), file = cacheDir ? join(cacheDir, `xbrlx_${+cik}_${acc}.json`) : null;
  // v2 with a class: no class rows kept, read again; v3 whose balance sheet shows a borrowing line with no total: read
  // again for its members (POST-HOC, fifth round, xbrl.js candidates); v4 whose balance sheet shows a company borrowing
  // line with no plain fact: read again (POST-HOC 2026-12-02, Job B, format 5; its other rules apply to v4 at mapping)
  const old = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (old && (old.v === 6 || (!shares && (old.v === 5 || ((old.v === 4 || old.v === 3) && !needsMembers(old)) || (old.v === 2 && !old.class))))) return old;
  const base = `https://www.sec.gov/Archives/edgar/data/${+cik}/${acc}/`, idx = get(`${base}index.json`);
  const names = (idx?.directory?.item ?? []).map((x) => x.name);
  const inst = names.find((n) => /_htm\.xml$/i.test(n)) ?? names.find((n) => /\.xml$/i.test(n) && !/(_cal|_def|_lab|_pre)\.xml$|FilingSummary|MetaLinks/i.test(n));
  // linkbases: their own files, else embedded in the schema (.xsd), as newer filings have them
  const xsd = names.find((n) => /\.xsd$/i.test(n)), cal = names.find((n) => /_cal\.xml$/i.test(n)) ?? xsd, lab = names.find((n) => /_lab\.xml$/i.test(n)) ?? xsd;
  let out;
  if (!inst) out = { v: 3, accn: f.accn, form: f.form, filed: f.filed, none: 'no XBRL instance in the filing index', facts: [] };
  else {
    const xml = get(base + inst, false, { store: false });
    const calText = cal ? get(base + cal, false, { store: false }) ?? '' : '', labText = lab === cal ? calText : lab ? get(base + lab, false, { store: false }) ?? '' : '';
    const arcs = parseCalc(calText), labels = parseLabels(labText);
    out = candidates(parseInstance(xml ?? ''), arcs, labels, { accn: f.accn, form: f.form, filed: f.filed, report: f.report, instance: inst });
  }
  if (out.none && old?.v === 5) return old; // (read again for its share counts and not there now: the format-5 extract stands)
  if (file) writeFileSync(file, JSON.stringify(out));
  return out;
}
/** One filing's values for the standard lines (xbrl.js mapCandidates) */
export function filingExtract(cik, f, ticker, get, cacheDir, own = OWN) {
  const c = filingCandidates(cik, f, get, cacheDir, own === OWN_ALL); // (a filing read whole: its share counts too, format 6)
  return c.none ? c : mapCandidates(c, READ, ticker, own);
}

/** whether the loader already holds a value for (tag's line, period): the line's whole tag list, or a balance sheet's debt.
 *  POST-HOC (fifth round): a us-gaap borrowing element of the filing's own (a line company facts lack at that date, as
 *  one filed per segment only) is held only when company facts tag that element at that date. */
export function holdsFor(cf) {
  const lines = {};
  for (const chain of [[...TAGS.revenue, ...TAGS.revenue_fin], TAGS.capex_ppe, TAGS.eps, TAGS.diluted_shares]) for (const t of chain) lines[t] = chain;
  return (tag, unit, start, end, element = '') => {
    if (!start && element === `us-gaap:${tag}`) return rowsOf(cf, tag, unit).some((x) => !x.start && x.end === end);
    if (!start) return balanceAt(cf, end).debt != null;
    return (lines[tag] ?? [tag]).some((t) => rowsOf(cf, t, unit).some((x) => x.start === start && x.end === end));
  };
}

/** the company's latest 10-K with XBRL in its submissions: { accn, form, report, filed } or null */
export function latestTenK(sub) {
  const r = sub?.filings?.recent, j = r?.form?.findIndex((f, i) => f === '10-K' && +(r.isXBRL?.[i] ?? 1) && r.reportDate[i]) ?? -1;
  return j < 0 ? null : { accn: r.accessionNumber[j], form: '10-K', report: r.reportDate[j], filed: r.filingDate[j], primary: r.primaryDocument[j] };
}

/** The loader's capex of the year without software and equipment for leases (the PP&E part, as derive() adds it) */
const ppePart = (x) => (!x || x.value == null ? null : x.from ? x.from.filter((p) => TAGS.capex_ppe.includes(p.tag)).reduce((a, p) => a + p.value, 0) : TAGS.capex_ppe.includes(x.tag) ? x.value : null);
/** The capex lines of the investing section (xbrl.js capexSums) of every filing covering the site's window, when the
 *  latest 10-K's lines for its year differ from the loader's PP&E figure by more than 1%: { rows (facts of the tag
 *  loader:CapexAllLines, one per filing and period, each with its elements), info } or null */
export function capexAllLines(s, c10, k10, candidatesOf, sub, hand = new Set(), cf = null) {
  const year = capexSums(c10, hand).find((x) => x.end === k10.report && span(x.start, x.end) >= 350 && span(x.start, x.end) <= 380);
  const k = s.fin.ends.findIndex((e) => Math.abs(span(e, k10.report)) <= 7), have = k < 0 ? null : ppePart(s.fin.series.capex[k]);
  if (!(year?.val > 0) || (have != null && Math.abs(year.val - have) <= 0.01 * year.val)) return null;
  const want = [...s.fq.ends.slice(-WINDOW).map((end) => ({ field: 'capex', kind: 'q', end })), ...s.fin.ends.slice(-YEARS).map((end) => ({ field: 'capex', kind: 'y', end }))];
  const files = [k10, ...filingsFor(want, s, sub).filter((f) => f.accn !== k10.accn)], rows = [];
  for (const f of files) {
    const c = f === k10 ? c10 : candidatesOf(f);
    if (c.none) continue;
    for (const x of capexSums(c, hand)) rows.push({ start: x.start, end: x.end, val: x.val, accn: f.accn, form: f.form, filed: f.filed, element: x.parts.map((p) => p.element).join(' + '), parts: x.parts });
  }
  const older = cf ? olderYears(s, rows, cf) : []
  return { rows: [...rows, ...older], info: { year: k10.report, accn: k10.accn, lines: capexLines(c10, hand), sum: year.val, loader: have, filings: files.length, ...(hand.size ? { hand: [...hand] } : {}), ...(older.length ? { fromFacts: older.map((r) => r.end) } : {}) } };
}
/** POST-HOC (2026-12-01, third round, after the final run showed it on the satellite operator): a fiscal year of the
 *  window that no filing's statement calculation covers (its older 10-Ks link their cash-flow statement in no
 *  calculation role, only in a consolidating note, so their lines are not read) gets, from company facts, the year's
 *  own capex tag plus the us-gaap PP&E elements (xbrl.js PPE_ELEMENTS) the company's later statements list as capex
 *  lines, as filed for exactly that year in ONE 10-K (the latest that reports the year under any of them: a later 10-K
 *  may re-tag a line, and the two tags must not be added). Only when that gives at least two lines, none of them
 *  the total PaymentsToAcquireProductiveAssets, adding up to no more than the year's net cash used in investing in
 *  that 10-K. Evidence: a satellite operator's 2018 10-K prints its network construction costs
 *  (us-gaap:PaymentsForConstructionInProcess, a capex line of its later statements) beside its property additions; the
 *  year had only the second. */
export function olderYears(s, rows, cf) {
  const seen = new Set(rows.flatMap((r) => (r.parts ?? []).map((p) => p.element)).filter((e) => e.startsWith('us-gaap:')).map((e) => e.slice(8))), out = [];
  const n = s.fin.ends.length;
  for (let i = Math.max(0, n - YEARS); i < n; i++) {
    const x = s.fin.series.capex[i];
    if (!x?.start || !x.end || rows.some((r) => Math.abs(span(r.start, x.start)) <= 7 && Math.abs(span(r.end, x.end)) <= 7)) continue;
    const own = [x, ...(Array.isArray(x.from) ? x.from : [])].map((p) => p?.tag).filter((t) => TAGS.capex_ppe.includes(t) && !t.includes(':'));
    // one filing's figures only (the latest 10-K reporting the year under any of these elements): a later 10-K may
    // re-tag the same line under another element, and the two must not be added
    const found = [...new Set([...own, ...seen])].flatMap((t) => rowsOf(cf, t).filter((y) => y.start === x.start && y.end === x.end && /^10-K/.test(y.form)).map((y) => ({ element: `us-gaap:${t}`, val: y.val, accn: y.accn, filed: y.filed })));
    const last = found.sort((a, b) => b.filed.localeCompare(a.filed))[0];
    const parts = last ? [...new Map(found.filter((p) => p.accn === last.accn).map((p) => [p.element, p])).values()] : [];
    // a total element (PaymentsToAcquireProductiveAssets) beside its own parts, or lines that add up to more than the
    // year's net cash used in investing, are not one statement's siblings: the year keeps its own figure (an oil and
    // gas producer's 2018: its total and two of its parts, 1.5 times its capex)
    const inv = rowsOf(cf, 'NetCashProvidedByUsedInInvestingActivities').find((y) => y.accn === last?.accn && y.start === x.start && y.end === x.end)?.val;
    const sum = parts.reduce((a, p) => a + p.val, 0);
    if (parts.length < 2 || parts.some((p) => p.element === 'us-gaap:PaymentsToAcquireProductiveAssets') || !(inv < 0) || sum > -inv * 1.001) continue;
    out.push({ start: x.start, end: x.end, val: sum, accn: last.accn, form: '10-K', filed: last.filed, element: parts.map((p) => p.element).join(' + '), parts: parts.map(({ element, val }) => ({ element, val })), how: 'company facts: the year has no statement-linked filing' });
  }
  return out;
}

/** The hand-listed capex elements of one company (see the header): a Set of local element names */
export const handFor = (doc, cik) => new Set((doc?.companies?.[String(cik).padStart(10, '0')]?.elements ?? []).map((e) => String(e.element).replace(/^[^:]*:/, '')));

export const SUB_MAX_AGE_MS = +(process.env.SEC_SUBMISSIONS_MAX_AGE_H ?? 3) * 36e5, SRC_DAYS = 120;
export const RESULTS_FORMS = /^(10-[QK]T?|20-F|40-F|6-K)(\/A)?$/;
/** the results filings (10-Q, 10-K, 20-F, 40-F, 6-K and amendments) of a submissions record filed on or after `from`,
 *  newest first: [{ form, accn, filed, xbrl }] */
export function recentResults(sub, from) {
  const r = sub?.filings?.recent ?? {}, out = [];
  (r.form ?? []).forEach((f, i) => { if (RESULTS_FORMS.test(f) && r.filingDate[i] >= from) out.push({ form: f, accn: r.accessionNumber[i], filed: r.filingDate[i], xbrl: !!+(r.isXBRL?.[i] ?? 0) }); });
  return out;
}
const accnsOf = (cf) => { const a = new Set(); for (const ns of Object.values(cf?.facts ?? {})) for (const t of Object.values(ns)) for (const rows of Object.values(t.units ?? {})) for (const x of rows) a.add(x.accn); return a; };
/** The company facts for a submissions record (see the header): read again when they lack one of the record's original
 *  XBRL results filings of the last SRC_DAYS days. { cf, src: { filings: [{ form, accn, filed, facts? }] } } */
export function factsFor(cik, sub, get, today = new Date().toISOString().slice(0, 10)) {
  const url = `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, recent = recentResults(sub, addDays(today, -SRC_DAYS));
  const inFacts = (f) => f.xbrl && !f.form.endsWith('/A'); // ponytail: an amendment may tag its cover only; its numbers come with the next read
  let cf = get(url), have = accnsOf(cf);
  if (recent.some((f) => inFacts(f) && !have.has(f.accn))) { cf = get(url, true, { maxAgeMs: 0 }); have = accnsOf(cf); }
  return { cf, src: { filings: recent.map((f) => ({ form: f.form, accn: f.accn, filed: f.filed, ...(inFacts(f) ? { facts: have.has(f.accn) } : {}) })) } };
}

export function loadOne(t, cik, get, years = 4, cacheDir = null, hand = new Set()) {
  const sub = get(`https://data.sec.gov/submissions/CIK${cik}.json`, true, { maxAgeMs: SUB_MAX_AGE_MS });
  const type = filerType(sub);
  if (type !== 'domestic') return { row: { cik, type, name: sub?.name ?? null } };
  let { cf, src } = factsFor(cik, sub, get);
  if (!cf?.facts) return { row: { cik, type: 'no XBRL facts', name: sub?.name ?? null } };
  const old = predecessorOf(cf, get);
  if (old) cf = mergePredecessor(cf, old);
  const listed = firstTenK(sub, get)?.period ?? null, opts = { sic: sub?.sic ?? null, ipo: firstReport(sub), listed, announced: splitEightKs(cik, sub, get), annual: annualReports(sub, get) }; // (fiscal-year ends, POST-HOC 2026-12-06)
  // the latest 10-K's own XBRL (POST-HOC, second round): where its gains on disposals sit, and its capex lines
  const k10 = process.env.XBRL !== '0' ? latestTenK(sub) : null, c10 = k10 ? filingCandidates(cik, k10, get, cacheDir) : null;
  // payables under a Tax Receivable Agreement tagged as notes payable (POST-HOC 2026-12-06): out, and not put back from an extract
  const tra = traFacts(cf, c10, (f) => filingCandidates(cik, f, get, cacheDir), sub, addDays(new Date().toISOString().slice(0, 10), -YEARS * 366));
  if (tra.length) cf = dropFacts(cf, tra);
  const gone = new Set(tra.map((x) => x.tag)), keep = (h) => (tag, unit, start, end, el) => (!start && gone.has(tag) && el === `us-gaap:${tag}`) || h(tag, unit, start, end, el);
  if (c10 && !c10.none) {
    opts.gains = gainPlacement(c10); opts.revenueTag = statementRevenueTag(c10, TAGS.revenue);
    // its balance sheet's borrowing lines, and those it files per segment only, added up (POST-HOC, fifth round)
    opts.face = debtFace(c10);
    // purchases of intangible assets are capex unless its own label says they are a business acquisition (POST-HOC 2026-12-06, statements.js)
    const notCapex = intangiblesWhyNot(c10.labels?.['us-gaap:PaymentsToAcquireIntangibleAssets']);
    if (notCapex) { opts.intangibles = false; opts.intangiblesWhy = notCapex; }
    const x10 = mapCandidates(c10, READ, t, OWN), per = inject(cf, [{ ...x10, facts: x10.facts.filter((f) => f.members) }], keep(holdsFor(cf)));
    if (per.added.length) cf = per.cf;
  }
  let s = buildStatements(cf, opts), cfNow = cf;
  // the gaps, from the filings' own XBRL
  // (a second round when the first one changes what is a gap: borrowings found in a 10-K make its 10-Qs' missing ones gaps)
  // (and every line of a filing of the window that company facts lack altogether, POST-HOC 2026-12-02: filingsNotInFacts)
  const gaps = gapsOf(s), absent = process.env.XBRL !== '0' ? filingsNotInFacts(sub, cf, addDays(new Date().toISOString().slice(0, 10), -WINDOW * 92)) : [];
  if ((gaps.length || absent.length) && process.env.XBRL !== '0') {
    const read = new Map(absent.map((f) => [f.accn, filingExtract(cik, f, t, get, cacheDir, OWN_ALL)])), holds = keep(holdsFor(cf));
    let left = gaps, added = [];
    for (let round = 0; round < 2 && (left.length || (round === 0 && absent.length)); round++) {
      const fresh = filingsFor(left, s, sub).filter((f) => !read.has(f.accn));
      if (!fresh.length && (round || !absent.length)) break;
      for (const f of fresh) read.set(f.accn, filingExtract(cik, f, t, get, cacheDir));
      const r = inject(cf, [...read.values()], holds);
      added = r.added;
      if (added.length) { cfNow = r.cf; s = buildStatements(r.cf, opts); }
      left = gapsOf(s);
    }
    const count = (gs) => gs.reduce((c, g) => ({ ...c, [g.field]: (c[g.field] ?? 0) + 1 }), {}), extracts = [...read.values()];
    s.ext = { gaps: count(gaps), filings: extracts.length, unread: extracts.filter((x) => x.none).length, added: added.length, maps: [...new Map(extracts.flatMap((x) => x.maps ?? []).map((m) => [`${m.line}|${m.element}`, m])).values()],
      classes: [...new Set(extracts.map((x) => x.class).filter(Boolean))], remaining: count(left), ...(absent.length ? { notInFacts: absent.map((f) => f.accn) } : {}) };
  }
  // capex: every purchase-of-PP&E line of the investing section, when the latest 10-K's lines add up to more than the
  // loader's tags give for that year (POST-HOC, second round)
  const all = c10 && !c10.none && !['bank', 'broker', 'insurer'].includes(s.kind) ? capexAllLines(s, c10, k10, (f) => filingCandidates(cik, f, get, cacheDir), sub, hand, cfNow) : null;
  if (all) { const ext = s.ext; s = buildStatements({ ...cfNow, facts: { ...cfNow.facts, loader: { CapexAllLines: { units: { USD: all.rows } } } } }, opts); s.capexLines = all.info; if (ext) s.ext = ext; }
  if (years) applyReleases(s, (s.releases = releasesFor(s, sub, get, years)));
  const bare = tenKsWithoutFacts(sub, cfNow, s.fin.ends.at(-1) ?? '');
  if (bare.length) { s.tenKNoXbrl = bare; s.notes.push(`10-K filed without XBRL data (not in company facts): ${bare.map((k) => `${k.accn} for the year ended ${k.period}, filed ${k.filed}`).join('; ')}`); }
  if (tra.length) s.notes.push(`payables under a Tax Receivable Agreement tagged as notes payable, not borrowing, left out: ${tra.map((x) => `${x.tag} in ${x.accn} ("${x.label}")`).join('; ')}`);
  if (opts.intangiblesWhy) s.notes.push(`purchases of intangible assets left out of capex: ${opts.intangiblesWhy}`);
  s.src = src;
  return { row: { cik, type, name: s.name, sic: s.sic, kind: s.kind, quarters: s.fq.labels.length, years: s.fin.labels.length, ...(old ? { predecessor: s.predecessor.cik } : {}) }, s };
}

function main() {
  const [dir, out, cache, handFile] = process.argv.slice(2);
  if (!dir || !out) { console.error('usage: node scripts/sec/load-statements.js <export dir> <out dir> [cache dir] [hand list.json]'); process.exit(1); }
  const handDoc = handFile ? JSON.parse(readFileSync(handFile, 'utf8')) : null, handData = handDoc?.data ?? handDoc;
  const cacheDir = cache ?? `${out}/../cache`, others = [`${cacheDir}/../../secforeign/cache`].filter(existsSync);
  const get = secGet(cacheDir, others);
  const cikOf = Object.fromEntries(Object.values(get('https://www.sec.gov/files/company_tickers.json') ?? {}).map((r) => [r.ticker, String(r.cik_str).padStart(10, '0')]));
  if (Object.keys(cikOf).length < 5000) throw new Error('SEC company list did not load');
  mkdirSync(`${out}/stocks`, { recursive: true }); mkdirSync(`${out}/golden`, { recursive: true });
  const index = {}, at = new Date().toISOString(), years = +(process.env.RELEASE_YEARS ?? 4);
  const symbols = symbolsOf(dir);
  for (const [i, sym] of symbols.entries()) {
    const t = sym.split(':')[1], cik = cikOf[t] ?? cikOf[t.replace('.', '-')] ?? cikOf[t.replace('/', '-')];
    if (!cik) { index[sym] = { type: 'no CIK' }; continue; }
    const { row, s } = loadOne(t, cik, get, years, cacheDir, handFor(handData, cik));
    index[sym] = row;
    if (s) writeFileSync(`${out}/stocks/${sym.replace(/[^A-Za-z0-9._-]/g, '_')}.json`, JSON.stringify({ sym, at, ...s }));
    process.stderr.write(`\r${i + 1}/${symbols.length} ${sym}        `);
  }
  const golden = existsSync('test/fixtures/sec-golden.json') ? Object.keys(JSON.parse(readFileSync('test/fixtures/sec-golden.json', 'utf8')).companies ?? {}) : [];
  for (const t of golden) { const { s } = loadOne(t, cikOf[t], get, years, cacheDir, handFor(handData, cikOf[t])); if (s) writeFileSync(`${out}/golden/${t}.json`, JSON.stringify({ sym: t, at, ...s })); }
  writeFileSync(`${out}/index.json`, JSON.stringify(index, null, 1));
  const by = (k) => Object.entries(index).filter(([, r]) => r.type === k).map(([s]) => s);
  writeFileSync(`${out}/foreign.txt`, by('foreign').join('\n') + '\n');
  const counts = Object.values(index).reduce((c, r) => ({ ...c, [r.type]: (c[r.type] ?? 0) + 1 }), {});
  console.error(`\n${symbols.length} US symbols:`, counts, `golden: ${golden.length}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
