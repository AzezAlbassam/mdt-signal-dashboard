// Announced share buyback programmes (plan B5, the owner's #4, second half): for each US 10-K/10-Q filer on the site,
// the latest programme its board authorised, how much of the authorisations remains, and the filings that say so. Every
// figure keeps the filing's accession and the line it was read from. Not a signal: nothing here is backtested.
//   SEC_USER_AGENT=… node scripts/sec/programmes.js <statements out dir> <cache dir>
// It reads <out>/index.json (the domestic filers) and writes <out>/buybacks.json ({ sym: row }), which
// scripts/site/compute.cjs --statements reads. The file names the owner's stocks: it stays in the scratchpad.
// The companies' submissions lists and the full-text search are read fresh each day (<cache>-daily/<date>); the filings
// themselves never change, so they come from <cache>, the statements loader's cache.
//
// Rules, written 2026-12-02 before the first run on real filings:
// P1 The filing: the newest 10-Q or 10-K (not an amendment) in the company's SEC submissions list; its primary document.
// P2 What remains (the authority): the table of issuer purchases of equity securities (10-Q Part II Item 2, 10-K Item 5):
//    the first table in the document with an "average price paid" column and a column headed "... may yet be purchased"
//    (or "yet to be purchased", "remaining", "available"). The value is that column's cell in the last row that has one;
//    a "Total" row counts only with a number, and a dash is zero. The column is in dollars unless its heading says
//    "number of shares" without "dollar", "value" or "$": then it is a number of shares. Dollars are scaled by "billion",
//    "million" or "thousand" written in the cell, else by the first "in thousands", "in millions" or "in billions" in the
//    heading, the table, or the 800 characters before it, skipping one said of shares (a count of shares is scaled only
//    by one said of shares). The quote is that row's text, with the heading.
// P3 No such table: a sentence of the same Item (from "Issuer Purchases of Equity Securities" or "Unregistered Sales of
//    Equity Securities" to the next "Item") that names a dollar amount as remaining, available or that "may yet be
//    purchased" under a repurchase programme or authorisation; the row says it was read from the text.
// P4 Units check: where the filing's own XBRL (the company facts already cached, same accession) tags
//    StockRepurchaseProgramRemainingAuthorizedRepurchaseAmount1 for the period's end, the table's dollar value must be
//    within a factor of 10 of it; if not, the value is not used and both numbers are the reason. The tag never replaces
//    the table.
// P5 The programme: a sentence that names a repurchase (repurchas-, buyback, buy back) and an authorisation (authoriz-,
//    approv-, announc-) of a dollar amount; the amount is the first one after that word that does not follow "remain",
//    "available", "yet", "purchased", "spent", "used", "utilized", "completed" or "returned" (within 40 characters) and is
//    not followed by "remain", "available" or "left" (within 30 characters).
//    Read in the 8-K press releases (exhibits EX-99*) that the SEC's full-text search finds for the company with the word
//    "repurchase" over the last five years (newest first, at most 8 exhibits), and in the P1 filing. Its date: the first
//    date written in the sentence (Month D, YYYY or Month YYYY), else, in an 8-K, the 8-K's filing date. The latest
//    programme is the one with the latest date; at the same date, the 8-K filed first (the announcement) before the
//    10-Q or 10-K. A sentence with no date is used only when no dated one is found.
// P6 Expiry: in that sentence or the two after it: a date after "expir-", "through", "until" or "ending"; or "no
//    expiration", "does not have an expiration", "not subject to an expiration" or "no set / fixed / stated / specified
//    expiration" (none). Else: not stated.
// P7 Nothing comes from news, from memory or from a filing older than P1 for what remains. A company where P2 and P3
//    find nothing says so, with its filing.
// POST-HOC 2026-12-02, after reading the first 50 companies of the first run (tests in test/sec-programmes.test.js):
// - P2: cells written as <td … /> (a 10-K) were not read, so the columns slipped and its table was missed: read.
// - P3: it read the flattened tables too and took a table's bare number (in millions) as dollars (three
//   filers): P3 now reads the text with the tables taken out, as the rule says (sentences of the Item).
// - P5: "the first date in the sentence" took an end date ("through June 30, 2027", "as of October 31"): the date is now
//   the last one before the authorisation word, else the first after it that is not an end date.
// - P2b: tables that write no unit at all ("$1,992" meaning millions; "$394" the same) were read as
//   dollars. When the table states no unit, the scale (1, thousand, million, billion) is the one that puts the table's
//   number within a factor of 3 of the filing's own XBRL tag for the remaining amount, else of a sentence of the
//   filing (tables taken out) that names an amount remaining under a repurchase programme; with neither, a number under
//   100,000 is not used (its reason says the unit is not stated) and a larger one is read as dollars. A zero needs none.
// - P2: header rows with no digit under the heading row belong to the heading (one filer writes "(in millions)" under its
//   column and "(in thousands)" under the share columns).
// - Entities written as numbers (&#8203;, a zero-width space, made one filer's "Total" row look unlabelled, so its
//   dash was read) are decoded and zero-width characters dropped.
// - P5: tables are taken out of the text the programme sentences are read from (a balance sheet's "authorized, 0.3
//   shares" in a press release; repurchase tables flattened into one "sentence"), and a
//   sentence with "remain" or "available" before the authorisation word is about what remains ("the remaining amount
//   authorized ... was $166.6 million"), not a new programme.
// - P5, after reading companies 100-250 of the first run: the authorisation word is the nearest one before the amount
//   (within 150 characters; one sentence approved a dividend first), never "previously announced/authorized"
//   (a "previously announced" plan's purchases); a repurchase word must stand within 150 characters of the amount (a headline "Announces" and a currency effect 600 characters later);
//   an amount followed by notes, debentures, bonds or a dividend is not a programme (convertible notes), nor
//   one after "paid", nor a sentence about buying back notes, debentures, bonds or debt that names no shares or stock
//   (financing "used for the repurchase of the Notes"); "from $X to $Y" is $Y. A date after the filing that states it is an end date, not the programme's.
//   P6: no expiry is read from a sentence about what was bought since the programme began ("since inception … through
//   October 30, 2026, we have repurchased").
// - Third round (companies 250-350): P2 skips a footnote written inside the table as a row (a row
//   longer than 250 characters or labelled "(1)"); a "$" in the cell makes it dollars whatever the heading says; a count of shares under 10,000 with no unit is not used ("10.0"); a table-wide "in thousands"
//   that would make the amount over $1 trillion is not applied (one filer writes full dollars). P5: in the 10-Q or 10-K,
//   whose notes are often in thousands, a bare amount under $1,000,000 is not read ("$500,000" meaning $500 million).
// - Fourth round (companies 350-500): the row's label cell is never read as the value ("Total for 3Q26"
//   gave 3); "$" makes a cell dollars only when it stands before a number ("$—" beside a count of shares);
//   bullets end a sentence (a press-release headline joined a "$9 billion" authorisation and a "$179 billion"
//   backlog); a dollar amount remaining under $100,000 is not used (a unit misread: one table is in thousands
//   except its dollar column).
//   The heading is the right-most run of matching columns (one label column says "remaining program dollar
//   value" too), and "number of common shares" is a count of shares.
// - Last round (companies 500-598): a value cell longer than 40 characters is a footnote, not a value ("2 Of the
//   shares repurchased ..."); the words that disqualify an amount (purchased, spent, cost, ...) are looked for in the
//   whole span from the authorisation word to the amount, with "cost" added ("pursuant to the 2025
//   Authorization at an aggregate cost of $75.0 million"; "$20.0 million" bought under an authorisation), and
//   an authorisation word after "outstanding", "existing", "current", "under" or "pursuant to" names a programme already
//   there, not a new one; "in addition to" before the amount names the older one; and "exhaust" ("exhausting the outstanding authorization and bringing the year-to-date total to $77 million").
// - The screenshots of the real build: P3 missed one Item 2 because a tag splits "Equ ity" in its heading; the
//   heading now allows a stray space inside a word.
// The share of market value (remaining over the quote's market value) and the plausibility rule (more than the whole
// market value is not shown) are in scripts/site/buybacks.js programmePanel, at the snapshot.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { secGet } from './fetch.js';

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const ent = (s) => s.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&#8211;|&#8212;|&ndash;|&mdash;|&#x2014;|&#x2013;/gi, '—').replace(/&#8217;|&#8216;|&rsquo;|&lsquo;|&#x2019;/gi, "'")
  .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"').replace(/&#36;/g, '$').replace(/&#x([0-9a-f]+);/gi, (m, h) => (/^(3c|3e)$/i.test(h) ? m : String.fromCodePoint(parseInt(h, 16))))
  .replace(/&#(\d+);/g, (m, d) => (d === '60' || d === '62' ? m : String.fromCodePoint(+d))).replace(/&amp;/gi, '&').replace(/[\u200b-\u200d\ufeff]/g, '');
/** the visible text of an HTML fragment, spaces collapsed */
export const text = (h) => ent(h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\$ (?=\d)/g, '$').trim();
const sentences = (t) => t.split(/(?<=[.;])\s+(?=[A-Z(])|\s*[\u2022\u00b7\u25aa\u25cf]\s*/);

const SCALE = { thousand: 1e3, thousands: 1e3, million: 1e6, millions: 1e6, billion: 1e9, billions: 1e9 };
/** P2's scale from "in thousands / millions / billions" in s: for dollars one not said of shares, for shares one that is */
export function unitIn(s, kind = 'usd') {
  for (const m of s.matchAll(/\bin (thousands|millions|billions)\b/gi)) {
    const shares = /share/i.test(s.slice(Math.max(0, m.index - (kind === 'usd' ? 25 : 60)), m.index));
    if (kind === 'usd' ? !shares : shares) return SCALE[m[1].toLowerCase()];
  }
  return null;
}
/** a table cell's amount: { v, word } or { v: 0, dash } or null */
export function cellAmount(s) {
  const t = s.replace(/\(\s*[0-9a-z]\s*\)/gi, ' ').trim();
  const m = t.match(/\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(billion|million|thousand)?/i);
  if (m) return { v: +m[1].replace(/,/g, ''), word: m[2] ? SCALE[m[2].toLowerCase()] : null };
  if (/^[\s$—–-]+$/.test(t) && /[—–-]/.test(t)) return { v: 0, dash: true };
  return null;
}
/** the rows of an HTML table as cells with their column range [a, b) after colspans */
export function grid(table) {
  return [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) => {
    let c = 0;
    return [...r[0].matchAll(/<t([dh])\b([^>]*?)(?:\/>|>([\s\S]*?)<\/t\1>)/gi)].map((m) => { const span = +(m[2].match(/colspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1), a = c; c += span; return { t: text(m[3] ?? ''), a, b: c }; });
  });
}
const REM = /yet\s+be\s+(re)?purchased|yet\s+to\s+be\s+(re)?purchased|remain|available/i;

/** P2: the remaining value in the document's table, or null */
export function tableRemaining(html) {
  for (const tm of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const tt = text(tm[0]);
    if (!/average\s+price/i.test(tt) || !REM.test(tt)) continue;
    const rows = grid(tm[0]), col = [];
    let at = -1;
    for (let i = 0; i < rows.length && at < 0; i++) {
      for (const c of rows[i]) for (let k = c.a; k < c.b; k++) col[k] = `${col[k] ?? ''} ${c.t}`;
      if (col.some((h) => h && REM.test(h) && /purchas|program|authoriz/i.test(h))) at = i;
    }
    if (at < 0) continue;
    const hit = col.map((h, k) => (h && REM.test(h) && /purchas|program|authoriz/i.test(h) ? k : -1)).filter((k) => k >= 0);
    const cols = hit.filter((k) => hit.filter((x) => x > k).length === hit.at(-1) - k); // the right-most run of columns: the label column can say "remaining" too
    // POST-HOC: header rows without a digit under the heading row belong to it (a "(in millions)" row under its column)
    for (let i = at + 1; i < rows.length && rows[i].length && !rows[i].some((c) => /\d/.test(c.t.replace(/\(\s*\d\s*\)/g, ''))); i++, at++) for (const c of rows[i]) for (let k = c.a; k < c.b; k++) if (cols.includes(k)) col[k] = `${col[k] ?? ''} ${c.t}`;
    let head = col[cols[0]].trim(), kind = /number\s+of\s+(\w+\s+)?shares/i.test(head) && !/dollar|value|\$/i.test(head) ? 'shares' : 'usd';
    let pick = null;
    for (const r of rows.slice(at + 1)) {
      if (!r.length) continue;
      const cell = r.filter((c, j) => c.b > cols[0] && c.a <= cols.at(-1) && (j > 0 || r.length === 1)).map((c) => c.t).join(' '), v = cellAmount(cell); // never the row's label
      const label = r.find((c) => c.t)?.t ?? '', row = r.map((c) => c.t).filter(Boolean).join(' ');
      if (!v || (/^total/i.test(label) && v.dash) || row.length > 250 || cell.length > 40 || /^\(\s*[0-9a-z]\s*\)/i.test(label)) continue; // a footnote written inside the table is not a row
      pick = { v, row, dollar: /\$\s*\d/.test(cell) };
    }
    if (!pick) continue;
    const before = text(html.slice(Math.max(0, tm.index - 4000), tm.index)).slice(-800);
    if (pick.dollar) kind = 'usd'; // a "$" in the cell: dollars, whatever the heading says
    let said = pick.v.word ?? unitIn(head, kind) ?? unitIn(tt, kind) ?? unitIn(before, kind);
    if (said && !pick.v.word && pick.v.v * said > 1e12) said = 1; // a full dollar figure under a table-wide "in thousands"
    return { [kind]: Math.round(pick.v.v * (said ?? 1)), unit: kind, from: 'table', said: said != null, raw: pick.v.v, quote: `${head} … ${pick.row}`.slice(0, 600) };
  }
  return null;
}

/** dollar amounts in a sentence: [{ v, i }] */
export const amounts = (s) => [...s.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)(?:\s*(billion|million|thousand)\b)?/gi)].map((m) => ({ v: Math.round(+m[1].replace(/,/g, '') * (m[2] ? SCALE[m[2].toLowerCase()] : 1)), i: m.index, word: !!m[2] }));

