// Shariah inputs for foreign private issuers: US-listed companies that file 20-F or 40-F and report their quarters on
// 6-K, not 10-Q (TSMC, ASML, ARM, STMicro, UMC ...). The result has the shape scripts/shariah/sec-lib.js inputsFor()
// returns, so the stocks page, sec-extra.js and fund-load.js screen it with the same rules (engine/shariah.js); no rule
// is changed here. Every figure keeps its source (document, table, row label, column header) in `foreign.sources`.
//
// Two paths, tried in this order:
//  - XBRL: SEC's companyfacts already holds the company's 6-K quarters (ARM, GlobalFoundries ...). Those facts are passed,
//    under the 10-Q/10-K form names secInputs reads (6-K -> 10-Q, 20-F/40-F -> 10-K), through engine/sec-facts.js
//    secInputs unchanged: the same debt readings, interest tags, A8 estimate and share counts as a US filer.
//  - HTML: the quarter is read from the tables of the 6-K results exhibits (scripts/sec/foreign.js): revenue, interest
//    income, the balance sheet at the quarter's end, the weighted share count. A half-year reporter's latest period is
//    its half year (months 6), never a quarter made up from it.
// Balance sheet (HTML path): every line of the liabilities is a separate row, so the debt is read as two figures, like
// engine/sec-facts.js debtAt: `debt`, the sum of the rows that are borrowings (loans, bonds, notes, debentures, the
// current portion of long-term debt), which can prove a fail; `debtHigh`, total liabilities less the lease liabilities
// and the rows that are surely not borrowings (payables, accruals, taxes, provisions, contract liabilities, employee
// benefits), which can prove a pass. A row the reader does not know (ASML's lump "Current liabilities", "Others") is in
// debtHigh only. Lease liabilities are not debt (A2) and are returned in debtParts as on the US path.
// Interest income: a gross interest line of the income statement; a line that may hold more ("Finance income",
// "Interest and other income") is an upper bound (illicitEstimated, like the US combined tags); a net interest line is a
// floor (illicitOpen: it can prove a fail, not a pass). With none, the owner's A8 estimate applies as for a US filer:
// cash and interest-bearing investments (with the current assets no row explains) x the US corporate yield, or the
// reporting currency's own 3-month rate when that is higher (a real's or a rand's cash earns more than the dollar
// yield); a currency with no rate on FRED gets no estimate, and its interest stays unknown.
// Currency: the page and the fund loader treat every amount as US dollars (the $ labels, purification per share, the
// market value from US prices), so the figures are converted here, once, as IAS 21 translates statements: the balance
// sheet at the closing rate of its date, the quarter's flows (revenue, interest) at the average rate of the quarter,
// FRED's H.10 noon rates. The interest-to-revenue ratio is the same at any rate; the debt ratio compares dollars of debt
// on the quarter's last day with the dollar market value of the quarter. Nothing is converted when the company reports
// in dollars.
// Lending (POST-HOC 2026-12-01): a company with loans receivable of 5% of its assets or more on the period's balance sheet,
// or whose results document names a credit or lending business beside its revenue, earns interest inside its revenue
// that no line read here separates; its interest test can prove a fail, never a pass (illicitOpen; an A8 estimate is not
// used), with the reason in foreign.lending (Sea: 62.2M of interest income against Monee's lending book of 12.6B).
// Shares: on the basis of the US-listed security, the count the page multiplies by the US price: ordinary shares divided
// by the ordinary shares one ADS represents, read from the 20-F cover (XBRL viewer page R1) or the 6-K text, or from the
// EPS the release prints per share and per ADS. A company whose US security is an ADS of unknown ratio gets no count.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { secInputs, debtAt, instantAt, revenueLike } from '../../engine/sec-facts.js';
import { estimateInterest } from '../../engine/shariah.js';
import { tables, textTables, text, period, scaleOf, clean, rowValues, isYear, headerOver, extract, merge, quarterly, snap, adsRatio, adsFromAnnual } from './foreign.js';
import { cacheKey } from './fetch.js';

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const lastOfMonth = (d) => new Date(Date.parse(d) + 864e5).getUTCDate() === 1;

// ---- currency: FRED H.10 (daily) and the OECD 3-month interbank rates (monthly) ----
export const H10 = { EUR: 'DEXUSEU', GBP: 'DEXUSUK', AUD: 'DEXUSAL', NZD: 'DEXUSNZ', TWD: 'DEXTAUS', KRW: 'DEXKOUS', JPY: 'DEXJPUS',
  CNY: 'DEXCHUS', CAD: 'DEXCAUS', CHF: 'DEXSZUS', INR: 'DEXINUS', BRL: 'DEXBZUS', MXN: 'DEXMXUS', HKD: 'DEXHKUS', SGD: 'DEXSIUS',
  ZAR: 'DEXSFUS', SEK: 'DEXSDUS', NOK: 'DEXNOUS', DKK: 'DEXDNUS', THB: 'DEXTHUS', MYR: 'DEXMAUS' };
const USD_PER = new Set(['EUR', 'GBP', 'AUD', 'NZD']); // quoted as dollars per unit; the others as units per dollar
const RATE = { EUR: 'EZ', GBP: 'GB', AUD: 'AU', NZD: 'NZ', KRW: 'KR', JPY: 'JP', CNY: 'CN', CAD: 'CA', CHF: 'CH', MXN: 'MX', ZAR: 'ZA', SEK: 'SE', NOK: 'NO', DKK: 'DK', ILS: 'IL' };
const fredCsv = (csvText) => (csvText ?? '').trim().split('\n').slice(1).map((l) => l.split(',')).filter(([d, v]) => /^\d{4}-\d\d-\d\d$/.test(d) && v && v !== '.' && Number.isFinite(+v)).map(([d, v]) => [d, +v]);

