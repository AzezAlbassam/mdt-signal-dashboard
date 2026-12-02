// Quarterly statements of foreign private issuers (20-F / 40-F filers), read from the HTML of their 6-K results
// exhibits. SEC's XBRL holds their annual (20-F/40-F) figures and only the odd 6-K a company chose to tag; the quarter
// lives in the press release or interim report attached to a 6-K. This file turns those tables into numbers that keep
// their source (document, table, row label, column header) and their reporting currency: nothing is converted here.
// A USD figure printed beside the reporting currency (a "convenience translation", PDD) is kept apart, never used.

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", mdash: '—', ndash: '–', minus: '−', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', euro: '€', yen: '¥', pound: '£' };
export const text = (h) => h.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(parseInt(x, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m).replace(/[\u0080-\u009f]/g, ' ') // (C1 controls: SK hynix's bullet U+0095)
  .replace(/[\s   ​]+/g, ' ').trim();

// '1,234' '(1,234)' '(1,234' '−3' '$ 5.2' -> number; a lone dash is a reported zero; anything else null
export function num(s) {
  const t = s.replace(/NT\$|US\$|C\$|RMB|[$€£¥*]/g, '').replace(/\s/g, '');
  if (/^[—–-]$/.test(t)) return 0;
  const m = /^(\(?)([−-]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\)?$/.exec(t);
  if (!m) return null;
  const v = +(m[3].replace(/,/g, '') + (m[4] ?? ''));
  return m[1] || m[2] ? -v : v;
}

// Every <table> as rows of cells {t, c0, c1} (the grid columns a cell spans, colspan expanded), with `pre`: the last
// 400 characters of text before it (where "(In Thousands of New Taiwan Dollars)" usually sits).
export function tables(html) {
  const out = [];
  for (const m of html.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const pre = text(html.slice(Math.max(0, m.index - 6000), m.index)).slice(-400); // (title tables included: TSM's units sit in one)
    const rows = [], down = []; // down[c]: rows a rowspan above still holds column c (Cameco's 'Note' header)
    for (const [tr] of m[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)) {
      let c = 0; const cells = [];
      for (const x of tr.matchAll(/<t([dh])\b([^>]*)>([\s\S]*?)<\/t\1>/gi)) {
        while (down[c] > 0) c++;
        const span = +(/colspan\s*=\s*["']?(\d+)/i.exec(x[2])?.[1] ?? 1), rs = +(/rowspan\s*=\s*["']?(\d+)/i.exec(x[2])?.[1] ?? 1);
        for (let k = c; k < c + span; k++) down[k] = rs; // this row's own count is taken off below
        cells.push({ t: text(x[3]), c0: c, c1: c + span - 1 }); c += span;
      }
      for (let k = 0; k < down.length; k++) if (down[k] > 0) down[k]--;
      if (cells.some((x) => x.t)) rows.push(cells);
    }
    if (rows.length) out.push({ rows, pre, n: out.length });
  }
  return out;
}

// Slides published as images carry their figures in a hidden text layer, not in tables (ASML's statements). A run like
// "Three months ended Sep 28, Dec 31, ... (Unaudited, €, in millions) 2025 2025 2026 ... Net sales 7,516.0 9,718.1 ..."
// becomes the same {rows, pre} shape: one header row and a row per label followed by exactly one number per column.
// ponytail: only the "<duration> ended <Mon d,> ... <years>" header shape; others read as no table.
const NUMTOK = /^(\(?[−-]?[\d,]*\.?\d+\)?|—|–)$/;
export function textTables(html) {
  const out = [];
  const blocks = html.split(/<img\b|page-break-before/i).map(text);
  // (no duration: a balance sheet's dates, 'Dec 31, Sep 27, (Unaudited, €, in millions) 2025 2026': instants, which
  // extract() leaves out and balanceSheets() in foreign-shariah.js reads)
  const head = /((?:(?:three|six|nine|twelve) months ended\s*)*)((?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},?\s*)+)(\([^)]*\)\s*)?((?:20\d\d\s+)+)/gi;
  for (const b of blocks) {
    const hs = [...b.matchAll(head)];
    hs.forEach((h, k) => {
      const dates = h[2].trim().split(/,\s*|\s+(?=[A-Z][a-z]{2}\b)/).filter(Boolean);
      const years = h[4].trim().split(/\s+/), durs = h[1].match(/(three|six|nine|twelve) months/gi) ?? [''];
      if (dates.length !== years.length || years.length < 2) return; // (Spotify's deck layer prints its headers out of order: no table)
      const n = years.length, per = n / durs.length;
      const hdr = [{ t: '', c0: 0, c1: 0 }, ...years.map((y, i) => ({ t: `${durs[0] ? `${durs[Math.floor(i / per)] ?? durs.at(-1)} ended ` : ''}${dates[i]}, ${y} ${h[3] ?? ''}`, c0: i + 1, c1: i + 1 }))];
      // (ASML's cash flow slide prints its header mid-page: the text before a block's first header reads under it too)
      const body = `${k ? '' : b.slice(0, h.index)} ${b.slice(h.index + h[0].length, hs[k + 1]?.index ?? b.length)}`;
      out.push({ rows: textRows(hdr, body, n), pre: h[3] ?? '', n: `text${out.length}`, text: true });
    });
  }
  return out;
}

// The rows of a text layer under a header of n columns: each label followed by exactly n figures. `split` (deckTables)
// also cuts a heading off a label the slide ran together with it: 'Earnings per share attributable to owners of the
// parent Basic' (the heading, then 'Basic'), 'Diluted earnings per share Net income attributable to ...'.
function textRows(hdr, body, n, split = false) {
  const rows = [hdr]; let lab = [], run = [];
  const push = (label, figs) => {
    const m = split && (/^(.*\S)\s+(basic|diluted)$/i.exec(label) ?? /^((?:[Bb]asic|[Dd]iluted) (?:earnings|net income|income|loss) per (?:ordinary )?(?:share|ADS))\s+([A-Z].*)$/.exec(label));
    if (m && !/:$/.test(m[1])) { rows.push([{ t: m[1], c0: 0, c1: 0 }]); label = m[2]; }
    rows.push([{ t: label, c0: 0, c1: 0 }, ...figs.map((t, i) => ({ t, c0: i + 1, c1: i + 1 }))]);
  };
  const flush = () => {
    if (run.length === n || (run.length === n + 1 && /^\d$/.test(run[0]))) push([...lab, ...run.slice(0, run.length - n)].join(' '), run.slice(-n));
    else if (run.length) rows.push([{ t: '?', c0: 0, c1: 0 }]); // figures that do not fit the columns: drop the row, reset the heading
    else if (lab.length) rows.push([{ t: lab.join(' '), c0: 0, c1: 0 }]);
    lab = []; run = [];
  };
  const SECTION = /^cash flows? (from|used in|provided by) (operating|investing|financing) activities$/i;
  for (const t of body.split(' ').filter(Boolean)) {
    if (NUMTOK.test(t)) run.push(t);
    else { // 'per share amounts:' and 'Cash flows from investing activities' head the rows below
      if (run.length) flush(); lab.push(t);
      const j = lab.findIndex((_, i) => SECTION.test(lab.slice(0, i + 1).join(' ')));
      if (t.endsWith(':') || j >= 0) { rows.push([{ t: lab.slice(0, j >= 0 ? j + 1 : lab.length).join(' '), c0: 0, c1: 0 }]); lab = j >= 0 ? lab.slice(j + 1) : []; }
    }
  }
  flush();
  return rows.filter((r) => r[0].t || r.length > 1);
}

// POST-HOC 2026-12-01: a slide deck's text layer whose header the slide software scattered (Spotify's Q4 2025 deck, the
// only 6-K that prints that quarter alone): full dates ('December 31, 2025') as the columns, either run together ('Twelve
// months ended December 31, 2025 September 30, 2025 ...', the slide's other duration in its title at the end) or
// interleaved with the first row ('Revenue December 31, 2025 4,531 September 30, 2025 4,272 ...'). A date not earlier than
// the one before it starts the next duration; the durations the slide names go shortest first, as on every release read
// here. The rows end at the next '(Unaudited)' or duration phrase. Used only for a document with no tables (extract).
// ponytail: one header per slide, full 'Month d, yyyy' dates; any other scattering reads as no table.
const FULL_DATE = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}, 20\d\d\b/gi, DUR = /\b(three|six|nine|twelve) months ended\b/gi;
export function deckTables(html) {
  const out = [], M = { three: 3, six: 6, nine: 9, twelve: 12 };
  for (const b of html.split(/<img\b/i).map(text)) {
    const ds = [...b.matchAll(FULL_DATE)];
    // the first run of two or more dates with at most one figure between each two
    let i = 0, j = 0;
    for (; i < ds.length - 1; i++) {
      j = i;
      while (j + 1 < ds.length && /^(\S+)?$/.test(b.slice(ds[j].index + ds[j][0].length, ds[j + 1].index).trim()) && (b.slice(ds[j].index + ds[j][0].length, ds[j + 1].index).trim() === '' || NUMTOK.test(b.slice(ds[j].index + ds[j][0].length, ds[j + 1].index).trim()))) j++;
      if (j > i) break;
    }
    if (!(j > i)) continue;
    const cl = ds.slice(i, j + 1), gaps = cl.slice(1).map((d, k) => b.slice(cl[k].index + cl[k][0].length, d.index).trim());
    const inter = gaps.every((g) => g !== '');
    if (!inter && gaps.some((g) => g !== '')) continue;
    const durs = [...new Set([...b.matchAll(DUR)].map((m) => m[1].toLowerCase()))].sort((x, y) => M[x] - M[y]);
    const t = (d) => Date.parse(d.replace(/\./, ''));
    const groups = cl.reduce((g, d, k) => (k && t(d[0]) >= t(cl[k - 1][0]) ? g + 1 : g), 1);
    if (!durs.length || groups !== durs.length) continue;
    let g = 0;
    const hdr = [{ t: '', c0: 0, c1: 0 }, ...cl.map((d, k) => { if (k && t(d[0]) >= t(cl[k - 1][0])) g++; return { t: `${durs[g]} months ended ${d[0]}`, c0: k + 1, c1: k + 1 }; })];
    const lastEnd = cl.at(-1).index + cl.at(-1)[0].length;
    let body;
    if (inter) { // the first row: its label before the first date, its figures between the dates and one after the last
      const before = b.slice(0, cl[0].index), d0 = [...before.matchAll(DUR)].at(-1);
      const after = b.slice(lastEnd).trim().split(' ');
      if (!NUMTOK.test(after[0] ?? '')) continue;
      body = `${before.slice(d0 ? d0.index + d0[0].length : 0).trim()} ${gaps.join(' ')} ${after.join(' ')}`;
    } else body = b.slice(lastEnd);
    const stop = body.search(/\(unaudited\)|\b(three|six|nine|twelve) months ended\b/i);
    if (stop >= 0) body = body.slice(0, stop);
    const unit = /\((?:amounts )?in [^)]*\)/i.exec(b)?.[0] ?? '';
    out.push({ rows: textRows(hdr, body, cl.length, true), pre: unit, n: `deck${out.length}`, text: true });
  }
  return out;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const y4 = (y) => (y.length === 2 ? 2000 + +y : +y);
const mon = (s) => MON[s.slice(0, 3).toLowerCase()];

// What a column header says: {months, end, ccy}. Reads 'Three months ended September 30, 2026', 'For the three months
// ended 30 September 2026', 'Sep 30/26', 'Q3 2026', '2026 Q3', '3Q26', 'Nine months ended', 'Year ended', 'H1 2026',
// and a currency mark (RMB / US$ / NT$ / € / C$) that tells a convenience translation column from the reported one.
// fyeMonth places 'Q3 FY26' for fiscal years not ending in December.
export function period(h, fyeMonth = 12) {
  const s = h.replace(/,/g, ' ').replace(/\s+/g, ' ');
  let months = /\b(three|3)[- ]months?\b|\bquarter\b|\b[1-4]Q\d{2}\b|\bQ[1-4]\b/i.test(s) ? 3
    : /\b(six|6)[- ]months?\b|\bhalf[- ]year\b|\bH[12]\b|\bfirst half\b/i.test(s) ? 6
      : /\b(nine|9)[- ]months?\b/i.test(s) ? 9
        : /\b(twelve|12)[- ]months?\b|\byears? ended\b|\bfull[- ]year\b|\bfiscal year\b/i.test(s) ? 12 : null;
  let end = null;
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b(?: (20\d\d)\b|\/(\d\d)\b|.*?\b(20\d\d)\b)/i.exec(s);
  const dm = /\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (20\d\d)\b/i.exec(s);
  const qy = /\bQ([1-4])[ -]?(?:FY)?'?(\d{2}|20\d\d)\b|\b([1-4])Q[ -]?'?(\d{2}|20\d\d)\b|\b(20\d\d) Q([1-4])\b/i.exec(s);
  const nd = /\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\/(20\d\d)\b/.exec(s); // Sigma Lithium's '3/31/2026' (month first)
  // (POST-HOC 2026-12-02) a span of months ('2025 Oct-Dec', 'Jan-Sep 2026': a tanker owner's columns) is that many months to the
  // end of its last month; it was read as the year from the title's 'year ended'
  const rg = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*[-–]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/i.exec(s), ry = /\b(20\d\d)\b/.exec(s);
  if (rg && ry && !md && !dm) { const a = mon(rg[1]), b = mon(rg[2]); months = ((b - a + 12) % 12) + 1; end = iso(+ry[1], b, lastDay(+ry[1], b)); }
  else if (md) end = iso(y4(md[3] ?? md[4] ?? md[5]), mon(md[1]), +md[2]);
  else if (dm) end = iso(+dm[3], mon(dm[2]), +dm[1]);
  else if (nd) end = iso(+nd[3], +nd[1], +nd[2]);
  else if (qy) {
    const q = +(qy[1] ?? qy[3] ?? qy[6]), fy = y4(qy[2] ?? qy[4] ?? qy[5]);
    const m = ((fyeMonth + 3 * q - 1) % 12) + 1, y = m > fyeMonth ? fy - 1 : fy; // quarter q of the fiscal year ending in fyeMonth of fy
    end = iso(y, m, lastDay(y, m)); months ??= 3;
  } else if (/\b(3|6|9|12)M[ -]?(20\d\d)\b/.test(s)) { // Novo Nordisk's '9M 2026': the months from the fiscal year's start
    const [, n, fy] = /\b(3|6|9|12)M[ -]?(20\d\d)\b/.exec(s), m = ((fyeMonth + +n - 1) % 12) + 1, y = m > fyeMonth ? +fy - 1 : +fy;
    end = iso(y, m, lastDay(y, m)); months ??= +n;
  } else {
    const hy = /\bH([12])[ -]?(20\d\d)\b/i.exec(s), fy = /\b(?:FY ?|year )(20\d\d|\d\d)\b/i.exec(s);
    if (hy) { const m = hy[1] === '1' ? 6 : 12; end = iso(+hy[2], m, lastDay(+hy[2], m)); months ??= 6; }
    else if (months === 12 && fy) { const y = y4(fy[1]); end = iso(y, fyeMonth, lastDay(y, fyeMonth)); }
  }
  const ccy = /US\$|\bUSD\b|U\.S\. dollars/i.test(s) ? 'USD' : /\bRMB\b|\bCNY\b/.test(s) ? 'CNY' : /NT\$|\bTWD\b/.test(s) ? 'TWD'
    : /€|\bEUR\b/.test(s) ? 'EUR' : /C\$|\bCAD\b|\$Cdn/.test(s) ? 'CAD' : null;
  return { months, end, ccy };
}

// 'in thousands' / 'NT$ million' / '$Cdn thousands' / 'in € millions' -> 1e3 / 1e6; 'expressed in dollars' -> 1; else null
const SCALE = /(?:\bin|\bof|\(|\$|\bunit:?|\bRMB|€|\bCdn|\beuros?|\bdollars?)\s*(?:NT\$|US\$|RMB|€|\$|Cdn)?\s*(thousand|million|billion)s?\b/gi;
export function scaleOf(s) {
  const m = [...s.matchAll(SCALE)].at(-1);
  if (m) return { thousand: 1e3, million: 1e6, billion: 1e9 }[m[1].toLowerCase()];
  // a currency code before the unit: Novo Nordisk's 'DKK million' (the last one stated, as above)
  const iso = [...s.matchAll(/\b(?:DKK|EUR|USD|GBP|CHF|SEK|NOK|JPY|KRW|TWD|HKD|CNY|RMB|CAD|AUD|BRL|MXN|INR|ZAR|MYR|SGD)\s+(thousand|million|billion)s?\b/g)].at(-1);
  if (iso) return { thousand: 1e3, million: 1e6, billion: 1e9 }[iso[1]];
  // a column unit like Nomad's '€m' (a currency mark glued to m / bn / k)
  const g = /(?:^|[\s(])(?:€|£|US\$|C\$|\$)\s?(m|bn|k)(?![a-z])/i.exec(s);
  if (g) return { m: 1e6, bn: 1e9, k: 1e3 }[g[1].toLowerCase()];
  // small issuers state the currency alone: 'Expressed in Canadian dollars' means whole dollars
  return /expressed in [a-z. ]*(dollars|euros?)\b|\((?:amounts )?in (?:canadian |u\.?s\.? |united states |australian )?dollars\)/i.test(s) ? 1 : null;
}

// POST-HOC 2026-12-02: a table whose title states only its currency, '(US$, except for number of shares data ...)' (a bitcoin miner's 6-K),
// '(Expressed in US$)', '(In U.S. dollars)', is in whole units: read only where neither its header nor the text above it
// names thousands or millions (extract: scaleOf first), and only from its header or the last 200 characters above it (its
// title), not from the narrative before it.
export function currencyOnly(hdrText, pre) {
  const t = `${pre.slice(-200)} ${hdrText}`;
  return /\((?:amounts |all amounts )?(?:(?:expressed |stated )?in )?(?:US\$|USD|U\.S\. ?dollars?|RMB|HK\$|C\$|S\$)\s*(?:[,)]|except\b)|\bexpressed in (?:US\$|USD|U\.S\. dollars?)\b/i.test(t) ? 1 : null;
}

// Which line a row is. ctx = the section heading above it + its own label (TSM: 'NET INCOME ATTRIBUTABLE TO:' +
// 'Shareholders of the parent'; PDD: 'Earnings per ADS (4 ordinary shares equals 1 ADS):' + '-Diluted').
export const clean = (l) => l.replace(/\(notes? [^)]*\)/gi, '').replace(/^[-–—•\s]+/, '')
  .replace(/\s*\/?\s*\((loss|losses|income|gain|unaudited)\)\s*|\s*\/\s*(loss|income)\b/gi, ' ') // 'Net income/(loss)', 'Profit/loss'
  .replace(/[:\s]+$/, '').replace(/\s+\d$/, '').trim();
// ponytail: English label patterns, first statement in a document wins; a company whose lines read otherwise (no
// revenue total, 'Net loss and comprehensive loss') yields nothing for that line rather than a guess. Add patterns as
// the coverage run finds them; a per-company label map only if patterns stop being enough.
// POST-HOC 2026-12-01 (after an independent check of the first run on the list against the filings):
//   diluted numerator  'Net income used in the computation of diluted earnings per share' (Spotify: 942 = 1,174 less 232 of
//                      fair-value gains on exchangeable notes) is its own line, net_income_diluted: the diluted EPS check
//                      and any EPS derived from it use it (foreign-statements.js).
//   discontinued       'Net income from discontinued operations' (disc_ops) and diluted EPS from continuing operations
//                      (eps_cont_diluted[_ads]) of a quarter (Sohu's Q2 2026: 0.03 a share of discontinued operations).
//   D&A                'Depletion', 'Depreciation and depletion' (Wheaton); a D&A line is read under an "adjusted ..."
//                      reconciliation heading too (D&A is the same figure there: Globant prints it only in such bridges).
const DA = /^(total )?(depreciation,? (depletion )?(and|&) amorti[sz]ation|depreciation (and|&) depletion|depletion)( expenses?| charges?)?$/i;
export function concept(heading, label) {
  const l = clean(label), ctx = `${heading} ${label}`;
  if (l && DA.test(l)) return 'da'; // (not one that holds impairment: the pattern is the whole label)
  // (POST-HOC 2026-12-02) a per-share figure of operating income is not EPS (a drone maker's 'Operating loss per share — diluted')
  if (/^operating (income|loss|profit|earnings)( \(loss\))? per\b/i.test(l)) return null;
  // (POST-HOC 2026-12-02) a share count printed in ADSs ('Diluted ADS equivalents', 'Shares used in computing earnings per
  // diluted ADS': a chip designer) is in ADS units, not ordinary shares; foreign-statements.js htmlExtracts multiplies it by
  // the ratio. A label that names the ordinary shares is a count of them, whatever EPS it is used for.
  if (/\bAD[SR]s?\b/.test(l) && /equivalents?$|outstanding$|^shares used|^weighted (average|avg\.?)/i.test(l) && !/ordinary|common|class [A-Z]\b|^(earnings|net|income|loss)/i.test(l))
    return /dilut/i.test(l) ? 'shares_diluted_ads' : 'shares_basic_ads';
  // ('Weighted average ADS outstanding' / 'Basic' / 'Diluted': Daqo)
  if (/^(basic|diluted)$/i.test(l) && /\bAD[SR]s?\b/.test(heading) && /weighted|outstanding|number of/i.test(heading) && !/ordinary|common|class [A-Z]\b|per AD[SR]|earnings|loss|income/i.test(heading))
    return /dilut/i.test(l) ? 'shares_diluted_ads' : 'shares_basic_ads';
  if (!l || /non-?(gaap|ifrs)|adjusted|pro ?forma|comprehensive|segment/i.test(ctx)) return null;
  const epsLike = /per (ordinary |common )?(share|ads|adr)\b|earnings per|income per|\beps\b/i;
  const count = /weighted|number of|shares used|shares outstanding/i;
  if (/^net (income|earnings|profit)( \(loss\))? (used|for use) (in|for) (the )?(computation|calculation) of diluted\b/i.test(l)) return 'net_income_diluted';
  if (/^net (income|earnings|profit|loss)( \(loss\))? from discontinued operations( attributable to (?!non-?controlling|minority)|$)/i.test(l)) return 'disc_ops';
  if (/dilut/i.test(l) && /continuing operations/i.test(l) && epsLike.test(l) && !count.test(l) && !/discontinued/i.test(l)) return /\bAD[SR]s?\b|ADR unit/i.test(ctx) ? 'eps_cont_diluted_ads' : 'eps_cont_diluted';
  if (/dilut/i.test(l) && !count.test(l) && !/used in|computation|continuing operations|discontinued/i.test(l) && (epsLike.test(l) || (/^diluted?\b/i.test(l) && epsLike.test(heading) && !count.test(heading))))
    return /\bAD[SR]s?\b|ADR unit/i.test(ctx) ? 'eps_diluted_ads' : 'eps_diluted';
  // (POST-HOC 2026-12-02: not the dilutive shares added to the basic count, 'Add: Dilutive impact of common shares related to the
  // RSU plan ...' 547 thousand: a gold miner)
  if (/dilut/i.test(l) && /weighted|shares|number of/i.test(ctx) && (count.test(l) || !epsLike.test(l)) && !/^(net|exchangeable|stock options|restricted|dilutive|effects?|add|plus|less)\b|\b(impact|effects?) of\b/i.test(l)) return 'shares_diluted';
  if (/\bbasic\b/i.test(l) && !/dilut/i.test(l) && /weighted|shares|number of/i.test(ctx) && (count.test(l) || !epsLike.test(l)) && !/^(net|effect)/i.test(l)) return 'shares_basic';
  // interest income (foreign-shariah.js): a gross interest line; a line that may hold other income (an upper bound); a
  // net figure (a floor of the interest only when it names interest alone)
  if (/^(total )?(bank )?interest (income|revenue)$|^interest income (on|from) (bank )?(deposits|cash|investments|financial assets)$/i.test(l)) return 'interest_income';
  if (/^(total )?(finance|financial) income$|^interest and (other|investment|dividend) income$|^interest income and other( income)?$|^investment income$/i.test(l)) return 'finance_income';
  if (/^interest (income|revenue),? net$|^net interest income$|^interest income \(expense\),? net$/i.test(l)) return 'interest_net';
  if (/^(total )?(net )?(sales )?(revenues?|sales|turnover)(, net)?( and other income)?$|^total net (sales|revenues?)$|^revenues? from (products and services|contracts with customers)$|^operating revenues?$|^(total )?metal (sales|revenues?)$|^income from voyages and related services$/i.test(l)) return 'revenue'; // (Kinross: 'Metal sales'; a container shipper's revenue line, POST-HOC 2026-12-02)
  // (POST-HOC 2026-12-02) revenue printed only as its parts from third and related parties, no total (Himax): their sum
  if (/^(net )?(revenues?|sales) (from|to) (third|related) part(y|ies)(, net)?$/i.test(l)) return 'revenue_party';
  if (/^(total )?(costs? of (revenues?|sales|products and services sold|goods sold))$/i.test(l)) return 'cost_of_revenue';
  if (/^gross (profit|margin)$/i.test(l)) return 'gross_profit';
  if (/^(total )?(operating (income|profit|earnings)|(income|profit|earnings) from operations|profit from operating activities)$/i.test(l)) return 'operating_income';
  // the EPS numerator, after preferred or mezzanine claims (Alibaba: 'Net income attributable to ordinary shareholders'
  // below 'Net income attributable to Alibaba Group Holding Limited'); the parent's net income where it is the only line
  // (POST-HOC 2026-12-02: '... attributable to ordinary shareholders of Example Inc.', the company named after it)
  if (/^net (income|earnings|profit|loss) attributable to (ordinary|common) (shareholders|stockholders)( of [A-Z][\w.,&' -]*)?$/i.test(l)) return 'net_income_common';
  // (not a 'Basic' / 'Diluted' row under an EPS heading that names the shareholders: GlobalFoundries' share counts)
  // (POST-HOC 2026-12-02: the row's own label may start with 'Profit' under another heading: Himax's 'Profit attributable to
  // Himax Technologies, Inc. stockholders' below 'Revenues')
  if (/attributable to/i.test(ctx) && /owners|shareholders|equity holders|stockholders|parent|ordinary|common/i.test(l + ' ' + heading) && (/net (income|earnings|profit|loss)|^(profit|loss)\b/i.test(ctx) || /^(profit|loss)\b/i.test(l)) && !/non-?controlling|minority/i.test(l) && !/^(basic|diluted)\b/i.test(l) && !epsLike.test(l)) return 'net_income_parent'; // (nor a per-share row: Global-e's, Kinross's basic EPS)
  // 'Net income (loss) attributable to Canadian Solar Inc.': the company by its name
  if (/^net (income|earnings|profit|loss)( \(loss\))? attributable to (?!non-?controlling|minority|redeemable|preferred)/i.test(l)) return 'net_income_parent';
  if (/^net (income|earnings|profit|loss)( for the (period|year))?$|^(profit|loss) for the (period|year)$/i.test(l)) return 'net_income';
  if (/^net cash\b.*\b(operating activities|operations)$|^cash (generated|provided) (by|from)( \(used in\))? operating activities$|^(net )?cash flows? (from|provided by|generated (from|by))( \(used in\))? operating activities$/i.test(l)) return 'ocf';
  const ppe = /^(property,? plant,? and equipment|property and equipment|fixed assets)$/i;
  if (/^(purchases?|acquisitions?|additions?|payments?)( for| of| to)?( (the )?(purchase|acquisition)s? of)? (property,? plant,? and equipment|property and equipment|fixed assets)$/i.test(l)
    || (ppe.test(l) && /^(purchases?|acquisitions?|payments? for)( of)?:?$/i.test(heading.trim()))) return 'capex'; // TSM: 'Acquisitions of:' / 'Property, plant and equipment'
  if (/^(purchases?|acquisitions?|additions?|payments? for)( of| to)? (other )?intangible assets$/i.test(l) || (/^(other )?intangible assets$/i.test(l) && /^(purchases?|acquisitions?|payments? for)( of)?:?$/i.test(heading.trim()))) return 'capex_intangible';
  if (/^capital expenditures?$/i.test(l)) return 'capex_other'; // an MD&A or free-cash-flow line, often not the statement's PP&E purchases (Cameco, Spotify)
  return null;
}
const MONEY = new Set(['revenue_party', 'da', 'net_income_diluted', 'disc_ops', 'net_income_common', 'revenue', 'cost_of_revenue', 'gross_profit', 'operating_income', 'net_income_parent', 'net_income', 'ocf', 'capex', 'capex_intangible', 'capex_other', 'interest_income', 'finance_income', 'interest_net']);

// A row's label and its numbers, each with the grid columns it sits in. '(1,234' + ')' is one negative number.
export function rowValues(cells) {
  const li = cells.findIndex((x) => x.t && num(x.t) === null && !/^[$€)%]$/.test(x.t));
  const vals = [];
  cells.forEach((x, i) => {
    if (i === li || !x.t) return;
    const v = num(x.t);
    if (v !== null) vals.push({ v, c0: x.c0, c1: x.c1, raw: x.t });
  });
  return { label: li < 0 ? '' : cells[li].t, vals };
}
export const isYear = (v) => Number.isInteger(v.v) && v.v >= 1990 && v.v <= 2100 && !/,/.test(v.raw);

// The header text over a figure's columns. A title row inside the table (one cell from the first column across the
// whole width: UMC's 'For the three-month and nine-month periods ended September 30, 2026 and 2025', 'September 30,
// 2026, December 31, 2025 and September 30, 2025') heads no column.
export function headerOver(tb, hdr) {
  const width = Math.max(...tb.rows.flat().map((c) => c.c1)) + 1;
  const title = (c) => c.c0 === 0 && c.c1 + 1 >= 0.8 * width && width > 2;
  return (v) => hdr.map((r) => r.filter((c) => c.t && !title(c) && c.c0 <= v.c1 && c.c1 >= v.c0).map((c) => c.t).join(' ')).filter(Boolean);
}

// All the statement figures in one document: [{concept, months, end, ccy, value, raw, scale, label, header, table}].
// opts.ccy is the reporting currency (from the company's 20-F/40-F XBRL); a column marked with another currency is a
// convenience translation and goes to `conv` instead.
// POST-HOC 2026-12-01: a table whose title (the text after the last sentence above it, or its own header rows) names a
// "Managerial" or non-GAAP / non-IFRS presentation gives no revenue (Nu's 'Managerial P&L', Total Revenue 6,258.5 against
// 5,820.4 in its condensed statement, put the Shariah path's revenue check off); its other lines are read as before. D&A
// printed on several lines of one table (Globant: in cost of revenue 12,675 and in SG&A 25,192) is their sum, a line
// printed twice with the same figure (two bridges) counted once, and a 'Total ...' line wins. A deck's text layer whose
// header the slide software scattered (deckTables) is read when the document has no tables at all.
const ALT_TITLE = /managerial|non-?(gaap|ifrs)\b/i, STATEMENT_TITLE = /consolidated (statements?|balance|income)|statements? of (income|operations|profit|comprehensive|earnings)|(income|operations|earnings) statements?/i;
const titleOf = (pre) => pre.split(/(?<=[a-z]{3}|\d)[.!?;]\s+(?=[A-Z0-9(])|:\s+(?=[A-Z0-9(])/).at(-1) ?? ''; // (not at 'U.S.' or 'S.A.')
export function extract(html, { fyeMonth = 12, ccy = null } = {}) {
  const facts = [], conv = [], noUnit = [], seen = new Set(), known = new Map();
  const tbs = tables(html);
  for (const tb of [...tbs, ...textTables(html), ...(tbs.length ? [] : deckTables(html))]) {
    let first = tb.rows.findIndex((r) => { const { label, vals } = rowValues(r); return label && vals.some((v) => !isYear(v)); });
    if (first < 1) continue;
    let heading = '';
    // a lone label just above the first figures is a section heading (TSM: 'NET INCOME ATTRIBUTABLE TO:'), not a header
    const lone = tb.rows[first - 1];
    if (first > 1 && lone.filter((c) => c.t).length === 1 && lone[0].t && !period(lone[0].t).months && !/\b20\d\d\b/.test(lone[0].t)) { heading = lone[0].t; first--; }
    const hdr = tb.rows.slice(0, first);
    // an annual statement often heads its columns with the year alone; the duration is in its title above
    const dur = [...tb.pre.matchAll(/\b(?:(?:three|six|nine|twelve)[- ]months?(?: periods?)?|years?) ended\b[^,.;()]*/gi)].at(-1)?.[0] ?? '';
    // a note headed '2026 | Three months' whose date is only in its title above ('... periods ended September 30, 2026')
    const endDay = /\bended\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2})\b/i.exec(tb.pre)?.[1];
    const all = `${tb.pre} ${hdr.flat().map((c) => c.t).join(' ')}`;
    const exceptShares = /except[^)]*\b(shares?|ADSs?)\b(?! amounts| data)|except (share|ADS)/i.test(all); // ('except ADS and per ADS data': Daqo)
    const title = `${titleOf(tb.pre)} ${hdr.flat().map((c) => c.t).join(' ')}`, altTitle = ALT_TITLE.test(title) && !STATEMENT_TITLE.test(title);
    const over = headerOver(tb, hdr);
    const rows = [];
    let prevLabel = '';
    // (POST-HOC 2026-12-01) a table cut into sections by product ('Copper' / 'Gold', each with its own 'Sales' line: a copper
    // miner's revenue note) gives no revenue from a line under such a section: it is that product's, not the company's
    const sections = tb.rows.slice(first).filter((r) => { const x = rowValues(r); return x.label && !x.vals.length; }).length;
    const partOf = (h) => sections >= 2 && h && !/:\s*$/.test(h) && !/revenue|sales|income|turnover|operations|continuing|statement|measures|metrics|financial|highlights|results|summary/i.test(h) && h.split(' ').length <= 3; // ('Financial measures:' heads the group's own revenue: a ride-hailing company's highlights)
    let block = 0; // (a label row naming a period starts another block of the table: Sea's 2025 segment rows below 2026's)
    // (POST-HOC 2026-12-02) a label row naming a duration inside the table ('For the nine months ended' under a retailer's three-month
    // revenue rows, with the same columns) heads the rows below it: a figure there is not the duration of the header above
    // (a retailer's nine months' 'Total net revenues' 971,688 had replaced the quarter's 309,593 as a larger total)
    let blockMonths = null;
    for (const r of tb.rows.slice(first)) {
      const { label, vals } = rowValues(r);
      // (POST-HOC 2026-12-02) a bare 'Attributable to:' heading under a profit line names that line's split (Nokia: 'Profit for
      // the period' then 'Attributable to:' / 'Equity holders of the parent'): the heading carries the profit line's name
      if (!vals.length) { if (label) { heading = /^attributable to:?$/i.test(clean(label)) && /profit|net (income|earnings|loss)|loss for the/i.test(prevLabel) ? `${prevLabel} attributable to:` : label; if (period(label).months || period(label).end) block++; if (period(label).months) blockMonths = period(label).months; } continue; }
      // 'Weighted average number of shares' right under the basic or diluted EPS line is that line's count (Tower)
      // (and a plain weighted count is the basic one: SK hynix's 'Weighted average number of outstanding ordinary shares')
      const c = concept(heading, label) ?? (/^weighted average (number of )?(outstanding )?(ordinary |common )?shares( outstanding)?$/i.test(clean(label)) ? (/^diluted\b/i.test(prevLabel) ? 'shares_diluted' : 'shares_basic') : null);
      prevLabel = label;
      if (!c || (c === 'revenue' && (altTitle || partOf(heading)))) continue;
      const own = /\((?:in )?(thousands?|millions?)( shares)?\)|\((000'?s|'000)\)/i.exec(`${heading} ${label}`);
      for (const v of vals) {
        const hs = over(v), header = hs.join(' ');
        if (!hs.length || /^(%|percent|change|inc(rease)?\b|dec(rease)?\b(?![\s.]*\d)|yoy|qoq|note)/i.test(hs.at(-1))) continue; // ratio, change and note columns
        // (POST-HOC 2026-12-02) in a table with a 'Notes' column, a whole number up to 60 on a per-share row is the note's number
        // where the cells sit off the header's columns (a payments company's 'Diluted Earnings per share | 14 | 0.56 | ...' read 14)
        if (/^eps/.test(c) && /^\d{1,2}$/.test(v.raw) && +v.raw <= 60 && /\bnotes?\b/i.test(hdr.flat().map((x) => x.t).join(' '))) continue;
        let p = period(header, fyeMonth);
        // (a date the column gives itself wins over the title's: Sigma Lithium's '3/31/2025' under '... ended March 31 2026 and 2025')
        if (!p.months && dur && /\b20\d\d\b/.test(header)) { const q = period(`${dur} ${header}`, fyeMonth); p = { ...q, end: p.end ?? q.end }; }
        if (p.months && !p.end && endDay && /\b20\d\d\b/.test(header)) p = period(`${endDay} ${header}`, fyeMonth);
        // TSM's annual statements: 'STATEMENTS OF COMPREHENSIVE INCOME' over columns '2025' '2024', no duration anywhere
        const yOnly = /^\D*\b(20\d\d)\b\D*$/.exec(header);
        if (!p.months && yOnly && /statements? of (consolidated )?(comprehensive )?(income|operations|cash flows|profit or loss|earnings)/i.test(tb.pre))
          p = period(`year ended ${['', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][fyeMonth]} ${lastDay(+yOnly[1], fyeMonth)} ${yOnly[1]}`, fyeMonth);
        if (blockMonths && p.months && p.months !== blockMonths) continue;
        if (p.months && p.end) rows.push({ c, v, p, label, header, own, r: tb.rows.indexOf(r), block });
      }
    }
    // (POST-HOC 2026-12-02) a row labelled as a loss ('Net loss', 'Net loss attributable to ordinary shareholders', 'Net loss
    // per share') whose figures in every period column are printed without brackets or a minus is a loss shown as a positive
    // amount (an electric-car maker's key results: 'Net loss | 0.87 | 1.34 | 0.38'): its figures are losses, negative. A loss row with any
    // bracketed figure keeps its signs (the usual style: '(1,337,064)').
    const LOSS = /^(basic (and|&) diluted |diluted |basic )?(net )?loss(es)?\b/i, flip = new Set();
    for (const r of new Set(rows.map((x) => x.r))) {
      const xs = rows.filter((x) => x.r === r);
      if (LOSS.test(clean(xs[0].label)) && !/income|profit|earnings|gain/i.test(xs[0].label) && /^(net_income|eps)/.test(xs[0].c) && xs.every((x) => x.v.v > 0 && !/[(−-]/.test(x.v.raw))) flip.add(r);
    }
    for (const x of rows) if (flip.has(x.r)) x.v = { ...x.v, v: -x.v.v, raw: `${x.v.raw} (a loss printed as a positive amount)` };
    // the table's unit: stated above it, else the one that makes a figure it shares with an earlier statement of this
    // document equal (Cameco's EPS note repeats the thousands of the income statement without saying so), else units
    let scale = scaleOf(hdr.flat().map((c) => c.t).join(' ')) ?? scaleOf(tb.pre) ?? currencyOnly(hdr.flat().map((c) => c.t).join(' '), tb.pre), unit = scale ? 'stated' : null;
    if (!scale) for (const x of rows) {
      const k = MONEY.has(x.c) && known.get(`${x.c}|${x.p.months}|${x.p.end}`) / x.v.v;
      if ([1, 1e3, 1e6, 1e9].includes(k)) { scale = k; unit = 'anchored'; break; }
    }
    scale ??= 1;
    for (const { c, v, p, label, header, own, r, block } of rows) {
      let k = MONEY.has(c) ? scale : /^shares_/.test(c) ? (own ? (/^m/i.test(own[1] ?? '') ? 1e6 : 1e3) : exceptShares ? 1 : scale) : 1;
      if (/^shares_/.test(c) && k > 1 && v.v * k > 2e11) k = 1; // a count printed in units under a 'millions, except per share' title (STMicro)
      const f = { concept: c, months: p.months, end: p.end, ccy: p.ccy ?? ccy, value: +(v.v * k).toPrecision(15), raw: v.raw, scale: k, label, header, table: tb.n };
      if (!unit && MONEY.has(c)) { noUnit.push(f); continue; } // an amount whose unit the document does not give is not used
      const isConv = !!(p.ccy && ccy && p.ccy !== ccy), key = `${c}|${p.months}|${p.end}`;
      // a revenue total below its parts in the same table wins over them (STMicro: 'Net sales' 3,748 + 'Other revenues' 9 =
      // 'NET REVENUES' 3,757)
      const part = (c === 'revenue' || c === 'da' || c === 'revenue_party') && (isConv ? conv : facts).find((x) => x.table === tb.n && x.concept === c && x.months === p.months && x.end === p.end);
      if (part && c === 'revenue_party') { if (!part.rows.includes(r)) { part.rows.push(r); Object.assign(part, { value: +(part.value + f.value).toPrecision(15), label: `${part.label} + ${label}` }); } continue; }
      if (c === 'revenue_party') f.rows = [r];
      if (part && c === 'revenue' && f.value > part.value) { Object.assign(part, f); if (!isConv) known.set(key, f.value); continue; }
      // ponytail: D&A lines of one table are summed by distinct figure; two functional lines of the same amount count once
      if (part && c === 'da') {
        if (part.rows.includes(r) || part.block !== block) continue; // (another column of the same row: Sea's segments beside its consolidated D&A; another block)
        part.rows.push(r);
        if (!part.total && /^total\b/i.test(clean(label))) Object.assign(part, f, { total: true, parts: [f.value] });
        else if (!part.total && !part.parts.includes(f.value)) Object.assign(part, { value: +(part.value + f.value).toPrecision(15), label: `${part.label} + ${label}`, parts: [...part.parts, f.value] });
        if (!isConv) known.set(key, part.value);
        continue;
      }
      if (c === 'da') Object.assign(f, { parts: [f.value], rows: [r], block, ...(/^total\b/i.test(clean(label)) ? { total: true } : {}) });
      if (seen.has(`${key}|${isConv}`)) {
        // (POST-HOC 2026-12-02) unless the earlier figure is the same one rounded to a coarser unit: an electric-car maker's key results print
        // 'Total revenues 24.28' (RMB billions) above the statement's 24,276,048 (thousands); the finer figure replaces it
        const o = (isConv ? conv : facts).find((x) => `${x.concept}|${x.months}|${x.end}` === key);
        const dec = (x) => (/\./.test(x.raw) ? x.raw.split('.')[1].replace(/\D/g, '').length : 0);
        if (o && MONEY.has(c) && o.scale > f.scale && Math.abs(o.value - f.value) <= 0.5001 * o.scale * 10 ** -dec(o)) { Object.assign(o, f); if (!isConv) known.set(key, f.value); }
        continue; // the first statement in the document wins (later: notes, SBC splits, non-GAAP bridges)
      }
      seen.add(`${key}|${isConv}`); (isConv ? conv : facts).push(f);
      if (!isConv) known.set(key, f.value);
    }
  }
  // the parts' sum is the revenue where the document prints no revenue line for the period
  for (const list of [facts, conv]) for (const x of list.filter((y) => y.concept === 'revenue_party')) {
    if (!list.some((y) => y.concept === 'revenue' && y.months === x.months && y.end === x.end)) list.push({ ...x, concept: 'revenue', label: `${x.label} (the parts, no total printed)` });
  }
  return { facts: facts.filter((x) => x.concept !== 'revenue_party'), conv: conv.filter((x) => x.concept !== 'revenue_party'), noUnit };
}

// ADS ratio stated in a document: '4 ordinary shares equals 1 ADS', 'each ADS represents five ordinary shares'
// POST-HOC 2026-12-01 (second round, the 11 ADSs whose ratio was not found): a figure run into the verb ('each
// representing5 ordinary shares', Daqo's cover), 'each of which represents' (Himax), 'series A share' (Vista), the space
// before a comma ('American Depositary Shares , each representing five-ninths of one share of Common Stock': SK Telecom)
// and fractions in ninths; a number with thousands separators ('104,078,642 ADSs, representing 208,157,284 common shares',
// a holding) is never a ratio; a bracket after the ADS's name ('ADSs (evidenced by American Depositary Receipts, or ADRs),
// each representing two Common Shares': Petrobras, Vale).
const WORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
export function adsRatio(t) {
  // the shares: 'ordinary shares', 'Class A ordinary shares' (JD, Baidu), 'one B Share' (Novo Nordisk's ADRs), 'series A share'
  const SH = '(?:(?:class |series )?[A-Z] )?(?:ordinary |common )?shares?';
  const N = '(\\w+)(?![,.]\\d)';
  const m = new RegExp(`${N} ${SH} (?:equals?|=|represents?) (?:one|1) ADS`, 'i').exec(t)
    ?? new RegExp(`(?:each|one|1) (?:ADS|ADR|American depositary share)s? (?:unit )?(?:represents?|representing|equals?|=)\\s*${N} ${SH}`, 'i').exec(t)
    ?? new RegExp(`(?:ADSs?|ADRs?|American depositary (?:shares?|receipts?))\\)?\\s*,?\\s*each(?: of which)? (?:representing|represents)\\s*${N} ${SH}`, 'i').exec(t);
  if (!m) {
    // 'each representing one-tenth of a common share' (SK hynix), 'five-ninths of one share of Common Stock' (SK Telecom)
    const f = /(?:ADSs?|ADRs?|American depositary shares?)\s*,?\s*(?:each(?: of which)? )?(?:representing|represents) (one|two|three|four|five|six|seven|eight)[- ](half|third|quarter|fourth|fifth|tenth|twentieth|ninth)s? of (?:a|an|one) (?:ordinary |common )?share/i.exec(t);
    return f ? WORD[f[1].toLowerCase()] / { half: 2, third: 3, quarter: 4, fourth: 4, fifth: 5, tenth: 10, twentieth: 20, ninth: 9 }[f[2].toLowerCase()] : null;
  }
  return WORD[m[1].toLowerCase()] ?? (+m[1] || null);
}

// POST-HOC 2026-12-01 (second round): the ratio an annual report (20-F) states, for a cover whose XBRL title names the
// ADSs without it (BP, Nokia, Rio Tinto ...): the Section 12(b) table of its cover page first ('American Depositary Shares
// ..., each representing two Common Shares'), else every sentence of the document that states a ratio in the present
// tense, when they all agree. A sentence about a change of ratio ('from one ADS representing one ordinary share to one ADS
// representing two'), or about the past ('instead of', 'prior to', 'previously', 'until'), is not read. { k, quote } or
// null (none stated, or two that disagree).
export function adsFromAnnual(t) {
  const cover = /Section 12\(b\)([\s\S]{0,3000}?)Section 12\(g\)/i.exec(t)?.[1] ?? '';
  const k0 = adsRatio(cover);
  if (k0) return { k: k0, quote: `20-F cover, Section 12(b): ${(/[^.]{0,120}(?:depositary|\bADSs?\b)[^.]{0,160}/i.exec(cover)?.[0] ?? cover.slice(0, 200)).trim()}` };
  const found = [];
  for (const s of t.split(/(?<=[.;])\s+/)) {
    if (s.length > 600 || !/\b(?:ADSs?|ADRs?|American depositary (?:shares?|receipts?))\b/i.test(s) || !/\brepresent(?:s|ing)?\b|\bequals?\b/i.test(s)) continue;
    if (/\bratio\b[^.]*\bfrom\b|\binstead of\b|\bprior to\b|\bpreviously\b|\buntil\b|\bchange[ds]?\b/i.test(s)) continue;
    const k = adsRatio(s);
    if (k) found.push({ k, quote: s.trim().slice(0, 300) });
  }
  return found.length && found.every((x) => x.k === found[0].k) ? { k: found[0].k, quote: `20-F: ${found[0].quote}` } : null;
}

// A 52/53-week period end (ASML's Sep 27) and a press release's 'Q3 2026' name the same quarter: both go to the
// nearest month end.
export const snap = (end) => {
  const d = new Date(`${end}T00:00:00Z`), day = d.getUTCDate();
  if (day > 10 && day < 20) return end;
  if (day <= 10) d.setUTCDate(0); else d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};

// Facts from many documents -> one value per (concept, months, end). A document's rank orders sources first (0: the
// company's own 6-K statements; 1: SEC's XBRL of the 20-F, which TSM prepares on another basis, IFRS as issued by the
// IASB, than its Taiwan-IFRS quarters), then the finer figure wins (thousands over a press release's rounded millions),
// then the later document (a restated comparative). Every other source that agrees within its own rounding is counted
// in `agree`; one that does not is listed in `disagree`.
export function merge(docs) {
  const by = new Map();
  for (const d of docs) for (const f of d.facts) {
    const end = snap(f.end), key = `${f.concept}|${f.months}|${end}`;
    (by.get(key) ?? by.set(key, []).get(key)).push({ ...f, end, endReported: f.end, doc: d.doc, filed: d.filed, rank: d.rank ?? 0 });
  }
  const out = [];
  for (const list of by.values()) {
    list.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.scale - b.scale || (b.filed > a.filed ? 1 : b.filed < a.filed ? -1 : 0));
    const tol = (x) => (x.concept.startsWith('eps') ? 0.0051 : 0.5001 * x.scale * (/\./.test(x.raw) ? 10 ** -(x.raw.split('.')[1].replace(/\D/g, '').length) : 1));
    const same = (a, b) => Math.abs(a.value - b.value) <= tol(a) + tol(b);
    // among the equally good sources the value most documents print wins, the latest on a tie: TSM's 4Q25 release
    // printed 4Q24 operating income as 452,713 where its 4Q24 and 1Q25 releases (and the annual) have 425,713
    const top = list.filter((x) => (x.rank ?? 0) === (list[0].rank ?? 0) && x.scale === list[0].scale);
    const best = top.reduce((b, x) => (top.filter((y) => same(x, y)).length > top.filter((y) => same(b, y)).length ? x : b), top[0]);
    const others = list.filter((x) => x !== best), agree = others.filter((x) => same(x, best));
    out.push({ ...best, sources: list.length, agree: agree.length, disagree: others.filter((x) => !agree.includes(x)).map((x) => ({ value: x.value, doc: x.doc, label: x.label, header: x.header, table: x.table, raw: x.raw, scale: x.scale, filed: x.filed, endReported: x.endReported })) });
  }
  return out;
}

// Quarter values from merged facts: a reported three-month figure, else the difference of two cumulative ones of the
// same fiscal year (9M - 6M, 12M - 9M: TSM's and Spotify's cash flows, Q4 from the annual), marked derived. Per-share
// figures and share counts are never derived by subtraction.
const addM = (end, m) => { const d = new Date(`${end}T00:00:00Z`); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, lastDay(d.getUTCFullYear(), d.getUTCMonth() + 1)); };
const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 10 * 864e5; // 52/53-week years end a few days apart
export function quarterly(merged) {
  const q = new Map();
  const find = (c, m, end) => merged.find((x) => x.concept === c && x.months === m && near(x.end, end));
  for (const x of merged) if (x.months === 3) q.set(`${x.concept}|${x.end}`, { ...x, derived: false });
  for (const x of merged) {
    if (x.months === 3 || !MONEY.has(x.concept)) continue;
    const prev = find(x.concept, x.months - 3, addM(x.end, -3));
    const key = `${x.concept}|${x.end}`;
    if (prev && ![...q.keys()].some((k) => k.startsWith(`${x.concept}|`) && near(k.split('|')[1], x.end)))
      q.set(key, { concept: x.concept, months: 3, end: x.end, ccy: x.ccy, value: +(x.value - prev.value).toPrecision(15), derived: `${x.months}M - ${prev.months}M`, from: [x.doc, prev.doc] });
  }
  return [...q.values()].sort((a, b) => a.end.localeCompare(b.end) || a.concept.localeCompare(b.concept));
}

// One company's documents: every 6-K of at least minSize bytes filed since `since`, each .htm in it (up to 8 MB),
// read with extract(). get(url, json) is the SEC fetch (scripts/shariah/sec-lib.js getter()); nothing else goes out.
// ponytail: picks 6-Ks by size, not by content; a results 6-K under 150 KB is missed (lower minSize, more fetches).
export function collect(cik, get, { ccy, fyeMonth = 12, since = '2024-10-01', minSize = 150e3, maxFilings = 60 } = {}) {
  const r = get(`https://data.sec.gov/submissions/CIK${cik}.json`).filings.recent, docs = [];
  const picks = r.form.map((f, i) => i).filter((i) => /^6-K/.test(r.form[i]) && r.filingDate[i] >= since && r.size[i] >= minSize).slice(0, maxFilings);
  for (const i of picks) {
    const base = `https://www.sec.gov/Archives/edgar/data/${+cik}/${r.accessionNumber[i].replace(/-/g, '')}/`;
    for (const it of get(`${base}index.json`)?.directory?.item ?? []) {
      if (!/\.htm$/i.test(it.name) || /index|^R\d+\.htm$/i.test(it.name) || +it.size > 8e6) continue; // (R*.htm: SEC's XBRL viewer pages)
      const html = get(base + it.name, false);
      if (!html || /standalone|parent company only/i.test(text(html.slice(0, 20000)))) continue; // the group, not the parent alone
      const { facts, conv } = extract(html, { ccy, fyeMonth });
      if (facts.length) docs.push({ doc: base + it.name, accession: r.accessionNumber[i], filed: r.filingDate[i], facts, conv: conv.length, adsRatio: adsRatio(text(html)) });
    }
  }
  return docs;
}

// Quarters in the shape of TradingView's saved quarterly data ({labels: ['Q3 2026'], series: {revenue: [{value}]}}),
// in the reporting currency (ccy says which) with each value's source; EPS per ADS when the ADS ratio is given.
export function fq(quarters, { ccy, fyeMonth = 12, ads = null } = {}) {
  const ends = [...new Set(quarters.map((x) => x.end))].sort();
  const at = (c, e) => quarters.find((x) => x.concept === c && x.end === e);
  const cell = (x, k = 1) => (x ? { value: x.value * k, derived: x.derived || false, source: x.derived ? x.from : `${x.doc} | table ${x.table} | ${x.label} | ${x.header}` } : null);
  const series = { revenue: [], gross_profit: [], operating_income: [], net_income: [], eps: [], shares_diluted: [], ocf: [], capex: [], fcf: [] };
  for (const e of ends) {
    const ocf = at('ocf', e), capex = at('capex', e);
    series.revenue.push(cell(at('revenue', e))); series.gross_profit.push(cell(at('gross_profit', e))); series.operating_income.push(cell(at('operating_income', e)));
    series.net_income.push(cell(at('net_income_parent', e) ?? at('net_income', e)));
    series.eps.push(at('eps_diluted_ads', e) ? cell(at('eps_diluted_ads', e)) : cell(at('eps_diluted', e), ads ?? 1));
    series.shares_diluted.push(cell(at('shares_diluted', e))); series.ocf.push(cell(ocf)); series.capex.push(cell(capex));
    series.fcf.push(ocf && capex ? { value: ocf.value - Math.abs(capex.value), derived: 'ocf - capex' } : null);
  }
  const label = (e) => { const [y, m] = e.split('-').map(Number), k = (m - fyeMonth + 12) % 12 || 12; return `Q${Math.ceil(k / 3)} ${m > fyeMonth ? y + 1 : y}`; };
  return { ccy, eps: ads ? `per ADS (${ads} shares)` : 'per share', labels: ends.map(label), ends, series };
}