// the Item's heading, letting a stray space split a word (one 10-Q: "Unregistered Sales of Equ ity Securities")
const loose = (...ps) => new RegExp(ps.map((p) => p.split(' ').map((w) => [...w].join('\\s?')).join('\\s+')).join('|'), 'gi');
const ITEM = loose('Issuer Purchases of Equity Securities', 'Unregistered Sales of Equity Securities');
export const noTables = (h) => h.replace(/<table[\s\S]*?<\/table>/gi, ' ');
/** P3: a sentence of the Item that names the dollar amount remaining (anywhere: any sentence of the filing, for P2b) */
export function textRemaining(t, anywhere = false, all = false) {
  const found = [];
  const starts = anywhere ? [0] : [...t.matchAll(ITEM)].map((m) => m.index);
  for (const s0 of starts.reverse()) {
    const rest = anywhere ? t : t.slice(s0 + 40), end = anywhere ? -1 : rest.search(/\bItem\s+\d/i), sec = anywhere ? rest : rest.slice(0, end < 0 ? 6000 : Math.min(end, 6000));
    for (const s of sentences(sec)) {
      if (!/repurchas|buy\s?-?back|program|authoriz/i.test(s) || s.length > 900) continue;
      const k = s.search(/remain|available|may\s+yet\s+be\s+(re)?purchased|yet\s+to\s+be\s+(re)?purchased/i);
      if (k < 0) continue;
      const a = amounts(s).filter((x) => x.v >= 1e5);
      if (!a.length) continue;
      const near = a.reduce((p, x) => (Math.abs(x.i - k) < Math.abs(p.i - k) ? x : p));
      const r = { usd: near.v, unit: 'usd', from: 'text', quote: s.slice(0, 600) };
      if (!all) return r;
      found.push(r);
    }
  }
  return all ? found : null;
}