// {close(ccy, date), avg(ccy, start, end), rate(ccy, date)}: dollars per unit on a date (the last noon rate within a week
// before it) and averaged over a period (20 rates or more); a currency's latest 3-month rate (percent) within 400 days
// before a date. A series FRED lists that does not load stops the run (as the yield does in sec-lib.js), so a FRED
// failure never reads as a company without numbers. Unknown currencies give null.
export function fxRates(get) {
  const memo = new Map();
  const load = (id) => {
    if (!memo.has(id)) {
      const rows = fredCsv(get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`, false));
      if (!rows.length) throw new Error(`FRED series ${id} did not load`);
      memo.set(id, rows);
    }
    return memo.get(id);
  };
  const usdPer = (ccy) => { const id = H10[ccy]; return id ? load(id).map(([d, v]) => [d, USD_PER.has(ccy) ? v : 1 / v]) : null; };
  return {
    close(ccy, date) {
      if (ccy === 'USD') return 1;
      const s = usdPer(ccy);
      const x = s?.filter(([d]) => d <= date).at(-1);
      return x && days(x[0], date) <= 7 ? x[1] : null;
    },
    avg(ccy, a, b) {
      if (ccy === 'USD') return 1;
      const v = usdPer(ccy)?.filter(([d]) => d >= a && d <= b).map(([, x]) => x) ?? [];
      return v.length >= 20 ? v.reduce((s, x) => s + x, 0) / v.length : null;
    },
    // ponytail: the OECD monthly series lag (the euro area's stopped in January 2026); the latest within 400 days is used
    rate(ccy, date) {
      if (!RATE[ccy]) return null;
      const x = load(`IR3TIB01${RATE[ccy]}M156N`).filter(([d]) => d <= date).at(-1);
      return x && days(x[0], date) <= 400 ? x[1] : null;
    },
  };
}

// ---- the filing documents ----
// Archives documents do not change once filed: kept on disk between weekly runs when a folder is given
// (SEC_ARCHIVE_CACHE); everything else (submissions, companyfacts, FRED) is fetched each time. Failures are not kept.
export function archiveCache(get, dir) {
  if (!dir) return get;
  mkdirSync(dir, { recursive: true });
  return (url, json = true) => {
    if (!/^https:\/\/www\.sec\.gov\/Archives\//.test(url)) return get(url, json);
    const p = join(dir, cacheKey(url));
    if (existsSync(p)) { const b = readFileSync(p, 'utf8'); return b === '__404__' ? null : json ? JSON.parse(b) : b; }
    const b = get(url, false);
    if (b == null) return null;
    const tmp = `${p}.${process.pid}.tmp`; writeFileSync(tmp, b); renameSync(tmp, p);
    return json ? JSON.parse(b) : b;
  };
}

// The currency a table states its figures in ('In Thousands of New Taiwan Dollars', 'in millions of U.S. dollars', '€')
export function statedCcy(s) {
  return /new taiwan dollars?|\bNT\$|\bTWD\b/i.test(s) ? 'TWD' : /korean won|\bKRW\b|₩|\b(of|in) won\b/i.test(s) ? 'KRW' : /\bRMB\b|renminbi|\bCNY\b/i.test(s) ? 'CNY'
    : /€|\beuros?\b|\bEUR\b/i.test(s) ? 'EUR' : /canadian dollars?|\bC\$|\$Cdn|\bCAD\b/i.test(s) ? 'CAD' : /japanese yen|\byen\b|\bJPY\b|¥/i.test(s) ? 'JPY'
      : /pounds? sterling|£|\bGBP\b/i.test(s) ? 'GBP' : /swiss francs?|\bCHF\b/i.test(s) ? 'CHF' : /hong kong dollars?|\bHK\$/i.test(s) ? 'HKD'
        : /brazilian reais|\bR\$|\bBRL\b/i.test(s) ? 'BRL' : /australian dollars?|\bA\$|\bAUD\b/i.test(s) ? 'AUD'
          : /u\.?s\.? dollars?|united states dollars?|\bUS\$|\bUSD\b/i.test(s) ? 'USD' : null;
}

// ---- balance sheet rows ----
// What a balance-sheet row is, on its side of the statement. Totals: tl (liabilities), tle (liabilities and equity),
// tcl/tncl (current / non-current liabilities), ta, tca; eqp (equity of the parent's shareholders), eq (total equity).
// Liabilities: debt, lease, nondebt. Assets: cash, invest (interest-bearing or possibly so: deposits, debt securities,
// financial assets, investments not in associates), plain (assets that earn no interest: receivables, inventories,
// prepayments, fixed assets ...). Anything else is null: on the liabilities side "may be borrowings" (debtHigh), on the
// assets side "unexplained" (in the A8 estimate when current, as engine/sec-facts.js does).
export function bsKind(label, heading = '', side = 'liab') {
  // (a slide's text layer runs the section name into the first row: 'Assets Cash and cash equivalents')
  let l = clean(label.replace(/^[^<>]*>\s*/, '')).replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').replace(/^(assets|current assets:?|liabilities and (stockholders'?|shareholders'?|owners'?)? ?equity|current liabilities:?|liabilities:?) (?=\S)/i, '');
  // 'Current' / 'Non-current' under a heading ('Borrowings:' / 'Current'): the heading names the row
  if (/^(current|non-?current)( portion)?$/i.test(l) && heading) l = `${clean(heading).replace(/:$/, '')} ${l}`;
  // (POST-HOC 2026-12-02, fourth round) totals printed without 'Total' ('Assets 3,661.1', 'Equity 2,175.9', 'Equity and liabilities
  // 3,661.1': a shoe maker's interim balance sheet, which was not read at all)
  if (/^assets$/i.test(l)) return 'ta';
  if (/^(equity and liabilities|liabilities and (shareholders'? |stockholders'? )?equity)$/i.test(l)) return 'tle';
  if (/^equity$/i.test(l)) return 'eq';
  if (/^total liabilities$|^liabilities$/i.test(l)) return 'tl';
  if (/^total (liabilities,? (and|&) (stockholders'?|shareholders'?|owners'?)? ?equity|equity and liabilities)$/i.test(l)) return 'tle';
  if (/^total current liabilities$/i.test(l)) return 'tcl';
  if (/^total non-?current liabilities$|^total long-term liabilities$/i.test(l)) return 'tncl';
  if (/^total current assets$/i.test(l)) return 'tca';
  if (/^total assets$/i.test(l)) return 'ta';
  if (/^(total )?equity attributable to (the )?(owners|shareholders|stockholders|equity holders|parent)|^total (parent company )?(stockholders|shareholders)'? equity|^(total )?(stockholders|shareholders)'? equity attributable to/i.test(l) && !/non-?controlling|minority|including/i.test(l)) return 'eqp';
  if (/^total (stockholders'?|shareholders'?)? ?equity$|^total equity$/i.test(l)) return 'eq';
  if (/^total\b/i.test(l)) return null; // other subtotals (sums of rows read one by one)
  if (side === 'assets') {
    if (/^cash and (cash )?equivalents$|^cash$|^cash and bank balances$|^cash and (short[- ]term )?deposits$|^cash at banks?( and (in|on) hand)?$/i.test(l)) return 'cash'; // ('Cash at bank': a Danish drug maker's balance sheet, POST-HOC 2026-12-07)
    if (/deposits|short[- ]term investments?|marketable securities|financial instruments|debt (securities|investments|instruments)|\bbonds\b|treasury|financial assets|investments? (in|at) (debt|amortized)|available[- ]for[- ]sale|held[- ]to[- ]maturity|^(long[- ]term|other|current|non-?current) investments$|^investments$|money market|fixed income/i.test(l)
      && !/equity[- ]method|associate|joint venture|equity (investments?|securities|instruments)|hedging|derivative|refundable|guarantee/i.test(l)) return 'invest';
    if (/receivable|inventor|prepa|contract (assets|fulfil+ment)|\btax|derivative|hedging|held for sale|^other (current |non-?current )?assets$|deferred (charges|costs)|advances?\b|refundable|guarantee deposits|equity[- ]method|associate|joint venture|equity (investments?|securities|instruments)|right[- ]of[- ]use|property|plant|equipment|goodwill|intangible|biological|investment propert/i.test(l)) return 'plain';
    return null;
  }
  if (/lease liabilit|lease obligation|finance leases?\b|operating leases?\b|liabilities (under|for) (finance |operating )?leases|^leases?\b/i.test(l)) return 'lease';
  if (/(short|long)[- ]term (debt|borrowings?|loans?|bank (loans?|borrowings?)|notes)|bank (loans?|borrowings?|overdrafts?)|\bborrowings?\b|^loans?\b|loans? (payable|from)|^bonds\b|bonds? payable|corporate bonds|\bdebentures?\b|senior (unsecured |secured )?notes|convertible (senior )?(notes|bonds|debentures|debt|loans?)|commercial paper|financial debt|^debt\b|\bdebt$|\bdebt,|interest[- ]bearing (liabilities|loans|borrowings|debt)|current (portion|maturities) of (long[- ]term )?(debt|borrowings?|loans?|bonds?|notes|liabilities)|long[- ]term liabilities\s*[-–—]\s*current portion|notes payable (to banks|due)|exchangeable (notes|bonds)|credit facilit(y|ies)/i.test(l)
    && !/interest payable|guarantee|deposits? received/i.test(l)) return 'debt';
  // surely not borrowings ("other ..." and a plain "notes payable", which can be a bank loan, are not sure)
  if (/payable|payables|accrued|accruals|\btax(es)?\b|deferred (revenue|income)|contract liabilit|provisions?\b|dividends?|employee|pension|post[- ]employment|retirement|defined benefit|salar|bonus|wages|compensation|derivative|hedging|advances? (from|received)|receipts in advance|unearned|customer (deposits|advances)|deferred government grants?|refund liabilit|warrant liabilit/i.test(l)
    && !/\bother\b|\bothers\b|^notes? payable|\bnotes\b(?! and accounts)/i.test(l)) return 'nondebt';
  return null;
}

// Every balance sheet in one document: {end: {rows: [{kind, label, value, raw, scale, header, table, cur}], ccy, scale}}.
// The first table that holds a date's liabilities (and the first that holds its assets) is that date's statement: a
// later summary repeating it (ASML's quarterly summary) is not read twice. A table right after a balance sheet with no
// header of its own continues it when its rows hold as many figures as that one has dates (STMicro's equity).
const ASSET_KINDS = new Set(['ta', 'tca', 'cash', 'invest', 'plain']), LIAB_KINDS = new Set(['tl', 'tcl', 'tncl', 'debt', 'lease', 'nondebt']);
// POST-HOC 2026-12-02, fourth round (tests in test/sec-foreign-round4.test.js):
//  - a table right after a balance sheet that continues it (no header of its own) is the same statement: its rows count for
//    the dates that statement holds (a ride-hailing company's Q3 2026 statement breaks after its non-current liabilities: its
//    current 'Loans and borrowings 1,618' were left out beside the non-current 452, so its debt read 452 for 2,070);
//  - a section heading in the table's header rows ('Non-current assets' just above the first figures) sets current or not
//    (the same statement's non-current 'Other investments 1,793' were read as current);
//  - a statement whose figures sit a column off its header (a 'Notes' column whose numbers fall under the first date: a
//    payments company's 'Cash and cash equivalents | 15 | 1,033,887 | 719,897' under 'Notes | September 30, 2026 |
//    December 31, 2025') maps each row's figures to the dates in order, after the note number;
//  - 'Financial liabilities' on the balance sheet are borrowings where the same document's note of that name breaks them into
//    borrowing rows only (the same payments company's note 23: borrowings, a bank overdraft and a credit facility).
const NOTE_NO = /^\d{1,2}(\.\d{1,2})?$/;
function finLiabilitiesAreDebt(tbs) {
  return tbs.some((tb) => /\bfinancial liabilities\b.{0,80}\b(breakdown|as follows|consists? of|comprises?)\b/i.test(tb.pre.slice(-250)) && (() => {
    const ls = tb.rows.map(rowValues).filter((x) => x.label && x.vals.length && !/^total\b/i.test(clean(x.label))).map((x) => x.label);
    return ls.length >= 1 && ls.every((l) => bsKind(l) === 'debt');
  })());
}
export function balanceSheets(html, { unit = null } = {}) {
  const out = {}, lock = new Map(), soft = new Map(), lockGrand = new Map(); // lock: the date's statement (a table with its rows); soft: a summary until one comes
  let prev = null; // the balance sheet just read: {ends, scale, ccy, side, sid}
  const tbs = [...tables(html), ...textTables(html)], finDebt = finLiabilitiesAreDebt(tbs);
  for (const tb of tbs) {
    const first = tb.rows.findIndex((r) => { const { label, vals } = rowValues(r); return label && vals.some((v) => !isYear(v)); });
    if (first < 0) continue;
    const hdr = tb.rows.slice(0, first), hdrText = hdr.flat().map((c) => c.t).join(' ');
    const over = headerOver(tb, hdr);
    // (POST-HOC 2026-12-07: an amount in prose, '€2.5 billion' or '£30 million', and an inline-XBRL unit declaration,
    // 'iso4217:EUR', before the table say nothing of its currency)
    const stated = statedCcy(`${hdrText} ${tb.pre.replace(/\biso4217:[A-Z]{3}\b/g, ' ').replace(/(€|£|¥|₩|\b(?:EUR|GBP|JPY|CHF|CAD|AUD|HKD|KRW|CNY|RMB|USD|US\$|C\$|A\$|HK\$|NT\$|R\$))\s?\d[\d,.]*/gi, ' ')}`);
    const cols = new Map(); // grid column -> date
    for (const r of tb.rows.slice(first)) for (const v of rowValues(r).vals) {
      const hs = over(v);
      if (!hs.length || /^(%|percent|change|inc(rease)?\b|dec(rease)?\b(?![\s.]*\d)|note)/i.test(hs.at(-1))) continue;
      const p = period(hs.join(' '));
      if (!p.months && p.end && !(p.ccy && stated && p.ccy !== stated)) cols.set(v.c0, p.end); // (not a convenience-translation column)
    }
    const labels = tb.rows.slice(first).map((r) => rowValues(r).label);
    const kinds0 = labels.flatMap((l) => [bsKind(l, '', 'assets'), bsKind(l, '', 'liab')]);
    const totals = labels.map((l) => bsKind(l)).filter((k) => ['tl', 'tle', 'tcl', 'tncl', 'ta', 'tca', 'eqp', 'eq'].includes(k));
    let ends, scale, ccy, positional = false, side, sid = tb.n;
    // (a 'Notes' header whose numbers sit under the first date: the figures map to the dates in order)
    const dates = hdr.flat().filter((c) => c.t && period(c.t).end && !period(c.t).months && !(period(c.t).ccy && stated && period(c.t).ccy !== stated));
    const shifted = hdr.flat().some((c) => /^notes?$/i.test(c.t.trim())) && dates.length >= 2
      && tb.rows.slice(first).some((r) => { const vs = rowValues(r).vals; return vs.length === dates.length + 1 && NOTE_NO.test(vs[0].raw) && cols.has(vs[0].c0); });
    if (cols.size && totals.some((k) => k !== 'eqp' && k !== 'eq')) {
      ends = shifted ? dates.map((c) => period(c.t).end) : [...new Set(cols.values())]; scale = scaleOf(hdrText) ?? scaleOf(tb.pre) ?? unit; ccy = stated;
      side = /liabilit/i.test(hdrText) && !/assets/i.test(hdrText) ? 'liab' : 'assets';
    } else if (!cols.size && first === 0 && prev && totals.length) {
      ({ ends, scale, ccy, side, sid } = prev); positional = true;
    } else { prev = null; continue; }
    if (!scale) { prev = null; continue; } // a balance sheet whose unit the document does not give is not used
    // a summary of lumps ('Current Liabilities', 'Non-Current Liabilities': SK hynix's selected data) is a date's statement
    // only while no table with its rows (3 or more read) comes
    const detail = { assets: kinds0.filter((k) => ['cash', 'invest', 'plain'].includes(k)).length, liab: kinds0.filter((k) => ['debt', 'lease', 'nondebt'].includes(k)).length };
    let heading = '', cur = side === 'assets';
    if (!positional) for (const r of hdr) { const l = r.map((c) => c.t).find(Boolean) ?? ''; if (/^current assets\b/i.test(l)) cur = true; else if (/^(non-?current|long[- ]term) assets\b/i.test(l)) cur = false; }
    for (const r of tb.rows.slice(first)) {
      const { label, vals } = rowValues(r);
      if (/liabilit/i.test(label) && !/assets/i.test(label)) { if (side === 'assets') cur = true; side = 'liab'; }
      if (!vals.length) {
        if (label) { heading = label; if (/^current (assets|liabilities)/i.test(label)) cur = true; else if (/non-?current|long[- ]term (assets|liabilities)/i.test(label)) cur = false; }
        continue;
      }
      const kind = bsKind(label, heading, side) ?? (finDebt && side === 'liab' && /^(current |non-?current )?financial liabilities$/i.test(clean(label)) ? 'debt' : null);
      // (a section line carrying its subtotal: SK hynix's 'Current Assets 195,941,926' then 'Non-Current Assets ...')
      if (/^\W*current (assets|liabilities)$/i.test(label)) cur = true; else if (/^\W*(non-?current|long[- ]term) (assets|liabilities)$/i.test(label)) cur = false;
      if (kind === 'tca' || kind === 'tcl') cur = false;
      if (kind === 'ta') { side = 'liab'; cur = true; }
      if (!kind) continue;
      const group = ASSET_KINDS.has(kind) ? 'assets' : LIAB_KINDS.has(kind) ? 'liab' : null;
      const inOrder = (xs) => (xs.length === ends.length ? xs.map((v, i) => [v, ends[i]]) : []);
      const vs = positional ? inOrder(vals) : shifted ? inOrder(vals.length === ends.length + 1 && NOTE_NO.test(vals[0].raw) ? vals.slice(1) : vals) : vals.map((v) => [v, cols.get(v.c0)]).filter(([, e]) => e);
      for (const [v, end] of vs) {
        const o = (out[end] ??= { rows: [], ccy, scale });
        o.ccy ??= ccy;
        if (group) {
          const k = `${end}|${group}`;
          // (POST-HOC 2026-12-06, sixth round) a table with the statement's grand total ('Total liabilities', 'Total assets') takes the date
          // from one without it: a ride-hailing company's MD&A debt table ('Total current liabilities' of its convertible notes and bank
          // loans, 1,766) came first in its interim report, once its '<td />' cells were read, before the statement's 'Loans and borrowings' 2,033
          const grand = totals.some((t) => t === 'tl' || t === 'tle' || t === 'ta');
          if (detail[group] >= 3 && (!lock.has(k) || (grand && !lockGrand.get(k) && lock.get(k) !== sid))) { lock.set(k, sid); lockGrand.set(k, grand); o.rows = o.rows.filter((x) => x.sid === sid || !(group === 'assets' ? ASSET_KINDS : LIAB_KINDS).has(x.kind)); }
          if (!lock.has(k)) soft.set(k, soft.get(k) ?? sid);
          if ((lock.get(k) ?? soft.get(k)) !== sid) continue;
        }
        if (!group && o.rows.some((x) => x.kind === kind)) continue; // equity and the grand total: the first one found
        o.rows.push({ kind, label, value: +(v.v * scale).toPrecision(15), raw: v.raw, scale, header: positional ? `(continued) ${end}` : shifted ? `(figures in order of the dates) ${end}` : over(v).join(' '), table: tb.n, sid, cur: kind === 'tca' || kind === 'tcl' ? true : cur });
      }
    }
    prev = { ends, scale, ccy, side, sid };
  }
  return out;
}

const LOAN_BOOK = /^(loans?|loans and advances|advances) (receivable|to customers|to clients)\b|^(consumer|customer|personal|sme|mortgage|margin|credit card) (loans?|receivables)\b|^loans and advances\b|^financ(e|ing) receivables?\b|^credit card receivables?\b|^loans?,? net\b/i;
// One date's balance sheet -> the figures the screen uses (in the reporting currency), or null without liabilities.
export function readBalance(bs) {
  if (!bs) return null;
  const rows = bs.rows, sum = (k, f = () => true) => rows.filter((x) => x.kind === k && f(x)).reduce((s, x) => s + x.value, 0);
  const one = (k) => rows.find((x) => x.kind === k)?.value ?? null;
  const liab = rows.filter((x) => LIAB_KINDS.has(x.kind));
  let tl = one('tl'), tlFrom = 'Total liabilities';
  if (tl == null && one('tcl') != null && one('tncl') != null) { tl = one('tcl') + one('tncl'); tlFrom = 'current + non-current liabilities'; }
  const eqp = one('eqp'), eq = one('eq');
  if (tl == null && one('tle') != null && eq != null) { tl = one('tle') - eq; tlFrom = 'total liabilities and equity - total equity'; }
  if (tl == null) return null;
  // a negative borrowing or lease row, or no liabilities at all, is a misread table (a column of changes, a wrong date)
  if (!(tl > 0) || rows.some((x) => (x.kind === 'debt' || x.kind === 'lease') && x.value < 0)) return null;
  const debtRows = liab.filter((x) => x.kind === 'debt'), leaseRows = liab.filter((x) => x.kind === 'lease'), nondebt = liab.filter((x) => x.kind === 'nondebt');
  const debt = debtRows.reduce((s, x) => s + x.value, 0), leases = leaseRows.reduce((s, x) => s + x.value, 0);
  const high = tl - leases - nondebt.reduce((s, x) => s + x.value, 0);
  const tca = one('tca'), cash = one('cash');
  const investCur = sum('invest', (x) => x.cur === true), invest = sum('invest');
  // (POST-HOC 2026-12-02) short-term investments for the statements' cash: current, and not a row that holds prepayments or
  // other assets ('Deposits, prepayments and other assets'), which the screen's estimate keeps as possibly interest-bearing
  const sti = sum('invest', (x) => x.cur === true && !/prepa|other assets|receivable|advances|\bother\b.*\bfinancial assets\b/i.test(x.label)); // (nor 'Other current financial assets': a shoe maker's credit-card receivables and rent deposits, its note 4.2)
  const plainCur = sum('plain', (x) => x.cur === true);
  const unexplained = tca != null && cash != null ? Math.max(0, tca - cash - investCur - plainCur) : 0;
  const checks = {};
  if (one('tcl') != null && one('tncl') != null && one('tl') != null) checks.liabilities = Math.abs(one('tcl') + one('tncl') - one('tl')) <= bs.scale * 2 ? 'ok' : 'differs';
  if (one('tle') != null && one('tl') != null && (eq ?? eqp) != null) checks.balance = Math.abs(one('tl') + (eq ?? eqp) - one('tle')) <= bs.scale * 2 || (eq == null && one('tle') > one('tl') + eqp) ? 'ok' : 'differs';
  checks.debtWithin = debt <= high + bs.scale * 2 ? 'ok' : 'differs';
  // loans the company has lent (a lending book: POST-HOC 2026-12-01, see foreignInputs), not loans to related parties
  const loanRows = rows.filter((x) => x.kind === 'plain' && LOAN_BOOK.test(clean(x.label)) && !/related part|associate|joint venture|employee|director|shareholder/i.test(x.label));
  return { tl, tlFrom, debt, debtHigh: Math.max(debt, high), leases, bookEquity: eqp ?? eq ?? (one('tle') != null ? one('tle') - tl : null),
    cash, invest, investCur, sti, unexplained, interestBearing: cash != null ? cash + invest + unexplained : null, checks,
    ta: one('ta'), loans: loanRows.reduce((s, x) => s + x.value, 0), rows: { debt: debtRows, lease: leaseRows, loans: loanRows } };
}

// ---- the ADS ratio ----
// From the text: the 20-F cover's 12(b) titles, then the 6-K documents ('each ADS represents five common shares'). From
// the figures: EPS printed per share and per ADS in dollars ('NT$29.43 (US$4.60 per ADR unit)') at the quarter's average
// rate, accepted only within 3% of a whole number. Plain shares on the cover with no ADS named anywhere: 1.
export function epsAdsRatio(t, epsShare, usdPerUnit) {
  // the per-share figure printed beside it wins ('NT$6.13 (or US$0.384 per ADS)': ASE's basic EPS, not its diluted)
  const pair = /(\d+\.\d+)\s*\((?:or\s+)?US\$\s?(\d+\.\d+)\s*(?:per|for each)\s*(?:ADR unit|ADS|ADR)\b/i.exec(t);
  const m = pair ? [null, pair[2]] : /US\$\s?(\d+\.\d+)\s*(?:per|for each|\/)\s*(?:ADR unit|ADS|ADR|American Depositary Share)/i.exec(t);
  const eps = pair ? +pair[1] : epsShare;
  if (!m || !(eps > 0) || !(usdPerUnit > 0)) return null;
  const k = +m[1] / (eps * usdPerUnit), r = Math.round(k);
  return r >= 1 && Math.abs(k / r - 1) <= 0.03 ? r : null; // (TSMC's own rate against H.10's average: 0.02%)
}

// ---- the XBRL path ----
const FORM = { '6-K': '10-Q', '6-K/A': '10-Q/A', '20-F': '10-K', '20-F/A': '10-K/A', '40-F': '10-K', '40-F/A': '10-K/A' };
// the reporting currency: the currency unit most of the latest annual report's (20-F / 40-F) facts are in (Nebius moved
// from roubles to dollars: its older reports do not count); null without one
export function reportingCcy(cf) {
  const ns = [cf?.facts?.['us-gaap'], cf?.facts?.['ifrs-full']], n = {};
  let last = '';
  for (const g of ns) for (const t of Object.values(g ?? {})) for (const xs of Object.values(t.units ?? {})) for (const x of xs) if (/^(20|40)-F/.test(x.form) && x.filed > last) last = x.filed;
  for (const g of ns) for (const t of Object.values(g ?? {})) for (const [u, xs] of Object.entries(t.units ?? {}))
    if (/^[A-Z]{3}$/.test(u)) n[u] = (n[u] ?? 0) + xs.filter((x) => /^(20|40)-F/.test(x.form) && x.filed === last).length;
  return Object.entries(n).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
// companyfacts with 6-K/20-F/40-F facts under 10-Q/10-K names, the reporting currency in dollars (instants at the
// closing rate of their date, periods at their average rate; dollar facts of a non-dollar reporter, convenience
// translations, dropped; per-share amounts likewise converted). A fact whose rate is unknown is dropped.
export function asUsGaapUsd(cf, ccy, fx) {
  const facts = {};
  for (const [nsName, ns] of Object.entries(cf.facts ?? {})) {
    facts[nsName] = {};
    for (const [tag, t] of Object.entries(ns)) {
      const units = {};
      for (const [u, xs] of Object.entries(t.units ?? {})) {
        const [cur, per] = u.split('/');
        if (ccy !== 'USD' && cur === 'USD') continue;
        const conv = cur === ccy && ccy !== 'USD';
        const key = conv ? ['USD', per].filter(Boolean).join('/') : u;
        for (const x of xs) {
          const rate = !conv ? 1 : x.start ? fx.avg(ccy, x.start, x.end) : fx.close(ccy, x.end);
          if (rate == null) continue;
          (units[key] ??= []).push({ ...x, form: FORM[x.form] ?? x.form, val: x.val * rate });
        }
      }
      facts[nsName][tag] = { ...t, units };
    }
  }
  return { ...cf, facts };
}
const hasQuarterly6K = (cf, minEnd) => Object.values(cf?.facts?.['us-gaap'] ?? {}).some((t) => Object.values(t.units ?? {}).some((xs) => xs.some((x) => /^6-K/.test(x.form) && x.start && x.end >= minEnd && days(x.start, x.end) >= 80 && days(x.start, x.end) <= 100)));

// The balance sheet of the latest annual report (20-F / 40-F) in SEC's XBRL, for a 6-K that prints none (said with its
// date), in dollars at the closing rate of that date. US GAAP: engine/sec-facts.js debtAt, as for a US filer. IFRS: the
// borrowing tags of one reading (a total, or its current and non-current parts) as the debt, total liabilities less lease
// liabilities as the high reading. Null when there is none since `from`.
export function annualBalance(cf, ccy, fx, from) {
  const at = (ns, tag) => (ns?.[tag]?.units?.[ccy] ?? []).filter((x) => !x.start && /^(20|40)-F/.test(x.form));
  const gaap = cf?.facts?.['us-gaap'], ifrs = cf?.facts?.['ifrs-full'];
  const ends = [...at(gaap, 'Liabilities'), ...at(gaap, 'LiabilitiesAndStockholdersEquity'), ...at(ifrs, 'Liabilities')].map((x) => x.end).filter((e) => e >= from).sort();
  const D = ends.at(-1);
  if (!D) return null;
  const rate = fx.close(ccy, D);
  if (rate == null) return null;
  if (gaap?.Liabilities || gaap?.LiabilitiesAndStockholdersEquity) {
    const g = asUsGaapUsd(cf, ccy, fx).facts['us-gaap'], d = debtAt(g, D);
    const liab = instantAt(g, ['Liabilities'], D) ?? (instantAt(g, ['LiabilitiesAndStockholdersEquity'], D) != null && instantAt(g, ['StockholdersEquity'], D) != null ? instantAt(g, ['LiabilitiesAndStockholdersEquity'], D) - instantAt(g, ['StockholdersEquity'], D) : null);
    return { date: D, debt: d.debt, debtHigh: d.debtHigh, leases: d.parts.leases, upper: d.debt == null && liab != null ? Math.max(0, liab - d.parts.leases) : null,
      bookEquity: instantAt(g, ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'], D), source: 'annual report XBRL (us-gaap), engine/sec-facts.js debtAt' };
  }
  const v = (tag) => { const x = at(ifrs, tag).filter((y) => y.end === D).sort((a, b) => (a.filed < b.filed ? 1 : -1))[0]; return x ? x.val * rate : null; };
  const sum = (...t) => (t.some((x) => v(x) != null) ? t.reduce((a, x) => a + (v(x) ?? 0), 0) : null);
  const debt = Math.max(-1, ...[v('Borrowings'), sum('CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings', 'NoncurrentPortionOfNoncurrentBorrowings'), sum('ShorttermBorrowings', 'LongtermBorrowings')].filter((x) => x != null));
  const leases = v('LeaseLiabilities') ?? sum('CurrentLeaseLiabilities', 'NoncurrentLeaseLiabilities') ?? 0, liab = v('Liabilities');
  const high = liab != null ? Math.max(0, liab - leases) : null;
  return { date: D, debt: debt >= 0 ? debt : null, debtHigh: debt >= 0 && high > debt ? high : null, leases, upper: debt < 0 ? high : null,
    bookEquity: v('EquityAttributableToOwnersOfParent') ?? v('Equity'), source: 'annual report XBRL (ifrs-full): borrowings; total liabilities less lease liabilities' };
}

// ---- the annual path (POST-HOC 2026-12-07, plan N3) ----
// A filer of a half-year and an annual report only has, for months, its annual report as its latest statements (a June
// year end: from the 20-F in the autumn until the half-year report in spring). With no interim found, the fiscal year of
// the latest 20-F / 40-F is the period, from its XBRL, through the same engine over twelve months (secInputs' annual
// mode). Only while the year end is within 400 days, and only when no 6-K prints a balance sheet after it (that would be
// an interim we could not read). IFRS facts are read under the us-gaap names below; a tag not listed is not used (the
// interest then falls back to the engine's estimate, as for any company). First listed, first used. Revenue and interest
// are the year's; the debt test uses the year-end balance sheet against the average price of the year's last three months.
const IFRS_AS = [['Revenue', 'Revenues'], ['RevenueFromContractsWithCustomers', 'RevenueFromContractWithCustomerExcludingAssessedTax'],
  // interest alone (the cash-flow statement's adjustment is the interest income recognised in profit or loss)
  ['AdjustmentsForInterestIncome', 'InvestmentIncomeInterest'], ['InterestRevenueCalculatedUsingEffectiveInterestMethod', 'InterestIncomeOperating'],
  ['RevenueFromInterest', 'InterestIncomeOther'],
  // interest received, from the cash-flow statement: interest alone too, and small filers tag it more reliably (a miner's
  // 20-F tagged 9,786 as the adjustment beside 1,880,176 received); the engine takes the largest of the exact lines
  ['InterestReceivedClassifiedAsOperatingActivities', 'InterestIncomeDepositsWithFinancialInstitutions'], ['InterestReceivedClassifiedAsInvestingActivities', 'InterestIncomeSecuritiesTaxable'],
  // interest with other finance income (currency and fair-value gains): an upper bound only
  ['FinanceIncome', 'InterestAndOtherIncome'],
  ['ProfitLossAttributableToOwnersOfParent', 'NetIncomeLoss'], ['ProfitLoss', 'ProfitLoss'], ['BasicEarningsLossPerShare', 'EarningsPerShareBasic'],
  ['WeightedAverageShares', 'WeightedAverageNumberOfSharesOutstandingBasic'], ['NumberOfSharesOutstanding', 'CommonStockSharesOutstanding'],
  ['CashAndCashEquivalents', 'CashAndCashEquivalentsAtCarryingValue'], ['CurrentAssets', 'AssetsCurrent'],
  ['OtherCurrentFinancialAssets', 'ShortTermInvestments'], ['CurrentInvestments', 'MarketableSecuritiesCurrent'],
  ['TradeAndOtherCurrentReceivables', 'AccountsAndOtherReceivablesNetCurrent'], ['CurrentTradeReceivables', 'AccountsReceivableNetCurrent'],
  ['Inventories', 'InventoryNet'], ['CurrentInventories', 'InventoryNet'], ['CurrentPrepayments', 'PrepaidExpenseCurrent'], ['OtherCurrentAssets', 'OtherAssetsCurrent'],
  ['CurrentTaxAssetsCurrent', 'IncomeTaxesReceivable'], ['CurrentContractAssets', 'ContractWithCustomerAssetNetCurrent'],
  ['Liabilities', 'Liabilities'], ['EquityAttributableToOwnersOfParent', 'StockholdersEquity'], ['Equity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest']];
// (RevenueFromInterest is interest, read as such above: not a revenue line the engine cannot read)
const INTEREST_NAMES = new Set(['RevenueFromInterest']);
export function ifrsAsUsGaap(cf) {
  const ifrs = cf.facts?.['ifrs-full'] ?? {}, g = {};
  for (const [a, b] of IFRS_AS) if (ifrs[a] && !g[b]) g[b] = a !== 'AdjustmentsForInterestIncome' ? ifrs[a]
    : { ...ifrs[a], units: Object.fromEntries(Object.entries(ifrs[a].units ?? {}).map(([u, xs]) => [u, xs.map((x) => ({ ...x, val: Math.abs(x.val) }))])) }; // (tagged with either sign)
  return { ...cf, facts: { ...cf.facts, 'us-gaap': g } };
}
function annualInputs(cik, sub, cf, { fx, avgYield, today, annualFacts, annualRevenueFree, read }, base, adsOf, interim) {
  const A = annualOf(sub), D = A?.report;
  if (!D || D < addDays(today, -400) || interim.some((e) => e > D)) return null;
  const raw = annualFacts ? annualFacts(cik, cf, sub) : cf;
  if (!raw?.facts) return null;
  const ccy = reportingCcy(raw);
  if (!ccy || (ccy !== 'USD' && !H10[ccy])) return null;
  const isIfrs = !Object.keys(raw.facts['us-gaap'] ?? {}).length, us = asUsGaapUsd(isIfrs ? ifrsAsUsGaap(raw) : raw, ccy, fx);
  const yearFact = (x) => x.end === D && x.start && days(x.start, x.end) >= 350 && days(x.start, x.end) <= 380 && x.val !== 0;
  const hasRevenueLike = Object.values(raw.facts).some((ns) => Object.entries(ns).some(([name, t]) => revenueLike(name) && !INTEREST_NAMES.has(name) && Object.values(t.units ?? {}).some((xs) => xs.some(yearFact))));
  // a revenue line the list cannot read: two readers' hand read of the fiscal year's revenue (in the reporting currency), of that year only
  const rr = read?.revenue, rate = ccy === 'USD' ? 1 : rr ? fx.avg(ccy, rr.start, rr.end) : null;
  const revenueRead = rr?.v >= 0 && rr.end === D && days(rr.start, rr.end) >= 350 && days(rr.start, rr.end) <= 380 && rate != null ? { ...rr, v: rr.v * rate, form: '10-K', filed: A.filed } : null;
  const opts = { minEnd: D, annual: true, noRevenue: hasRevenueLike || revenueRead ? null : D, revenueRead };
  const p = secInputs(us, { ...opts, yieldPct: 0 }).period;
  if (p?.end !== D) return null;
  // review 2026-12-07 (POST-HOC): revenue under the company's own tag, or only in dimensioned contexts, read as "no
  // revenue" and failed R3 on any exact interest. A year on revenue 0 now needs the scan of the report's own XBRL that
  // the US path uses (sec-lib.js revenueFree, through the context's annualRevenueFree); else no annual verdict
  if (opts.noRevenue && !annualRevenueFree?.(cik, sub, D)) return { ...base, foreignError: "the annual report's XBRL does not confirm a year without revenue (a revenue-like fact in it, no net result line, or it did not load)" };
  const local = ccy === 'USD' ? null : fx.rate(ccy, p.end), yUs = avgYield(p.start, p.end), y = local != null && yUs != null ? Math.max(yUs, local) : ccy === 'USD' ? yUs : null;
  const r = secInputs(us, { ...opts, yieldPct: y, sic: sub?.sic });
  const { k, src: kSource, error: adsError } = adsOf();
  if (adsError) return { ...base, foreignError: adsError }; // POST-HOC 2026-12-08 (C1)
  const rates = ccy === 'USD' ? null : { bs: { date: D, usdPer: fx.close(ccy, D) }, flow: { start: p.start, end: D, usdPer: fx.avg(ccy, p.start, D) } };
  // period.start is where every reader of a period takes the price average from (the page, the funds, the saved
  // averages): for a fiscal year it is the first day of the year's last three months, so the market value is averaged
  // over the quarter that ends at the balance sheet, as for every other stock; yearStart is the year's own first day
  const q0 = new Date(Date.parse(D)); q0.setUTCDate(1); q0.setUTCMonth(q0.getUTCMonth() - 2);
  const out = { ...base, yieldPct: y, ...r, period: { ...r.period, start: q0.toISOString().slice(0, 10), yearStart: p.start, form: A.form, filed: A.filed, months: 12, annual: true, accession: A.accession },
    fx: { path: '20-F XBRL', ccy, ads: k, ...(rates ? { ...rates, src: `FRED ${H10[ccy]}` } : {}) },
    ...(k !== 1 ? { shares: k ? r.shares / k : null, sharesMV: k && r.sharesMV ? r.sharesMV / k : null } : {}),
    foreign: { path: 'annual report XBRL', ccy, adsRatio: k, adsSource: kSource, months: 12, fx: rates, ...(local != null ? { localRate: local } : {}) } };
  // IFRS: the borrowings as for a 6-K that prints no balance sheet (annualBalance)
  const B = isIfrs ? annualBalance(raw, ccy, fx, D) : null;
  if (B?.date === D) Object.assign(out, { debt: B.debt, debtHigh: B.debtHigh, debtParts: { borrowings: B.debt, leases: B.leases }, debtUpperBound: B.upper, bookEquity: B.bookEquity ?? out.bookEquity });
  if (out.estimate && ccy !== 'USD' && local == null) Object.assign(out, { illicit: null, illicitEstimated: false, estimate: null, foreign: { ...out.foreign, noEstimate: `no 3-month rate for ${ccy} on FRED` } });
  return out;
}

// The latest annual report (20-F / 40-F) in the submissions: { form, accession, filed, report } or null
export const annualOf = (sub) => { const r = sub?.filings?.recent ?? {}; const i = (r.form ?? []).findIndex((f) => /^(20-F|40-F)$/.test(f)); return i < 0 ? null : { form: r.form[i], accession: r.accessionNumber[i], filed: r.filingDate[i], report: r.reportDate[i] }; };

// The ADS ratio (ordinary shares per US-listed security): the cover of the latest annual report (its XBRL viewer page
// R1), else `more` ([ratio, source, an ADS named?]: the 6-K text, the EPS printed per share and per ADS), else the latest
// 8-A12B (the registration of the US security: SK hynix's 'each representing one-tenth of a common share'); plain shares
// on the cover with no ADS named anywhere: 1. Returns (more = []) => { k, src } (k null: unknown).
// POST-HOC 2026-12-01 (second round; 11 ADSs had no ratio although their 20-F states it): after `more`, the annual
// report's own document (foreign.js adsFromAnnual: the Section 12(b) table of its cover, else every present-tense
// statement of the ratio, all agreeing; the quote kept in `src`), before the 8-A12B. A company with no annual report yet
// (listed this year) whose latest 8-A12B registers ordinary or common shares and names no depositary share: 1 (Bending
// Spoons' 'Title of each class to be so registered: Ordinary shares, no par value'). The annual report's document is read
// also where the cover names no ADS, before 'plain shares: 1'.
// POST-HOC 2026-12-08 (C1): a document asked for here that does not load is an error for the company ({ k: null, error }),
// never a reading, as for the 6-K folders (review 2026-12-07). With the cover and the annual report's document both
// failing, the answer had been 'cover: shares, no ADS named', ratio 1: the answer of a cover that really names no ADS.
// A document listed in the submissions (the annual report's, the 8-A12B) that does not load stops the reading there.
// A cover that does not load is a failed fetch when the filing's index lists R1.htm or does not load itself; a filing
// without rendered XBRL pages has no R1.htm at all, and is read as before. A ratio read before the lost document stands.
export function adsFor(cik, sub, get, today = new Date().toISOString().slice(0, 10)) {
  const annual = annualOf(sub), rec = sub?.filings?.recent ?? {};
  const cover = annual ? get(`https://www.sec.gov/Archives/edgar/data/${+cik}/${annual.accession.replace(/-/g, '')}/R1.htm`, false) : null;
  const coverText = cover ? text(cover) : '';
  const coverRatio = adsRatio(coverText), coverAds = /depositary|\bADSs?\b|\bADRs?\b/i.test(coverText);
  const annualDoc = () => {
    const i = annual ? (rec.accessionNumber ?? []).indexOf(annual.accession) : -1;
    if (i < 0 || !rec.primaryDocument?.[i]) return null;
    const h = get(`https://www.sec.gov/Archives/edgar/data/${+cik}/${annual.accession.replace(/-/g, '')}/${rec.primaryDocument[i]}`, false);
    return h ? adsFromAnnual(text(h)) : { lost: true };
  };
  const lost = (what) => ({ k: null, src: 'unknown', error: `${what} did not load: the ADS ratio is not read without it` });
  const eightA = () => {
    // ponytail: only an 8-A12B of the last three years (an older one may predate a ratio change: Daqo's of 2010 read 6)
    const i = (rec.form ?? []).findIndex((f, j) => f === '8-A12B' && rec.filingDate[j] >= addDays(today, -3 * 365));
    const h = i < 0 ? null : get(`https://www.sec.gov/Archives/edgar/data/${+cik}/${rec.accessionNumber[i].replace(/-/g, '')}/${rec.primaryDocument[i]}`, false);
    const t = h ? text(h) : '';
    return { lost: i >= 0 && !h, k: adsRatio(t), plain: !!t && !/depositary|\bADSs?\b|\bADRs?\b/i.test(t) && /registered[\s\S]{0,200}\b(ordinary|common) shares\b/i.test(t) };
  };
  return (more = []) => {
    for (const [k, src] of [[coverRatio, 'cover R1'], ...more]) if (k > 0) return { k, src };
    const a = annualDoc(); // (also where the cover names no ADS: a cover without the 12(b) titles says nothing either way)
    if (a?.lost) return lost(`the annual report's document (${annual.accession})`);
    if (a) return { k: a.k, src: a.quote };
    const e = eightA();
    if (e.lost) return lost('the latest 8-A12B');
    if (e.k) return { k: e.k, src: 'latest 8-A12B' };
    if (!annual && e.plain && !more.some(([, , n]) => n)) return { k: 1, src: 'latest 8-A12B: ordinary shares registered, no depositary share named (no annual report yet)' };
    if (annual && !cover && !more.some(([, , n]) => n)) {
      const idx = get(`https://www.sec.gov/Archives/edgar/data/${+cik}/${annual.accession.replace(/-/g, '')}/index.json`);
      if (!idx || (idx.directory?.item ?? []).some((x) => x.name === 'R1.htm')) return lost(`the annual report's cover (${annual.accession}, R1.htm)`);
    }
    return annual && !coverAds && !more.some(([, , n]) => n) ? { k: 1, src: 'cover: shares, no ADS named' } : { k: null, src: 'unknown' };
  };
}

// a credit or lending business named beside the revenue ('Monee revenue and operating income are primarily attributed to
// the consumer and SME credit business')
const LENDING_TEXT = /revenues?\b[^.]{0,200}\b(?:credit|lending|loan) (?:business|segment|operations)\b|\b(?:credit|lending|loan) (?:business|segment)\b[^.]{0,200}\brevenues?\b/i;

// ---- one company ----
// the unit (1, 1e3, 1e6, 1e9) at which a hand-read revenue {start, end, v} equals a document's own revenue figure, printed
// without a unit, for the same period (snapped end, same length): null when none does
export function unitFromRead(noUnit, rv) {
  if (!(rv?.v > 0) || !rv.end) return null;
  const months = rv.start ? (days(rv.start, rv.end) > 120 ? 6 : 3) : null;
  for (const f of noUnit ?? []) {
    if (f.concept !== 'revenue' || !(f.value > 0) || snap(f.end) !== snap(rv.end) || (months && f.months !== months)) continue;
    const k = [1, 1e3, 1e6, 1e9].find((u) => Math.abs(f.value * u - rv.v) <= 1e-9 * rv.v);
    if (k) return k;
  }
  return null;
}
// ctx: {get (sec-lib getter, archive-cached), fx (fxRates), avgYield (sec-lib yieldAverager), today}. sub, cf: the
// company's submissions and companyfacts (inputsFor already fetched them). Returns the inputs, or {foreignError} with the
// reason the path could not judge the company.
export function foreignInputs(cik, sub, cf, { get, fx, avgYield, today = new Date().toISOString().slice(0, 10), since = null, read = null, annualFacts = null, annualRevenueFree = null }) {
  const minEnd = addDays(today, -200);
  const fye = +String(sub?.fiscalYearEnd ?? '1231').slice(0, 2) || 12;
  const base = { cik, sic: sub?.sic ?? null, sicDescription: sub?.sicDescription ?? null, name: sub?.name ?? cf?.entityName ?? null };
  const cfCcy = reportingCcy(cf);
  const adsOf = adsFor(cik, sub, get, today);

  // XBRL path
  if (cf && hasQuarterly6K(cf, minEnd)) {
    const ccy = cfCcy;
    if (ccy !== 'USD' && !H10[ccy]) return { ...base, foreignError: `reports in ${ccy}, which FRED's H.10 does not quote` };
    const us = asUsGaapUsd(cf, ccy, fx);
    const probe = secInputs(us, { yieldPct: 0, minEnd });
    if (probe.period) {
      const p = probe.period, local = ccy === 'USD' ? null : fx.rate(ccy, p.end);
      const yUs = avgYield(p.start, p.end), y = local != null && yUs != null ? Math.max(yUs, local) : ccy === 'USD' ? yUs : null;
      const r = secInputs(us, { yieldPct: y, minEnd, sic: sub?.sic });
      const { k, src: kSource, error: adsError } = adsOf();
      if (adsError) return { ...base, foreignError: adsError }; // POST-HOC 2026-12-08 (C1)
      const formOf = (f) => Object.entries(FORM).find(([, v]) => v === f)?.[0] ?? f;
      const out = { ...base, yieldPct: y, ...r, period: { ...r.period, form: formOf(r.period.form) },
        fx: { path: '6-K XBRL', ccy, ads: k, ...(ccy === 'USD' ? {} : { bs: { date: p.end, usdPer: fx.close(ccy, p.end) }, flow: { start: p.start, end: p.end, usdPer: fx.avg(ccy, p.start, p.end) }, src: `FRED ${H10[ccy]}` }) },
        ...(k !== 1 ? { shares: k ? r.shares / k : null, sharesMV: k && r.sharesMV ? r.sharesMV / k : null } : {}),
        foreign: { path: '6-K XBRL (companyfacts)', ccy, adsRatio: k, adsSource: kSource,
          fx: ccy === 'USD' ? null : { bs: { date: p.end, usdPer: fx.close(ccy, p.end) }, flow: { start: p.start, end: p.end, usdPer: fx.avg(ccy, p.start, p.end) } },
          ...(local != null ? { localRate: local } : {}) } };
      // an estimate on a currency without a rate on FRED: the interest stays unknown (see the header)
      if (out.estimate && ccy !== 'USD' && local == null) Object.assign(out, { illicit: null, illicitEstimated: false, estimate: null, foreign: { ...out.foreign, noEstimate: `no 3-month rate for ${ccy} on FRED` } });
      return out;
    }
  }

  // HTML path
  const r = sub?.filings?.recent ?? {};
  // 6-Ks of the last 200 days, newest first, of 60 KB or more (a results exhibit with its tables), up
  // to 25. Once one holds a period's revenue and its balance sheet, the filings of the 120 days before it are read too
  // (the previous quarter: the cumulative check, the A8 opening balance) and the scan stops there.
  // ponytail: a results 6-K under 60 KB is missed; lower the floor if a company's releases are smaller.
  const picks = (r.form ?? []).map((f, i) => i).filter((i) => /^6-K/.test(r.form[i]) && r.filingDate[i] >= (since ?? minEnd) && r.size[i] >= 60e3).slice(0, 25);
  const docs = [];
  // (POST-HOC 2026-12-07) every interim period end or balance-sheet date the 6-Ks print, used or not (a figure with no
  // unit stated too): one after the annual report's year end means an interim exists, so the annual path stays out
  const interim = [];
  const annual = () => annualInputs(cik, sub, cf, { fx, avgYield, today, annualFacts, annualRevenueFree, read }, base, adsOf, interim);
  let adsText = null, epsAdsText = '', stopAt = null, anchored = false;
  for (const i of picks) {
    if (stopAt && r.filingDate[i] < stopAt) break;
    const dir = `https://www.sec.gov/Archives/edgar/data/${+cik}/${r.accessionNumber[i].replace(/-/g, '')}/`;
    // review 2026-12-07 (POST-HOC): a 6-K listed in the submissions has an index and the exhibits it lists, so one that
    // does not load is a failed fetch, never "no documents" (the company was judged, with no mark, on an older quarter
    // or on the annual report: a fail could turn into a pass)
    const idx = get(`${dir}index.json`);
    if (!idx) return { ...base, foreignError: `a 6-K folder did not load (${r.accessionNumber[i]}): not judged on older statements` };
    for (const it of idx.directory?.item ?? []) {
      if (!/\.htm$/i.test(it.name) || /index|^R\d+\.htm$/i.test(it.name) || +it.size > 12e6) continue;
      const html = get(dir + it.name, false);
      if (!html) return { ...base, foreignError: `a 6-K exhibit did not load (${r.accessionNumber[i]}, ${it.name}): not judged on older statements` };
      const head = text(html.slice(0, 20000));
      if (/standalone|parent company only/i.test(head)) continue;
      const ccy = cfCcy ?? statedCcy(head);
      const { facts, noUnit } = extract(html, { ccy, fyeMonth: fye });
      // POST-HOC 2026-12-07 (plan N3): statements that state no unit in their text (titles printed as images) take the unit at which two readers' hand read of the period's revenue equals the
      // document's own revenue figure for that period (1, a thousand, a million or a billion); none otherwise
      const k = unitFromRead(noUnit, read?.revenue);
      if (k) anchored = true;
      if (k) for (const f of noUnit) if (!facts.some((x) => x.concept === f.concept && x.months === f.months && x.end === f.end))
        facts.push({ ...f, value: +(f.value * k).toPrecision(15), scale: k, label: `${f.label} (no unit stated: x${k}, at which the hand-read revenue equals its figure)` });
      const bs = balanceSheets(html, { unit: k });
      for (const e of [...[...facts, ...(noUnit ?? [])].filter((f) => f.months === 3 || f.months === 6).map((f) => f.end), ...Object.keys(bs)]) if (e <= r.filingDate[i]) interim.push(e);
      if (!facts.length && !Object.keys(bs).length) continue;
      const t = text(html);
      adsText ??= adsRatio(t);
      if (/per (ADR unit|ADS|ADR)\b/i.test(t)) epsAdsText ||= t.match(/.{0,300}per (ADR unit|ADS|ADR)\b.{0,50}/i)?.[0] ?? '';
      // (a period ending after the document was filed is a misread column: a year-only header taken for a full year)
      const filed = r.filingDate[i];
      for (const e of Object.keys(bs)) if (e > filed) delete bs[e];
      docs.push({ doc: dir + it.name, accession: r.accessionNumber[i], filed, facts: facts.filter((f) => f.end <= filed), bs, ccy: statedCcy(t.slice(0, 200000)), lending: LENDING_TEXT.exec(t)?.[0] ?? null });
      const d = docs.at(-1);
      if (!stopAt && d.facts.some((f) => f.concept === 'revenue' && (f.months === 3 || f.months === 6) && f.end >= minEnd && Object.keys(d.bs).some((e) => snap(e) === snap(f.end)))) stopAt = addDays(filed, -120);
    }
  }
  if (!docs.length) return annual() ?? { ...base, foreignError: 'no 6-K results exhibit with statements in the last 200 days' };
  const merged = merge(docs), qs = quarterly(merged);
  // the latest period with revenue: a quarter, else a half year (never cut into quarters)
  const revQ = qs.filter((x) => x.concept === 'revenue' && x.end >= minEnd).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
  const revH = merged.filter((x) => x.concept === 'revenue' && x.months === 6 && x.end >= minEnd).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
  let rev = revQ && (!revH || revQ.end >= revH.end) ? revQ : revH ? { ...revH, half: true } : null;
  // POST-HOC 2026-12-07 (plan N3): no revenue line at all (a pre-revenue company): two readers' hand read of 0 for a quarter
  // (or half year) whose balance sheet a 6-K prints gives that period, on revenue 0. The same day, the owner's decision: a
  // statement with revenue lines but no total line is judged on its total revenue, the two readers' hand read of the sum
  const hr0 = read?.revenue;
  if (!rev && hr0?.v >= 0 && hr0.end >= minEnd) {
    const E0 = snap(hr0.end), m0 = days(hr0.start, hr0.end) > 120 ? 6 : 3, prints = (d) => Object.keys(d.bs).some((e) => snap(e) === E0);
    // (the filing the readers read, when it prints that balance sheet: a later 6-K may print another one at that date, e.g. a pro forma)
    const d0 = docs.find((d) => d.accession === read.acc && prints(d)) ?? docs.find(prints);
    if (d0) rev = { value: hr0.v, end: E0, endReported: hr0.end, months: m0, half: m0 === 6, doc: d0.doc, filed: d0.filed, noLine: true };
  }
  if (!rev) return annual() ?? { ...base, foreignError: 'no quarterly or half-year revenue in the 6-K exhibits of the last 200 days' };
  // (a unit settled by a read of another period than the one used is not used: the read must be of the period judged)
  if (anchored && snap(read.revenue.end) !== snap(rev.end)) return { ...base, foreignError: `the unit of a 6-K is settled by a hand read of ${read.revenue.end}, not of the latest period ${rev.end}` };
  // (a 0 is used only when two readers' hand read says 0 for this quarter: a pre-revenue company, POST-HOC 2026-12-07)
  const zeroRead = rev.value === 0 && read?.revenue?.v === 0 && (snap(read.revenue.end) === rev.end || read.revenue.end === rev.endReported);
  if (!(rev.value > 0) && !zeroRead) return { ...base, foreignError: `the quarter's revenue reads ${rev.value}${rev.derived ? ` (${rev.derived})` : ''}: not used` };
  const months = rev.half ? 6 : 3, E = rev.end; // E: the snapped end; rev.endReported: the company's own date
  const endReported = rev.endReported ?? merged.find((x) => x.concept === 'revenue' && x.end === E)?.endReported ?? E;
  // the balance sheet at the period's end: the finest-unit document, the latest among equals
  const bsDocs = docs.filter((d) => Object.keys(d.bs).some((e) => snap(e) === E)).map((d) => { const e = Object.keys(d.bs).find((x) => snap(x) === E); return { d, e, b: readBalance(d.bs[e]) }; }).filter((x) => x.b);
  bsDocs.sort((a, b) => a.d.bs[a.e].scale - b.d.bs[b.e].scale || (b.d.filed > a.d.filed ? 1 : b.d.filed < a.d.filed ? -1 : 0));
  const B = bsDocs[0];
  // the currency: the annual XBRL's; without one (a first year: SK hynix), the one the balance sheet states
  const bsCcy = B?.d.bs[B.e].ccy ?? null;
  // POST-HOC 2026-12-07 (plan N3): two readers' read of the quarter's revenue in a currency settles a currency no statement
  // states (a software company's '$' statements, whose document's one '€' in a share capital note made them euros), or
  // interim statements stated in another currency than the last annual report's (a miner's US dollars after its Canadian-
  // dollar 40-F); only when the read equals the figure the parser found, and never against the statement's own currency
  const rv = read?.revenue, readCcy = rv?.ccy && (snap(rv.end) === E || rv.end === endReported) && (rev.value > 0 ? Math.abs(rv.v / rev.value - 1) <= 0.001 : rv.v === 0 && rev.value === 0) ? rv.ccy : null;
  const ccy = readCcy && (bsCcy ? readCcy === bsCcy : !cfCcy) ? readCcy : cfCcy ?? bsCcy ?? docs.find((d) => d.doc === rev.doc)?.ccy;
  if (!ccy) return { ...base, foreignError: 'reporting currency not found' };
  if (bsCcy && bsCcy !== ccy) return { ...base, foreignError: `the balance sheet states ${bsCcy}, the annual XBRL ${ccy}` };
  if (ccy !== 'USD' && !H10[ccy]) return { ...base, foreignError: `reports in ${ccy}, which FRED's H.10 does not quote` };
  const start = lastOfMonth(endReported) ? (() => { const d = new Date(`${endReported}T00:00:00Z`); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - months + 1); return d.toISOString().slice(0, 10); })() : addDays(endReported, -(months === 3 ? 91 : 182) + 1);
  const at = (c, m = months) => (m === 3 ? qs.find((x) => x.concept === c && x.end === E) : merged.find((x) => x.concept === c && x.months === m && x.end === E));
  // checks: the quarter's revenue printed by every document alike, and equal to the cumulative figures' difference
  const checks = {};
  const mRev = merged.find((x) => x.concept === 'revenue' && x.months === months && x.end === E);
  checks.revenueSources = rev.noLine ? (rev.value === 0 ? "no revenue line printed: two readers' hand read of 0" : `no total revenue line printed: two readers' hand read of ${rev.value}`) : mRev ? (mRev.disagree.length ? `differs: ${mRev.disagree.map((d) => d.value).join(', ')}` : `ok (${mRev.sources} printing it)`) : 'derived';
  if (months === 3) {
    const cum = merged.filter((x) => x.concept === 'revenue' && x.months > 3 && x.end === E).sort((a, b) => a.months - b.months)[0];
    const prevEnd = cum && merged.find((x) => x.concept === 'revenue' && x.months === cum.months - 3 && Math.abs(days(x.end, addDays(E, -91))) <= 12);
    checks.revenueVsCumulative = cum && prevEnd && mRev ? (Math.abs(cum.value - prevEnd.value - mRev.value) <= 0.5001 * (cum.scale + prevEnd.scale + mRev.scale) ? `ok (${cum.months}M - ${prevEnd.months}M)` : `differs: ${cum.months}M - ${prevEnd.months}M = ${cum.value - prevEnd.value}`) : 'no cumulative pair';
    const ni = merged.find((x) => /^net_income/.test(x.concept) && x.months === 3 && x.end === E), niCum = ni && merged.find((x) => x.concept === ni.concept && x.months > 3 && x.end === E);
    const niPrev = niCum && merged.find((x) => x.concept === ni.concept && x.months === niCum.months - 3 && Math.abs(days(x.end, addDays(E, -91))) <= 12);
    checks.netIncomeVsCumulative = ni && niCum && niPrev ? (Math.abs(niCum.value - niPrev.value - ni.value) <= 0.5001 * (ni.scale + niCum.scale + niPrev.scale) ? 'ok' : `differs: ${niCum.value - niPrev.value} vs ${ni.value}`) : 'no cumulative pair';
  }
  // POST-HOC 2026-12-07 (plan N3): a failed check is settled by the quarter's revenue read by hand by two readers
  // (data/shariah/filing-reads.json, in the reporting currency) when the read equals a figure the reader itself found
  // (a document's printed quarter, or the cumulative difference); any other read leaves the error
  let settled = null;
  if (/^differs/.test(checks.revenueSources) || /^differs/.test(checks.revenueVsCumulative ?? '')) {
    const hr = read?.revenue, cum = months === 3 ? merged.filter((x) => x.concept === 'revenue' && x.months > 3 && x.end === E).sort((a, b) => a.months - b.months)[0] : null;
    const prevEnd = cum && merged.find((x) => x.concept === 'revenue' && x.months === cum.months - 3 && Math.abs(days(x.end, addDays(E, -91))) <= 12);
    const found = [rev, mRev, ...(mRev?.disagree ?? []), ...(cum && prevEnd ? [{ value: cum.value - prevEnd.value, scale: Math.max(cum.scale, prevEnd.scale) }] : [])].filter((x) => x?.value != null);
    const hit = hr && hr.v > 0 && (snap(hr.end) === E || hr.end === endReported) && found.find((x) => Math.abs(x.value - hr.v) <= 0.5001 * (x.scale ?? 1));
    if (!hit) return { ...base, foreignError: `revenue check failed: ${checks.revenueSources}; ${checks.revenueVsCumulative}`, foreign: { checks } };
    settled = hr;
    checks.revenueRead = `settled by a hand read: ${hr.v} (${hr.where})`;
  }
  const revValue = settled ? settled.v : rev.value;
  const fxFlow = fx.avg(ccy, start, endReported), fxBs = fx.close(ccy, endReported);
  if (fxFlow == null || fxBs == null) return { ...base, foreignError: `no ${ccy} rate on FRED for ${start} to ${endReported}` };
  // interest: a line some document prints in its income statement or its notes, never in a cash-flow statement (where
  // interest income is an adjustment: a table that also holds operating cash flow or capital expenditure)
  const CF = new Set(['ocf', 'capex', 'capex_all', 'capex_software', 'capex_intangible']); // (the capex lines of POST-HOC 2026-12-06 too)
  const inPL = (f) => f && docs.some((d) => d.facts.some((y) => y.concept === f.concept && snap(y.end) === f.end && (f.derived ? y.months > 3 : y.months === f.months)
    && !d.facts.some((z) => z.table === y.table && CF.has(z.concept))));
  const pick = (c) => { const f = at(c); return inPL(f) && f.value >= 0 ? f : null; };
  const exact = pick('interest_income'), upper = pick('finance_income'), net = at('interest_net');
  let illicit = exact?.value ?? null, illicitEstimated = false, illicitOpen = false, illicitTag = exact ? `6-K: ${exact.label ?? 'interest income'}` : null, estimate = null;
  if (upper && !(exact && revValue > 0 && exact.value / revValue > 0.05) && upper.value > (exact?.value ?? -Infinity)) { illicit = upper.value; illicitEstimated = true; illicitTag = `6-K: ${upper.label} (may hold more than interest)`; }
  if (illicit == null && inPL(net) && net.value > 0) { illicit = net.value; illicitOpen = true; illicitTag = `6-K: ${net.label} (net: a floor)`; }
  // A8 for a company that prints no interest line: the interest-bearing balances at the start and the end of the period
  const yUs = avgYield(start, endReported), local = ccy === 'USD' ? null : fx.rate(ccy, endReported);
  const yieldPct = ccy === 'USD' ? yUs : local != null && yUs != null ? Math.max(yUs, local) : null;
  let noEstimate = null;
  if (illicit == null) {
    const prevBs = docs.flatMap((d) => Object.entries(d.bs).filter(([e]) => Math.abs(days(snap(e), addDays(E, -(months === 3 ? 91 : 182)))) <= 12).map(([, b]) => readBalance(b))).find((b) => b?.interestBearing != null);
    if (!B?.b || B.b.interestBearing == null) noEstimate = 'no cash line in the balance sheet';
    else if (yieldPct == null) noEstimate = `no 3-month rate for ${ccy} on FRED`;
    else {
      estimate = { cashStart: prevBs?.interestBearing ?? B.b.interestBearing, cashEnd: B.b.interestBearing, yieldPct, days: days(start, endReported) + 1 };
      illicit = estimateInterest(estimate); illicitEstimated = illicit != null;
      estimate = { ...estimate, cashStart: estimate.cashStart * fxFlow, cashEnd: estimate.cashEnd * fxFlow }; // (shown in dollars)
    }
  }
  // an estimate proves no pass for a credit, brokerage or asset-management business (sec-facts.js, SIC 6100-6299, 6411)
  if (estimate && /^(6[12]\d\d|6411)$/.test(String(sub?.sic ?? ''))) illicitOpen = true;
  // POST-HOC 2026-12-01: a company that lends (loans receivable of 5% of its assets or more on the period's balance sheet,
  // or a credit or lending business named beside its revenue in the period's results document) earns interest on its
  // loans inside its revenue, which no line read here separates (Sea: 62.2M of interest income read, against Monee's
  // 1,621.9M of revenue, mostly lending interest on 12.6B of loans). Its interest test can then prove a fail, never a
  // pass: an exact or bounded figure stays a floor (illicitOpen, «ما ينحكم» unless it fails), an estimate is not used.
  const loanBook = B?.b?.loans > 0 && B.b.ta > 0 && B.b.loans >= 0.05 * B.b.ta ? B.b : null;
  const revDoc = docs.find((d) => d.doc === (mRev ?? rev).doc) ?? docs.find((d) => d.lending);
  const lending = loanBook ? `the balance sheet holds loans receivable of ${Math.round(loanBook.loans).toLocaleString('en-US')} ${ccy} (${loanBook.rows.loans.map((x) => x.label).join('; ')}), ${(100 * loanBook.loans / loanBook.ta).toFixed(1)}% of total assets`
    : revDoc?.lending ? `its results document names a lending business beside its revenue ("${revDoc.lending}")` : null;
  if (lending) {
    if (estimate) { illicit = null; illicitEstimated = false; estimate = null; }
    else if (illicit != null) illicitOpen = true;
  }
  // shares: the period's weighted count (basic, else diluted) on the US security's basis
  // the share count against net income / EPS of the same period (as engine/sec-facts.js checks a cover count): a count a
  // thousand times off is a unit the document stated elsewhere, corrected; any other gap leaves no count. No count printed:
  // net income / EPS when EPS is large enough that its rounding to the cent costs under 2.5% (as on the US path).
  // (POST-HOC 2026-12-01, the reader now tells the parent's net income from the group's and the common shareholders':
  // the count is checked against each line the 6-K prints, as before against the one it read; Canadian Solar's and GFL's
  // EPS numerators sit between them)
  const epsShare = at('eps_diluted')?.value, nis = ['net_income_common', 'net_income_parent', 'net_income'].map((c) => at(c)?.value).filter(Boolean);
  const implieds = epsShare && Math.abs(epsShare) >= 0.05 ? nis.map((n) => Math.abs(n / epsShare)) : [];
  const implied = implieds[0] ?? null;
  const sh0 = at('shares_basic') ?? at('shares_diluted');
  let sh = sh0, shCheck = sh0 ? 'no net income / EPS to check it against: not used' : null;
  if (sh0 && implied) {
    const tol = 0.2 + 0.005 / Math.abs(epsShare); // (EPS rounded to the cent: 0.05 is 10% either way)
    const fit = [1, 1e3, 1e-3].find((u) => implieds.some((im) => Math.abs((sh0.value * u) / im - 1) <= tol));
    sh = fit ? { ...sh0, value: sh0.value * fit } : null;
    shCheck = fit === 1 ? 'ok (net income / EPS)' : fit ? `rescaled x${fit} to net income / EPS` : `differs from net income / EPS (${Math.round(implied)}): not used`;
  }
  if (!sh0 && implied && Math.abs(epsShare) >= 0.2) { sh = { concept: 'implied', value: implied, derived: 'net income / diluted EPS', from: [] }; shCheck = 'implied: net income / diluted EPS'; }
  // a count nothing confirms is not used: a share count read at the wrong unit would make the market value, and so the
  // debt test, wrong by as much (Daqo's read 67.7 billion ordinary shares)
  if (sh0 && !implied) sh = null;
  checks.shares = shCheck;
  const { k, src: kSource, error: adsError } = adsOf([[adsText, '6-K text'], [ccy !== 'USD' ? epsAdsRatio(epsAdsText, epsShare, fxFlow) : null, 'EPS per share and per ADS', !!epsAdsText]]);
  if (adsError) return { ...base, foreignError: adsError }; // POST-HOC 2026-12-08 (C1)
  const shares = sh && k ? sh.value / k : null;
  const src = (f) => (!f ? null : f.derived ? `${f.derived}: ${f.from.join(' ; ')}` : `${f.doc} | table ${f.table} | ${f.label} | ${f.header}`);
  const bsRow = (x) => `${B.d.doc} | table ${x.table} | ${x.label} | ${x.header} | ${x.raw}`;
  const usdB = (x) => (x == null ? null : x * fxBs), usdF = (x) => (x == null ? null : x * fxFlow);
  const b = B?.b;
  if (b && Object.values(b.checks).some((x) => x !== 'ok')) checks.balance = b.checks;
  const balanceOk = b && !Object.values(b.checks).some((x) => x !== 'ok');
  // no balance sheet at the period's end in the 6-Ks: the latest annual report's, with its date
  const A = !b && cf ? annualBalance(cf, ccy, fx, addDays(E, -400)) : null;
  // the check against the annual report: the 6-Ks' balance sheet at the 20-F / 40-F date (a comparative column) beside
  // SEC's XBRL of that report (reported in foreign.checks.vsAnnual; definitions of debt differ, so it decides nothing)
  const Y = cf ? annualBalance(cf, ccy, fx, addDays(E, -400)) : null;
  if (Y) {
    const d = docs.map((x) => ({ x, e: Object.keys(x.bs).find((e) => snap(e) === snap(Y.date)) })).filter((y) => y.e).map((y) => readBalance(y.x.bs[y.e])).find(Boolean);
    const r = fx.close(ccy, Y.date), cmp = (a, c) => (a == null || c == null ? 'n/a' : Math.abs(a * r - c) <= 0.005 * Math.max(Math.abs(c), 1) ? 'ok' : `${Math.round(a * r)} vs ${Math.round(c)}`);
    if (d) checks.vsAnnual = { date: Y.date, debt: cmp(d.debt, Y.debt), bookEquity: cmp(d.bookEquity, Y.bookEquity), leases: cmp(d.leases, Y.leases) };
  }
  return {
    ...base, yieldPct,
    period: { start, end: endReported, form: '6-K', filed: (mRev ?? rev).filed ?? docs[0].filed, derived: !!rev.derived, months, ...(rev.half ? { half: true } : {}), accession: docs.find((d) => d.doc === (mRev ?? rev).doc)?.accession ?? null },
    revenue: usdF(revValue), revenueTag: `6-K: ${mRev?.label ?? 'revenue'}`,
    illicit: usdF(illicit), illicitHigh: null, illicitOpen, illicitPublished: null, illicitTag, illicitEstimated, estimate,
    debt: balanceOk ? usdB(b.debt) : A?.debt ?? null, debtHigh: balanceOk && b.debtHigh > b.debt ? usdB(b.debtHigh) : A?.debtHigh ?? null,
    debtParts: { borrowings: balanceOk ? usdB(b.debt) : A?.debt ?? null, leases: b ? usdB(b.leases) : A?.leases ?? 0 }, debtUpperBound: A?.upper ?? null,
    bookEquity: b ? usdB(b.bookEquity) : A?.bookEquity ?? null, shares, sharesMV: shares, sharesSource: sh ? ({ shares_basic: 'weighted', shares_diluted: 'weighted diluted' }[sh.concept] ?? 'implied') : null,
    splitRatio: null, splitWindow: null, newerFiling: null,
    fx: { path: '6-K', ccy, ads: k, ...(ccy === 'USD' ? {} : { bs: { date: endReported, usdPer: fxBs }, flow: { start, end: endReported, usdPer: fxFlow }, src: `FRED ${H10[ccy]}` }), ...(B && B.e !== endReported ? { bsDate: B.e } : A ? { bsDate: A.date, bsFrom: 'annual report' } : {}) },
    foreign: {
      path: '6-K HTML', ccy, adsRatio: k, adsSource: kSource, months,
      fx: ccy === 'USD' ? null : { bs: { date: endReported, usdPer: fxBs }, flow: { start, end: endReported, usdPer: fxFlow }, source: `FRED ${H10[ccy]}` },
      ...(local != null ? { localRate: local } : {}), ...(noEstimate && illicit == null ? { noEstimate } : {}),
      ...(lending ? { lending: `${lending}: interest on its loans is inside its revenue and not separated, so the interest test cannot pass` } : {}),
      bsDate: B ? B.e : null, checks,
      local: { revenue: revValue, interest: illicit != null && !estimate ? illicit : null, debt: b?.debt ?? null, debtHigh: b?.debtHigh ?? null, leases: b?.leases ?? null, cash: b?.cash ?? null, invest: b?.invest ?? null, totalLiabilities: b?.tl ?? null, bookEquity: b?.bookEquity ?? null, sharesOrdinary: sh?.value ?? null },
      sources: { revenue: src(rev.derived ? rev : mRev), interest: src(illicitTag ? (exact && !illicitEstimated ? exact : illicitOpen ? net : upper) : null), shares: src(sh),
        balanceSheet: B ? B.d.doc : A ? `${A.source}, ${A.date}` : null, totalLiabilities: b ? b.tlFrom : null, debt: b ? b.rows.debt.map(bsRow) : [], leases: b ? b.rows.lease.map(bsRow) : [] },
    },
  };
}