const MI = Object.fromEntries(MONTHS.split('|').map((m, i) => [m.toLowerCase(), String(i + 1).padStart(2, '0')]));
/** the first date written in s: YYYY-MM-DD, or YYYY-MM for "Month YYYY" */
export function firstDate(s) {
  const m = s.match(new RegExp(`\\b(${MONTHS})\\s+(?:(\\d{1,2}),?\\s+)?(\\d{4})\\b`, 'i'));
  return m ? `${m[3]}-${MI[m[1].toLowerCase()]}${m[2] ? `-${m[2].padStart(2, '0')}` : ''}` : null;
}
/** P5 (POST-HOC): the programme's date in its sentence: the last date before the verb, else the first one after it that is
 *  not an end date (after "through", "until", "expir-", "ending", "ended", "as of", "by" or "before") */
export function progDate(s, v) {
  const ds = [...s.matchAll(new RegExp(`\\b(?:${MONTHS})\\s+(?:\\d{1,2},?\\s+)?\\d{4}\\b`, 'gi'))].map((m) => ({ d: firstDate(m[0]), i: m.index }));
  const before = ds.filter((x) => x.i < v).at(-1);
  if (before && !/(through|until|expir\w*|ending|ended|as\s+of|by|before)\s*(on\s+)?$/i.test(s.slice(Math.max(0, before.i - 20), before.i))) return before.d;
  return ds.find((x) => x.i > v && !/(through|until|expir\w*|ending|ended|as\s+of|by|before)\s*(on\s+)?$/i.test(s.slice(Math.max(0, x.i - 20), x.i)))?.d ?? null;
}
/** P6: the expiry stated in these sentences: { none: true } | { date } | null */
export function expiryIn(s) {
  if (/no\s+(set\s+|fixed\s+|stated\s+|specified\s+)?expiration|(does|do)\s+not\s+have\s+(an?\s+)?(set\s+|fixed\s+|stated\s+|specified\s+)?expiration|not\s+subject\s+to\s+(an?\s+)?expiration|without\s+(an?\s+)?expiration/i.test(s)) return { none: true };
  const m = s.match(new RegExp(`(?:expir\\w*|through|until|ending)\\s+(?:on\\s+|in\\s+|at\\s+)?(?:the\\s+earlier\\s+of\\s+)?((?:${MONTHS})\\s+(?:\\d{1,2},?\\s+)?\\d{4})`, 'i'));
  return m ? { date: firstDate(m[1]) } : null;
}
/** P5: the programme sentences of a text: [{ usd, date, quote, expiry }] */
export function programmes(t, bareMin = 0) {
  const out = [], ss = sentences(t);
  ss.forEach((s, i) => {
    if (!/repurchas|buy\s?-?back/i.test(s) || s.length > 900) return;
    if (/repurchas\w*\s+(of\s+)?(the\s+|its\s+|our\s+)?([\w%.-]+\s+){0,4}(notes|debentures|bonds|debt)\b/i.test(s) && !/share|stock/i.test(s)) return; // debt bought back
    const verbs = [...s.matchAll(/authori[sz]\w*|approv\w*|announc\w*/gi)].filter((m) => !/previously\s*$/i.test(s.slice(Math.max(0, m.index - 12), m.index)) && !/(exhaust\w*|outstanding|existing|current|under|pursuant\s+to)\s+(the\s+|its\s+|our\s+)?([\w$.,-]+\s+){0,3}$/i.test(s.slice(Math.max(0, m.index - 60), m.index)));
    const as = amounts(s);
    let a = null, v = -1;
    for (const [j, x] of as.entries()) {
      const w = verbs.filter((m) => m.index < x.i && x.i - m.index <= 150).at(-1);
      if (!w || x.v < 1e5 || (!x.word && x.v < bareMin) || /remain|available/i.test(s.slice(0, w.index))) continue;
      if (/remain|available|yet|purchased|spent|used|utilized|completed|returned|paid|cost|exhaust|in addition to/i.test(s.slice(w.index, x.i))) continue;
      const after = s.slice(x.i + 1, x.i + 41);
      if (/^\S*\s*(billion|million|thousand)?[^.]{0,22}?\b(remain|available|left)/i.test(after) || /^\S*\s*(billion|million|thousand)?\s*(of\s+)?(\S+\s+){0,3}(notes|debentures|bonds|dividend)/i.test(after)) continue;
      if (!/repurchas|buy\s?-?back/i.test(s.slice(Math.max(0, x.i - 150), x.i + 150))) continue;
      a = /^\S*\s*(billion|million|thousand)?\s+to\s+\$/i.test(after) && as[j + 1] ? as[j + 1] : x; v = w.index; break; // "from $8.0 billion to $16.0 billion"
    }
    if (!a) return;
    let expiry = null
    for (const x of [s, ss[i + 1], ss[i + 2]]) { const e = x && !/\bsince\b|inception|(have|has|we|it)\s+repurchased/i.test(x) && expiryIn(x); if (e) { expiry = { ...e, quote: x.slice(0, 400) }; break } }
    out.push({ usd: a.v, date: progDate(s, v), quote: s.slice(0, 600), expiry });
  });
  return out;
}
/** P5: the latest programme among candidates [{ usd, date, quote, src: { form, filed } }] */
export function latest(cands) {
  const dated = cands.filter((c) => c.date);
  const pool = dated.length ? dated : cands;
  const k8 = (c) => (c.src.form === '8-K' ? 0 : 1);
  return pool.slice().sort((x, y) => (y.date ?? '').localeCompare(x.date ?? '') || k8(x) - k8(y) || x.src.filed.localeCompare(y.src.filed))[0] ?? null;
}
// ponytail: dates compared as text, so "2026-04" (a month) sorts before "2026-04-30": a programme dated only by its month
// loses to one dated within that month, which is the more precise reading of the same news.

/** P4: the XBRL remaining amount the filing tags for its period end, or null */
export function xbrlRemaining(facts, accn, period) {
  const xs = (facts?.facts?.['us-gaap']?.StockRepurchaseProgramRemainingAuthorizedRepurchaseAmount1?.units?.USD ?? []).filter((f) => f.accn === accn);
  return (xs.find((f) => f.end === period) ?? xs.sort((a, b) => b.end.localeCompare(a.end))[0])?.val ?? null;
}

/** One company: everything read for it, from its filings */
export function readCompany(cik, get, getDay, today) {
  const n = +cik, pad = String(n).padStart(10, '0'), sub = getDay(`https://data.sec.gov/submissions/CIK${pad}.json`);
  const r = sub?.filings?.recent;
  const i = r ? r.form.findIndex((f) => f === '10-Q' || f === '10-K') : -1;
  if (i < 0) return { none: 'No 10-Q or 10-K is in its SEC submissions list' };
  const accn = r.accessionNumber[i], folder = `https://www.sec.gov/Archives/edgar/data/${n}/${accn.replace(/-/g, '')}`;
  const filing = { form: r.form[i], accn, filed: r.filingDate[i], period: r.reportDate[i], url: `${folder}/${r.primaryDocument[i]}` };
  const html = get(filing.url, false) ?? '', t = text(noTables(html));
  let rem = tableRemaining(html) ?? textRemaining(t);
  if (rem?.shares != null && !rem.said && rem.raw > 0 && rem.raw < 1e4) rem = { bad: `its table gives ${rem.raw.toLocaleString('en-US')} shares with no unit`, quote: rem.quote };
  if (rem?.usd != null) {
    const facts = get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${pad}.json`, true, { store: false });
    const x = xbrlRemaining(facts, accn, filing.period);
    if (x > 0) rem = { ...rem, xbrl: x };
    if (rem.from === 'table' && !rem.said) { // P2b
      const refs = x > 0 ? [{ usd: x, how: 'xbrl' }] : textRemaining(t, true, true)
      let k = null, ref = null
      for (const r of refs) { k = [1, 1e3, 1e6, 1e9].find((m) => Math.abs(Math.log10(rem.raw * m / r.usd)) <= Math.log10(3)); if (k) { ref = r; break } }
      if (rem.raw === 0) {} // nothing remains: no unit needed
      else if (k) rem = { ...rem, usd: Math.round(rem.raw * k), unitFrom: ref.how === 'xbrl' ? "the filing's XBRL tag" : `the filing's own words: “${ref.quote.slice(0, 300)}”` };
      else if (rem.raw < 1e5) rem = { bad: `its table gives ${rem.raw.toLocaleString('en-US')} with no unit, and the filing states no amount in words that tells the unit`, quote: rem.quote };
    } else if (x > 0 && (rem.usd > 10 * x || rem.usd < x / 10)) rem = { bad: `the table reads $${rem.usd.toLocaleString('en-US')} where the filing's XBRL tags $${x.toLocaleString('en-US')}: its units could not be read with confidence`, quote: rem.quote };
  }
  if (rem && !rem.bad && rem.usd > 0 && rem.usd < 1e5) rem = { bad: `its table reads as $${rem.usd.toLocaleString('en-US')}, under $100,000: a unit was probably misread`, quote: rem.quote };
  // P5: the programme, from the 8-K press releases and the P1 filing
  const cands = programmes(t, 1e6).map((c) => ({ ...c, date: c.date > filing.filed ? null : c.date, src: filing }));
  const from = `${+today.slice(0, 4) - 5}${today.slice(4)}`;
  const hits = getDay(`https://efts.sec.gov/LATEST/search-index?q=%22repurchase%22&forms=8-K&ciks=${pad}&dateRange=custom&startdt=${from}&enddt=${today}`)?.hits?.hits ?? [];
  const ex = hits.filter((h) => /^EX-99/i.test(h._source?.file_type ?? '')).sort((a, b) => b._source.file_date.localeCompare(a._source.file_date)).slice(0, 8);
  for (const h of ex) {
    const [a, file] = h._id.split(':'), url = `https://www.sec.gov/Archives/edgar/data/${n}/${a.replace(/-/g, '')}/${file}`, src = { form: '8-K', accn: a, filed: h._source.file_date, url, exhibit: h._source.file_type };
    for (const c of programmes(text(noTables(get(url, false) ?? '')))) cands.push({ ...c, date: c.date && c.date <= src.filed ? c.date : src.filed, src });
  }
  const prog = latest(cands);
  return { filing, rem: rem ?? null, prog, read8k: ex.length, ...(!rem && !prog ? { none: `Its ${filing.form} for the period ended ${filing.period} (filed ${filing.filed}) states no amount remaining for repurchases, and no authorised programme is found in it or in its 8-K press releases of the last five years` } : {}) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [out, cache] = process.argv.slice(2);
  if (!out || !cache) { console.error('usage: SEC_USER_AGENT=… node scripts/sec/programmes.js <statements out dir> <cache dir>'); process.exit(1); }
  const today = new Date().toISOString().slice(0, 10), get = secGet(cache), getDay = secGet(join(`${cache}-daily`, today));
  const index = JSON.parse(readFileSync(join(out, 'index.json'), 'utf8')), res = {}, file = join(out, 'buybacks.json');
  const syms = Object.keys(index).filter((s) => index[s].type === 'domestic' && index[s].cik);
  let k = 0;
  for (const sym of syms) {
    try { res[sym] = { at: today, ...readCompany(index[sym].cik, get, getDay, today) }; } catch (e) { if (/refused|did not answer/.test(e.message)) throw e; res[sym] = { at: today, none: `Its filings could not be read: ${e.message.slice(0, 200)}` }; }
    if (++k % 50 === 0) { console.error(`${k}/${syms.length}`); writeFileSync(file, JSON.stringify(res)); }
  }
  writeFileSync(file, JSON.stringify(res));
  const v = Object.values(res);
  console.error(`${syms.length} domestic filers: a programme for ${v.filter((x) => x.prog).length}, an amount remaining for ${v.filter((x) => x.rem && !x.rem.bad).length} (table ${v.filter((x) => x.rem?.from === 'table').length}, text ${v.filter((x) => x.rem?.from === 'text').length}), units refused ${v.filter((x) => x.rem?.bad).length}, nothing for ${v.filter((x) => x.none).length}`);
  if (existsSync(file)) console.error(`written ${file}`);
}
