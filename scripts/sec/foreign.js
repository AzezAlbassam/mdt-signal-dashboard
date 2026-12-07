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
      // (POST-HOC 2026-12-06, sixth round) an empty cell written '<td />' (inline XBRL) is a cell: it opened one that swallowed
      // the next, so a miner's figures slid one column left under the Note column (as programmes.js P2)
      for (const x of tr.matchAll(/<t([dh])\b([^>]*?)(?:\/>|>([\s\S]*?)<\/t\1>)/gi)) {
        while (down[c] > 0) c++;
        const span = +(/colspan\s*=\s*["']?(\d+)/i.exec(x[2])?.[1] ?? 1), rs = +(/rowspan\s*=\s*["']?(\d+)/i.exec(x[2])?.[1] ?? 1);
        for (let k = c; k < c + span; k++) down[k] = rs; // this row's own count is taken off below
        cells.push({ t: text(x[3] ?? ''), c0: c, c1: c + span - 1 }); c += span;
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
    label = label.replace(/\s*(?:\.{3,}|…+)[\s\d,]*$/, ''); // (dot leaders and a note number: POST-HOC 2026-12-06)
    const m = split && (/^(.*\S)\s+(basic|diluted)$/i.exec(label) ?? /^((?:[Bb]asic|[Dd]iluted) (?:earnings|net income|income|loss) per (?:ordinary )?(?:share|ADS))\s+([A-Z].*)$/.exec(label));
    if (m && !/:$/.test(m[1])) { rows.push([{ t: m[1], c0: 0, c1: 0 }]); label = m[2]; }
    rows.push([{ t: label, c0: 0, c1: 0 }, ...figs.map((t, i) => ({ t, c0: i + 1, c1: i + 1 }))]);
  };
  const flush = () => {
    if (run.length === n || (run.length === n + 1 && /^\d{1,2}$/.test(run[0]))) push([...lab, ...run.slice(0, run.length - n)].join(' '), run.slice(-n));
    else if (run.length) rows.push([{ t: '?', c0: 0, c1: 0 }]); // figures that do not fit the columns: drop the row, reset the heading
    else if (lab.length) rows.push([{ t: lab.join(' '), c0: 0, c1: 0 }]);
    lab = []; run = [];
  };
  const SECTION = /^cash flows? (from|used in|provided by) (operating|investing|financing) activities$/i;
  for (const t of body.split(' ').filter(Boolean)) {
    if (/^(\$|US\$|C\$|€|£)$/.test(t)) continue; // (POST-HOC 2026-12-06: 'Diluted ... 18 $ (0.19) $ (0.25)', a payments company's text layer)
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
    // (POST-HOC 2026-12-06: or 'USD millions, except per share amounts' right before the dates, a payments company's interim report)
    const unit = /\((?:amounts )?in [^)]*\)/i.exec(b)?.[0] ?? /\b(?:USD|EUR)\s+(?:thousands|millions|billions)\b/i.exec(b.slice(Math.max(0, cl[0].index - 200), cl[0].index))?.[0] ?? '';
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
  // (POST-HOC 2026-12-02, third round) 'Period from January 1, through September 30, 2025': the end is the date after 'through'
  // and 'Period from April 1, through June 30, 2026' is three months: the months from the first of its first month to the end of its last
  const thru = /\bthrough\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2} 20\d\d)\b/i.exec(s);
  const from = thru && /\bfrom (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? 1 through (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}) (20\d\d)\b/i.exec(s);
  if (from && +from[3] === lastDay(+from[4], mon(from[2]))) months = ((mon(from[2]) - mon(from[1]) + 12) % 12) + 1;
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b(?: (20\d\d)\b|\/(\d\d)\b|.*?\b(20\d\d)\b)/i.exec(thru ? thru[1] : s);
  const dm = /\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (20\d\d)\b/i.exec(s);
  const qy = /\bQ([1-4])[ -]?(?:FY)?'?(\d{2}|20\d\d)\b|\b([1-4])Q[ -]?'?(\d{2}|20\d\d)\b|\b(20\d\d) Q([1-4])\b/i.exec(s);
  const nd = /\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\/(20\d\d)\b/.exec(s);
  const my = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (20\d\d)\b/i.exec(s); // Sigma Lithium's '3/31/2026' (month first)
  // (POST-HOC 2026-12-02, third round) a column headed by a month alone, '09/2026' beside '3Q26' (a Brazilian telecom's statements):
  // the months from the fiscal year's start to the end of that month
  // (and 'March 2026' alone beside 'March 2025', its first quarter's statements): only where that is the fiscal year's first
  // three months, the one reading that is not ambiguous; a later month gives the end alone (a quarter or the months to date)
  const mo = !nd && !/\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+20\d\d\s*$/i.test(s) && (/^\s*(0[1-9]|1[0-2])\/(20\d\d)\s*$/.exec(s) ?? (/(?:^|\s)(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (20\d\d)\s*$/i.exec(s)?.slice(0, 3).map((x, k) => (k === 1 ? String(mon(x)) : x))));
  // (POST-HOC 2026-12-07: a duration in words over the month wins, 'Quarter ended Sep 2026' and 'Six months ended June 2026', a gold
  // miner's releases and interim report; the month alone gave the nine and six months no duration)
  if (mo) { const m = +mo[1], y = +mo[2], ytd = ((m - fyeMonth + 11) % 12) + 1; return { months: months ?? (ytd === 3 || ytd === 12 ? ytd : null), end: iso(y, m, lastDay(y, m)), ccy: null }; }
  // (POST-HOC 2026-12-02) a span of months ('2025 Oct-Dec', 'Jan-Sep 2026': a tanker owner's columns) is that many months to the
  // end of its last month; it was read as the year from the title's 'year ended'
  const rg = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*[-–]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/i.exec(s), ry = /\b(20\d\d)\b/.exec(s);
  // (POST-HOC 2026-12-02, third round) a span of quarters ('Q1-Q3\'25', 'Recast Q1-Q4\'25': a telecom maker's columns) is that many
  // quarters to the end of the last one; it was read as a quarter
  const qq = /\bQ([1-4])\s*[-–]\s*Q([1-4])[ -]?'?(\d{2}|20\d\d)\b/i.exec(s);
  if (qq && +qq[2] > +qq[1]) {
    const q = +qq[2], fy = y4(qq[3]), m = ((fyeMonth + 3 * q - 1) % 12) + 1, y = m > fyeMonth ? fy - 1 : fy;
    return { months: (q - +qq[1] + 1) * 3, end: iso(y, m, lastDay(y, m)), ccy: /US\$|\bUSD\b/i.test(s) ? 'USD' : /€|\bEUR\b/.test(s) ? 'EUR' : null };
  }
  // (POST-HOC 2026-12-02, third round) a span with its days, 'Jan 1 - Jun, 30 2025' (a German machine maker's half years): the months
  // from the first to the last; it was read as a year ending on 1 January
  const rd = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? 1\s*[-–]\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\s+(20\d\d)\b/i.exec(s);
  if (rd && +rd[3] === lastDay(+rd[4], mon(rd[2]))) { const a = mon(rd[1]), b = mon(rd[2]); return { months: ((b - a + 12) % 12) + 1, end: iso(+rd[4], b, +rd[3]), ccy: null }; }
  if (rg && ry && !md && !dm) { const a = mon(rg[1]), b = mon(rg[2]); months = ((b - a + 12) % 12) + 1; end = iso(+ry[1], b, lastDay(+ry[1], b)); }
  else if (md) end = iso(y4(md[3] ?? md[4] ?? md[5]), mon(md[1]), +md[2]);
  else if (dm) end = iso(+dm[3], mon(dm[2]), +dm[1]);
  else if (nd) end = iso(+nd[3], +nd[1], +nd[2]);
  // (POST-HOC 2026-12-07) a duration and a month with its year but no day ('Quarter ended Sep 2026 Unaudited', the same miner's
  // header cells stacked over its 'Unaudited' row): the month's last day
  else if (months && my) end = iso(+my[2], mon(my[1]), lastDay(+my[2], mon(my[1])));
  else if (qy) {
    const q = +(qy[1] ?? qy[3] ?? qy[6]), fy = y4(qy[2] ?? qy[4] ?? qy[5]);
    const m = ((fyeMonth + 3 * q - 1) % 12) + 1, y = m > fyeMonth ? fy - 1 : fy; // quarter q of the fiscal year ending in fyeMonth of fy
    end = iso(y, m, lastDay(y, m)); months ??= 3;
  } else if (/\b(first|second|third|fourth) quarter (20\d\d)\b/i.test(s)) { // (POST-HOC 2026-12-06, fifth round: an oil major's 'Third quarter 2026')
    const [, o, fy] = /\b(first|second|third|fourth) quarter (20\d\d)\b/i.exec(s), q = ['first', 'second', 'third', 'fourth'].indexOf(o.toLowerCase()) + 1;
    const m = ((fyeMonth + 3 * q - 1) % 12) + 1, y = m > fyeMonth ? +fy - 1 : +fy;
    end = iso(y, m, lastDay(y, m)); months = 3;
  } else if (/\b(3|6|9|12)M[ -]?(20\d\d)\b/.test(s) || /^\s*(three|six|nine|twelve) months (20\d\d)\s*$/i.test(s)) { // Novo Nordisk's '9M 2026': the months from the fiscal year's start (and 'Nine months 2026', POST-HOC 2026-12-06)
    const w = /^\s*(three|six|nine|twelve) months (20\d\d)\s*$/i.exec(s), [, n, fy] = w ? [, { three: 3, six: 6, nine: 9, twelve: 12 }[w[1].toLowerCase()], w[2]] : /\b(3|6|9|12)M[ -]?(20\d\d)\b/.exec(s), m = ((fyeMonth + +n - 1) % 12) + 1, y = m > fyeMonth ? +fy - 1 : +fy;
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
const SCALE = /(?:\bin|\bof|\(|\$|\bunit:?|\bRMB|\bUSD|\bEUR|€|\bCdn|\beuros?|\bdollars?)\s*(?:NT\$|US\$|RMB|€|\$|Cdn)?\s*(thousand|million|billion)s?\b/gi;
export function scaleOf(s) {
  // (POST-HOC 2026-12-02, third round) the unit an 'except ...' clause gives the share counts is not the amounts': '($ in
  // millions, except for share amounts which are reflected in thousands and per share data)' (a ride-hailing company's
  // statements, read in thousands: its 2025 revenue of $3,370 million came out $3.37 million)
  s = s.replace(/(\([^()]*?)\bexcept\b[^()]*\)/gi, '$1)'); // (inside the brackets only: not 'except as required under applicable law')
  const m = [...s.matchAll(SCALE)].at(-1);
  if (m) return { thousand: 1e3, million: 1e6, billion: 1e9 }[m[1].toLowerCase()];
  // a currency code before the unit: Novo Nordisk's 'DKK million' (the last one stated, as above)
  const iso = [...s.matchAll(/\b(?:DKK|EUR|USD|GBP|CHF|SEK|NOK|JPY|KRW|TWD|HKD|CNY|RMB|CAD|AUD|BRL|MXN|INR|ZAR|MYR|SGD)\s+(thousand|million|billion)s?\b/g)].at(-1);
  if (iso) return { thousand: 1e3, million: 1e6, billion: 1e9 }[iso[1]];
  // (POST-HOC 2026-12-07) the unit as a bare capitalised word heading a header cell: 'Thousands, except share counts and
  // per-share amounts', 'Thousands | December 31, 2025' (a software company's quarterly statements); not 'Thousands of
  // shares' (a count)
  const bare = /(?:^|\s)(Thousands|Millions|Billions)\b(?!\s+of\b)/.exec(s);
  if (bare) return { Thousands: 1e3, Millions: 1e6, Billions: 1e9 }[bare[1]];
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
// (POST-HOC 2026-12-02, third round) a mark in the text above that the previous table's figures follow is that table's row
// label, not this table's title: an electric-car maker's '... basic and diluted (USD) (0.03 ) 0.02 0.01 0.00' just above its
// non-GAAP reconciliation in thousands made its 'Net profit 282,718' whole yuan
const CUR_ONLY = /\((?:amounts |all amounts )?(?:(?:expressed |stated )?in )?(?:US\$|USD|U\.S\. ?dollars?|RMB|HK\$|C\$|S\$)\s*(?:[,)]|except\b)|\bexpressed in (?:US\$|USD|U\.S\. dollars?)\b/gi;
export function currencyOnly(hdrText, pre) {
  if (new RegExp(CUR_ONLY.source, 'i').test(hdrText)) return 1;
  const p = pre.slice(-200), m = [...p.matchAll(CUR_ONLY)].at(-1);
  if (!m) return null;
  const figures = p.slice(m.index + m[0].length).match(/\(\s*\d[\d,]*(?:\.\d+)?\s*\)|\b\d[\d,]*\.\d+\b/g) ?? [];
  return figures.length >= 2 ? null : 1;
}

// POST-HOC 2026-12-02 (third round): the currency a document's own unit phrases name, where they name one clearly: 'in millions
// of reais', 'R$ million', 'In reais' against 'millions of dollars', 'US$ million' (an oil major and a miner file the same
// statements in reais and in dollars; their reais documents were read as dollars, 490,829 million of revenue against the
// 20-F's 91,416). 'BRL' or 'USD' when one side has at least 5 phrases and three times the other's, else null.
// (POST-HOC 2026-12-02, fourth round) and Canadian dollars: a lithium miner presented its statements in CAD until 2024 and in US
// dollars since 1 January 2025 ('Expressed in thousands of Canadian dollars' against '... of United States dollars'); its CAD
// documents were read as dollars, so a year in CAD was paired with nine months in USD
export function unitCurrency(t) {
  const brl = (t.match(/\b(thousands|millions|billions) of (brazilian )?reais\b|\bR\$ ?(thousands?|millions?|billions?|mm|bn)\b|\bin reais\b/gi) ?? []).length;
  const usd = (t.match(/\b(thousands|millions|billions) of (u\.?\s?s\.? |united states )?dollars\b|\bUS\$ ?(thousands?|millions?|billions?|mm|bn)\b|\bUSD ?(thousands?|millions?|billions?)\b/gi) ?? []).length;
  const cad = (t.match(/\b(thousands|millions|billions) of canadian dollars\b|\bC\$ ?(thousands?|millions?|billions?)\b|\bCAD ?(thousands?|millions?|billions?)\b|\bin canadian dollars\b/gi) ?? []).length;
  const n = { BRL: brl, USD: usd, CAD: cad };
  return Object.keys(n).find((k) => n[k] >= 5 && Object.keys(n).every((o) => o === k || n[k] >= 3 * n[o])) ?? null;
}

// Which line a row is. ctx = the section heading above it + its own label (TSM: 'NET INCOME ATTRIBUTABLE TO:' +
// 'Shareholders of the parent'; PDD: 'Earnings per ADS (4 ordinary shares equals 1 ADS):' + '-Diluted').
export const clean = (l) => l.replace(/\s*(?:\.{3,}|…+)[\s\d,]*$/, '').replace(/\(notes? [^)]*\)/gi, '').replace(/^[-–—•\s]+/, '') // (dot leaders and the note numbers after them: POST-HOC 2026-12-06)
  .replace(/\s*\/?\s*\((loss|losses|income|gain|unaudited)\)\s*|\s*\/\s*(loss|income)\b/gi, ' ') // 'Net income/(loss)', 'Profit/loss'
  .replace(/[:\s]+$/, '').replace(/\s+\d$|\s*\(\d{1,2}\)$|\s*\([a-z]\)$/, '').trim(); // (POST-HOC 2026-12-02: and '(3)', a footnote: 'Weighted number of outstanding shares(3)')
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
const ASSETS = "(property,? plant,? (and|&) equipment|pp&e|fixed assets|right[- ]of[- ]use assets)";
const DA_PART = new RegExp(`^(amorti[sz]ation of (other )?intangible assets|depreciation( and (disposals|impairments?))? of ${ASSETS}( and ${ASSETS})?)$`, 'i');
const STREAM = /^((acquisitions?|purchases?|additions?|investments?|payments?)( of| in| for)? )?(early deposits?[ -]*)?((mineral|precious metals?) )?((royalt(y|ies)|streams?)(,? (and )?(royalt(y|ies)|streams?|working))* (interests?|agreements?)|royalties|streams|(silver|gold|silver and gold|gold and silver) interests)$/i;
export function concept(heading, label) {
  const l = clean(label), ctx = `${heading} ${label}`;
  // (POST-HOC 2026-12-07) 'Dilutive weighted average number of ordinary shares' is the diluted count, whatever the heading (a gold miner's
  // EPS note, under its headline-earnings footnotes; 'Dilutive' alone opens the shares added, below)
  if (/^dilutive weighted average (number of )?(ordinary |common )?shares$/i.test(l)) return 'shares_diluted';
  if (l && DA.test(l)) return 'da'; // (not one that holds impairment: the pattern is the whole label)
  // (POST-HOC 2026-12-02, fourth round) D&A printed only as its parts in the cash flow's adjustments, 'Amortization of intangible
  // assets 21,647' and 'Depreciation and disposals of property, plant and equipment and right-of-use assets 2,303' (a payments
  // company's nine months): 'da_part', summed into D&A by extract only where the document prints no D&A line for the period
  if (l && DA_PART.test(l)) return 'da_part';
  // (POST-HOC 2026-12-02) a per-share figure of operating income is not EPS (a drone maker's 'Operating loss per share — diluted')
  if (/^operating (income|loss|profit|earnings)( \(loss\))? per\b/i.test(l)) return null;
  // (POST-HOC 2026-12-02) a share count printed in ADSs ('Diluted ADS equivalents', 'Shares used in computing earnings per
  // diluted ADS': a chip designer) is in ADS units, not ordinary shares; foreign-statements.js htmlExtracts multiplies it by
  // the ratio. A label that names the ordinary shares is a count of them, whatever EPS it is used for.
  // (POST-HOC 2026-12-02, third round: 'Diluted Weighted Average Outstanding ADS', a chip designer's own table of counts)
  if (/\bAD[SR]s?\b/.test(l) && (/equivalents?$|outstanding$|^shares used|^weighted (average|avg\.?)/i.test(l) || /\bweighted average outstanding AD[SR]s?$/i.test(l)) && !/ordinary|common|class [A-Z]\b|^(earnings|net|income|loss)/i.test(l))
    return /dilut/i.test(l) ? 'shares_diluted_ads' : 'shares_basic_ads';
  // ('Weighted average ADS outstanding' / 'Basic' / 'Diluted': Daqo)
  if (/^(basic|diluted)$/i.test(l) && /\bAD[SR]s?\b/.test(heading) && /weighted|outstanding|number of/i.test(heading) && !/ordinary|common|class [A-Z]\b|per AD[SR]|earnings|loss|income/i.test(heading))
    return /dilut/i.test(l) ? 'shares_diluted_ads' : 'shares_basic_ads';
  // (POST-HOC 2026-12-02, third round) the diluted count under IFRS's own name, 'Adjusted weighted average number of common
  // shares outstanding' (a Korean telecom's EPS note), and a note's 'Denominator of diluted EPS from continuing [and
  // discontinued] operations' (a Brazilian payments company): not the 'adjusted' of a non-GAAP measure. Not the
  // discontinued operations' own denominator.
  if (/^adjusted weighted average (number of )?(outstanding )?(ordinary |common )?shares( outstanding)?( \(in shares\))?$/i.test(l)) return 'shares_diluted';
  if (/^denominator (of|for) diluted (eps|earnings per share)( from continuing( operations)?( and discontinued( operations)?)?)?$/i.test(l)) return 'shares_diluted';
  if (/^denominator (of|for) basic (eps|earnings per share)( from continuing( operations)?( and discontinued( operations)?)?)?$/i.test(l)) return 'shares_basic';
  // (POST-HOC 2026-12-06, fifth round) one line for both, 'Net (loss)/income and total comprehensive (loss)/income' (a bitcoin miner's
  // interim statements: no other comprehensive income), is the net income
  if (l && !/non-?(gaap|ifrs)|adjusted|pro ?forma|segment/i.test(ctx) && /^net\s+((income|earnings|profit|loss)\s+)?(and|&)\s+(total\s+)?comprehensive(\s+(income|loss|profit))?(\s+for\s+the\s+(period|year|quarter))?$/i.test(l)) return 'net_income'; // ('Net loss and comprehensive loss for the period', a quantum-security company's statements, POST-HOC 2026-12-07)
  // (POST-HOC 2026-12-06, fifth round) a block headed 'ATTRIBUTABLE FINANCIAL' (a silver miner's share of its joint venture added in,
  // revenue 3,776 against its statements' 3,619 for 2025) or 'proportionate' is a non-GAAP measure
  if (/^(attributable|proportionate|proportional)( financial| basis| results)?\b(?! to\b)/i.test(clean(heading))) return null;
  if (!l || /non-?(gaap|ifrs)|adjusted|pro ?forma|comprehensive|segment/i.test(ctx)) return null;
  // (POST-HOC 2026-12-07: 'Basic and diluted loss per LP unit (2)', a renewables partnership's highlights, beside its 'income (loss) per LP unit')
  const epsLike = /per (ordinary |common )?(share|ads|adr)\b|earnings per|income per|\bloss per lp unit\b|\beps\b/i;
  const count = /weighted|number of|shares used|shares outstanding/i;
  // (POST-HOC 2026-12-06, fifth round) an EPS line named by its share class under an EPS heading, 'Ordinary shares –diluted*' and
  // 'Ordinary shares – diluted ($)' under '(Loss)/ Earnings per share:' (a bitcoin miner's statements and releases), is the EPS, not
  // the count printed under 'Weighted average shares outstanding used in calculating ...'
  if (epsLike.test(heading) && !count.test(heading) && /^(ordinary|common|class [a-z])( shares?)?\s*[–—-]\s*(basic|diluted)\b/i.test(l))
    return /dilut/i.test(l) ? (/\bAD[SR]s?\b/.test(ctx) ? 'eps_diluted_ads' : 'eps_diluted') : null;
  if (/^net (income|earnings|profit)( \(loss\))? (used|for use) (in|for) (the )?(computation|calculation) of diluted\b/i.test(l)) return 'net_income_diluted';
  if (/^net (income|earnings|profit|loss)( \(loss\))? from discontinued operations( attributable to (?!non-?controlling|minority)|$)/i.test(l)) return 'disc_ops';
  if (/dilut/i.test(l) && /continuing operations/i.test(l) && epsLike.test(l) && !count.test(l) && !/discontinued/i.test(l)) return /\bAD[SR]s?\b|ADR unit/i.test(ctx) ? 'eps_cont_diluted_ads' : 'eps_cont_diluted';
  // (POST-HOC 2026-12-02, third round: 'Basic and diluted' alone under an EPS heading, a carmaker's 'Earnings per share attributable
  // to owners of the parent' / 'Basic and diluted | 11 | ¥ 76.30')
  // (POST-HOC 2026-12-02, third round) a bare 'Diluted' under a heading of continuing or of discontinued operations is that part's
  // EPS, not the total's ('Net income / (loss) per share from continuing operations attributable to ordinary shareholders:' /
  // 'Diluted | (0.44)' above the total's '(0.48)': an AI cloud company's two-class note)
  if (/^diluted?$/i.test(l) && epsLike.test(heading) && !count.test(heading) && /\b(dis)?continu(ing|ed) operations\b/i.test(heading) && !/continuing and discontinued/i.test(heading))
    return /\bcontinuing operations\b/i.test(heading) ? (/\bAD[SR]s?\b|ADR unit/i.test(ctx) ? 'eps_cont_diluted_ads' : 'eps_cont_diluted') : null;
  // (POST-HOC 2026-12-06, decided by the main session) a line that names the numerator of EPS is an amount, not an EPS: a payments company's
  // EPS note prints 'Numerator of diluted EPS | 514,458 | 372,981' (thousands of reais), read as a diluted EPS of 372,981 for Q1 2023
  if (/dilut/i.test(l) && !count.test(l) && !/used in|computation|continuing operations|discontinued|numerator/i.test(l) && (epsLike.test(l) || ((/^diluted?\b/i.test(l) || /^basic (and|&) diluted$/i.test(l)) && epsLike.test(heading) && !count.test(heading))))
    return /\bAD[SR]s?\b|ADR unit/i.test(ctx) ? 'eps_diluted_ads' : 'eps_diluted';
  // (POST-HOC 2026-12-02: not the dilutive shares added to the basic count, 'Add: Dilutive impact of common shares related to the
  // RSU plan ...' 547 thousand: a gold miner)
  // (POST-HOC 2026-12-02, third round: nor 'Weighted number of shares with dilutive effects', the shares added, 2,926,575 beside
  // 'Weighted number of outstanding shares (diluted and undiluted)' 299,399,073: a shoe maker's two-class EPS reconciliation)
  if (/dilut/i.test(l) && /weighted|shares|number of/i.test(ctx) && (count.test(l) || !epsLike.test(l)) && !/^(net|exchangeable|stock options|restricted|dilutive|effects?|add|plus|less)\b|\b(impact|effects?) of\b|\bwith dilutive effects?\b/i.test(l)) return 'shares_diluted';
  if (/\bbasic\b/i.test(l) && !/dilut/i.test(l) && /weighted|shares|number of/i.test(ctx) && (count.test(l) || !epsLike.test(l)) && !/^(net|effect)/i.test(l)) return 'shares_basic';
  // interest income (foreign-shariah.js): a gross interest line; a line that may hold other income (an upper bound); a
  // net figure (a floor of the interest only when it names interest alone)
  if (/^(total )?(bank )?interest (income|revenue)$|^interest income (on|from) (bank )?(deposits|cash|investments|financial assets)$/i.test(l)) return 'interest_income';
  // ('Interest and finance income': a silver developer's statement, POST-HOC 2026-12-07)
  if (/^(total )?(finance|financial) income$|^interest and (other|investment|dividend|finance) income$|^interest income and other( income)?$|^investment income$/i.test(l)) return 'finance_income';
  if (/^interest (income|revenue),? net$|^net interest income$|^interest income \(expense\),? net$/i.test(l)) return 'interest_net';
  if (/^(total )?(consolidated )?(net )?(sales )?(revenues?|sales|turnover)(, net)?( and other income)?$|^total net (sales|revenues?)$|^revenues? from (products and services|contracts with customers|product sales)$|^operating revenues?$|^net operating revenues?$|^total revenues? and income( from continuing operations)?$|^(total )?metal (sales|revenues?)$|^income from voyages and related services$|^royalty revenues?$/i.test(l)) return 'revenue'; // ('Revenue from product sales': a gold miner's statements and its annual report's revenue line, POST-HOC 2026-12-07; 'Consolidated sales revenue': a miner's income statement, POST-HOC 2026-12-06; Kinross: 'Metal sales'; a container shipper's revenue line, POST-HOC 2026-12-02; 'Royalty revenues', a drug developer's only revenue line, POST-HOC 2026-12-07; 'Net operating revenue', an iron-ore miner's statements, and 'Total revenue and income from continuing operations', a Brazilian payments company's top line, third round)
  // (POST-HOC 2026-12-02) revenue printed only as its parts from third and related parties, no total (Himax): their sum
  if (/^(net )?(revenues?|sales) (from|to) (third|related) part(y|ies)(, net)?$/i.test(l)) return 'revenue_party';
  if (/^(total )?(costs? of (revenues?|sales|products and services sold|goods sold))$/i.test(l)) return 'cost_of_revenue';
  if (/^gross (profit|margin)$/i.test(l)) return 'gross_profit';
  if (/^(total )?(operating (income|profit|earnings|result)|(income|profit|earnings) from operations|profit from operating activities)$/i.test(l)) return 'operating_income'; // ('Operating result': a shoe maker, POST-HOC 2026-12-02)
  // the EPS numerator, after preferred or mezzanine claims (Alibaba: 'Net income attributable to ordinary shareholders'
  // below 'Net income attributable to Alibaba Group Holding Limited'); the parent's net income where it is the only line
  // (POST-HOC 2026-12-02: '... attributable to ordinary shareholders of Example Inc.', the company named after it)
  // (POST-HOC 2026-12-06, sixth round: '... attributable to the Company’s ordinary shareholders', a data-centre operator's line after the accretion
  // of its redeemable minority interests, -2,229,467 against -531,841 to the group in its Q1 2026: its EPS -1.36 was refused)
  if (/^net( \((loss|income|profit)\))? (income|earnings|profit|loss)( \(loss\))? attributable to (the (company|group)['’]s )?(ordinary|common) (shareholders|stockholders)( of [A-Z][\w.,&' -]*)?$/i.test(l)) return 'net_income_common';
  // (POST-HOC 2026-12-06, the 6-K capex round) 'Net income (loss) available to GDS Holdings Limited ordinary shareholders', after a cumulative
  // dividend on redeemable preferred shares (a data-centre operator's Q3 2026: -5,466 against 26,606 to its shareholders)
  if (/^net( \((loss|income|profit)\))? (income|earnings|profit|loss)( \(loss\))? (attributable|available) to [A-Z][\w.,&' -]* (ordinary|common) (shareholders|stockholders)$/i.test(l) && !/non-?controlling|minority|preferred/i.test(l)) return 'net_income_common';
  // (POST-HOC 2026-12-06, decided by the main session: foreign-statements.js epsCorroborated) a fair-value or mark-to-market gain on
  // convertibles, derivatives or other financial instruments, and preferred dividends: what a diluted EPS's numerator takes out
  if (/fair value|mark[- ]to[- ]market/i.test(l) && /convertible|debentures?|\bnotes\b|financial (instruments?|liabilities)|derivatives?|warrants?/i.test(l) && !/comprehensive|credit risk|per share/i.test(ctx)) return 'fv_gain';
  if (/^(cumulative )?dividends? (on|to|of) (the )?(redeemable )?(convertible )?preferred (shares|stock)( holders)?$|^preferred (share|stock) dividends?$/i.test(l)) return 'pref_div';
  // (not a 'Basic' / 'Diluted' row under an EPS heading that names the shareholders: GlobalFoundries' share counts)
  // (POST-HOC 2026-12-02: the row's own label may start with 'Profit' under another heading: Himax's 'Profit attributable to
  // Himax Technologies, Inc. stockholders' below 'Revenues')
  // (POST-HOC 2026-12-06, sixth round) a profit line of the continuing operations only, 'Net income (loss) attributable to Equinox Gold
  // shareholders - continuing operations' (a gold miner's adjusted-EPS bridge: 5.8 for its Q3 2025, its statements' 85.6 with the
  // discontinued operations), is not the net income
  // (and one of the discontinued operations: '... shareholders - Discontinued Operations', or 'Net income' under 'Discontinued Operations:')
  if (/\b(from |- |– )?(continuing|discontinued) operations$/i.test(l) && /^net (income|earnings|profit|loss)|^(profit|loss)\b/i.test(l) && !/^net (income|earnings|profit|loss)( \(loss\))? from discontinued operations$/i.test(l)) return null;
  if (/^discontinued operations:?$/i.test(clean(heading)) && /^net (income|earnings|profit|loss)|^(profit|loss)\b/i.test(l)) return null;
  if (/attributable to/i.test(ctx) && /owners|shareholders|equity holders|stockholders|parent|ordinary|common/i.test(l + ' ' + heading) && (/net (income|earnings|profit|loss)|^(profit|loss)\b/i.test(ctx) || /^(profit|loss)\b/i.test(l)) && !/non-?controlling|minority/i.test(l) && !/^(basic|diluted)\b/i.test(l) && !epsLike.test(l)) return 'net_income_parent'; // (nor a per-share row: Global-e's, Kinross's basic EPS)
  // 'Net income (loss) attributable to Canadian Solar Inc.': the company by its name
  if (/^net (income|earnings|profit|loss)( \(loss\))? attributable to (?!non-?controlling|minority|redeemable|preferred)/i.test(l)) return 'net_income_parent';
  // (POST-HOC 2026-12-02, third round: 'Profit for the year / period, net', an oil producer's statements of four columns, years and quarters)
  if (/^net (income|earnings|profit|loss)( for the (period|year))?$|^(profit|loss) for the (period|year)( ?\/ ?(period|year))?(,? net)?$/i.test(l)) return 'net_income';
  if (/^net cash\b.*\b(operating activities|operations)$|^cash (generated|provided|used) (by|from|in)( \(used in\))? operating activities$|^cash from( \(used in\))? operating activities$|^(net )?cash flows? (from|provided by|used in|generated (from|by|in))( \(used in\))? operating activities$|^(net )?cash (in|out)flows?( ?\/ ?\(?(in|out)flows?\)?)? from operating activities$/i.test(l)) return 'ocf'; // ('Cash inflow from operating activities': a shoe maker, POST-HOC 2026-12-02; 'Cash generated in operating activities', a silver miner, and 'Cash flows used in operating activities', a photonics company: POST-HOC 2026-12-06, the 6-K capex round)
  const ppe = /^(property,? plant,? and equipment|property and equipment|fixed assets)$/i;
  // (POST-HOC 2026-12-02: 'Purchase of tangible assets', a shoe maker's nine months)
  // (POST-HOC 2026-12-06, the 6-K capex round, test/sec-foreign-capex.test.js: the investing lines of the 6-K cash flows that were not
  // read, so 42 of the 67 foreign filers on the site had no 12-month free cash flow; each form from a filing's own line)
  //   PP&E      more verbs ('Expenditures on', 'Investments in', 'Payments for acquisitions of') and the miners', shippers' and makers'
  //             names of their PP&E: 'mineral properties, plant and equipment', 'property, plant and mine development', 'mining assets',
  //             'mining interests', 'newbuildings, vessels and equipment', 'equipment'; a line that adds a lease prepayment or
  //             biological assets to it is still the PP&E line (an e-commerce platform's 'Purchase of property and equipment and lease
  //             prepayment', an oil producer's '... and biological assets'); a bare 'Mineral property, plant and equipment' under the
  //             investing heading (a gold miner's statement)
  //   PP&E and intangibles in one line ('Purchases of property, plant and equipment and intangible assets': a miner, a foundry, a
  //             cloud company; 'Expenditure on property, plant and equipment, intangible and other assets': an oil major) is
  //             'capex_all', the US GAAP aggregate PaymentsToAcquireProductiveAssets ('property, plant and equipment ... software, and
  //             other intangible assets'), never added to a separate intangibles line
  //   software  'Capitalization of internal use of software', 'Capitalized software development costs': 'capex_software'
  //             (statements.js capex_software, the owner's software rule of 2026-12-01)
  //   intangible more forms: 'Purchases and development of intangible assets', 'Investments in intangible assets', 'Payments for
  //             acquisitions of other intangible assets', 'Development expenditure' (capitalised development, IAS 38), 'Purchase of
  //             patents and licenses'
  //   NOT read  a line that nets proceeds ('Capital expenditures, net of related sales proceeds', 'Investments in property and
  //             equipment, net'), that mixes in investments ('... and interest in investees'), a free-cash-flow bridge's line with
  //             exclusions ('(excluding land use rights and ...)'), exploration and evaluation assets (IFRS 6 lets a company hold them
  //             as tangible or intangible: not decided here), purchases of exploration or mineral properties (acquisitions), solar
  //             or storage systems bought for resale or projects, deposits for non-current assets.
  const VERB = '(purchases?|acquisitions?|additions?|payments?|expenditures?|investments?)( for| of| to| on| in)?( (the )?(purchase|acquisition)s? of)?';
  const OBJ = '(property,? plant,? (and|&) equipment|property and equipment|pp&e|fixed assets|tangible assets|equipment|(mineral |mining )?propert(y|ies),? plant,? and (equipment|mine development)|mining (assets|interests)|newbuildings,? vessels and equipment)';
  if (new RegExp(`^${VERB} ${OBJ}((,| and) (other )?intangibles?( assets)?( and other assets)?)(,? and deposits (of|for) equipment)?$`, 'i').test(l)) return 'capex_all';
  // (POST-HOC 2026-12-07: 'Capital expenditure on tangible and intangible assets', a gold miner's cash flows)
  if (/^capital expenditures? (on|for) tangible and intangible assets$/i.test(l)) return 'capex_all';
  if (new RegExp(`^${VERB} ${OBJ}( and (lease prepayments?|biological assets))?$`, 'i').test(l)
    || (ppe.test(l) && /^(purchases?|acquisitions?|payments? for)( of)?:?$/i.test(heading.trim()))
    || (/^mineral propert(y|ies),? plant,? and equipment$/i.test(l) && /^(cash flows? (from|used in) )?investing activities:?$/i.test(clean(heading)))) return 'capex'; // TSM: 'Acquisitions of:' / 'Property, plant and equipment'
  if (/^(capitali[sz]ation of internal[- ]use (of )?software|capitali[sz]ed (internal[- ]use )?software( development)?( costs)?)$/i.test(l)) return 'capex_software';
  if (/^(purchases?|acquisitions?|additions?|payments? for)( of| to)? (other )?intangible assets$/i.test(l) || (/^(other )?intangible assets$/i.test(l) && /^(purchases?|acquisitions?|payments? for)( of)?:?$/i.test(heading.trim()))
    || /^(purchases? and development of|investments? in|payments? for acquisitions? of) (other )?intangible assets$|^development expenditures?$|^purchases? of patents and licen[cs]es$/i.test(l)) return 'capex_intangible';
  // (POST-HOC 2026-12-06) a streamer's payments for stream and royalty interests, in the investing section only (the balance
  // sheet's 'Mineral stream interests' is the asset): 'Mineral stream interests', 'Early deposit mineral stream interests',
  // 'Mineral royalty interests' (Wheaton), 'Acquisition of royalty, stream and working interests' (Franco-Nevada); capex only
  // at a company on statements.js STREAMERS. The lines of one table are summed (extract).
  if (/investing/i.test(heading) && STREAM.test(l)) return 'capex_stream';
  if (/^(less:? )?capital expenditures?$/i.test(l)) return 'capex_other'; // an MD&A or free-cash-flow line, often not the statement's PP&E purchases (Cameco, Spotify)
  return null;
}
const MONEY = new Set(['fv_gain', 'pref_div', 'revenue_party', 'da', 'da_part', 'net_income_diluted', 'disc_ops', 'net_income_common', 'revenue', 'cost_of_revenue', 'gross_profit', 'operating_income', 'net_income_parent', 'net_income', 'ocf', 'capex', 'capex_all', 'capex_software', 'capex_intangible', 'capex_other', 'capex_stream', 'interest_income', 'finance_income', 'interest_net']);

// A row's label and its numbers, each with the grid columns it sits in. '(1,234' + ')' is one negative number.
export function rowValues(cells) {
  const li = cells.findIndex((x) => x.t && num(x.t) === null && !/^[$€)%]$/.test(x.t) && !/^[\d.,()\s−-]*\d\)?\s*c$/.test(x.t));
  const vals = [];
  // (POST-HOC 2026-12-06, sixth round) a bracket opened with the currency in a cell of its own, '($ | 0.50 | )' (a tungsten miner's summary of
  // quarterly results: its Q4 2025 loss per share was read as a gain of 0.50), makes the next figure negative
  let open = false;
  cells.forEach((x, i) => {
    if (i === li || !x.t) return;
    if (/^\(\s*(?:US\$|C\$|NT\$|HK\$|A\$|\$|€|£|¥|RMB)?\s*$/.test(x.t)) { open = true; return; }
    const v = num(x.t), c = v === null ? /^(.*\d)\s*c$/.exec(x.t) : null, vc = c ? num(c[1]) : null; // (POST-HOC 2026-12-06: '406.3 c', EPS in cents)
    const sign = open && !/^\(/.test(x.t) ? -1 : 1;
    if (v !== null) vals.push({ v: sign * v, c0: x.c0, c1: x.c1, raw: sign < 0 ? `(${x.t})` : x.t });
    else if (vc !== null) vals.push({ v: sign * vc, c0: x.c0, c1: x.c1, raw: x.t, cents: true });
    if (v !== null || vc !== null) open = false;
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
// POST-HOC 2026-12-06 (test/sec-posthoc-1206.test.js): a segment's figures are never the company's. A solar maker's 6-K
// (0001104659-24-034200) prints its "Recurrent Energy Segment Financial Results", "Net revenues | 53,750 | 63,806 | 73,650",
// before its own "Total net revenues | $ | 1,702,037 | $ | 1,846,285 | $ | 1,971,596": the first table won, and the site
// showed a segment's revenue as the company's. A table whose title or header names one segment ("the Recurrent Energy
// segment") gives nothing (SEGMENT_TITLE in its header, SEGMENT_OF in the sentence above it). A table with a column per segment beside a total column ("Manufacturing |
// Recurrent Energy | Elimination and unallocated items | Total", 0001104659-26-031701) gives the total column only (a segment
// column larger than the total had won as "a revenue total below its parts": 5,612,124 against the year's 5,595,107).
const SEGMENT_TITLE = /\b(?!(?:Reportable|Operating|Business|Each|Total|Our|The|By|Per|All|Other)\b)[A-Z][\w&'.-]*(?: [A-Z][\w&'.-]*)* [Ss]egment\b(?!s)/;
// (a segment named in passing in the text above is not the table's subject: 'positions in the Financial Services segment.' above a
// ride-hailing company's group EBITDA bridge)
const SEGMENT_OF = /\b(?:results|data|information|figures|performance)\b[^.●•]{0,80}\b(?:of|for) (?:the|its|our) (?!(?:Reportable|Operating|Business)\b)[A-Z][\w&'.-]*(?: [A-Z][\w&'.-]*)* segment\b(?!s)/;
const TOTAL_COL = /^(total|consolidated|consolidated total|total consolidated)$/i;
// (a column headed by a date or a period is no segment: 'March 31, | June 30, | ... | Total', a gold miner's quarterly summary)
const DATED_COL = /\b(19|20)\d\d\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{1,2}\b|\b(q[1-4]|h[12]|[1-4]q)\b|quarter|months?|weeks?|years?|ended|period|fiscal|ytd|half/i;
const ALT_TITLE = /managerial|non-?(gaap|ifrs)\b/i, STATEMENT_TITLE = /consolidated (statements?|balance|income)|statements? of (income|operations|profit|comprehensive|earnings)|(income|operations|earnings) statements?/i;
const titleOf = (pre) => pre.split(/(?<=[a-z]{3}|\d)[.!?;]\s+(?=[A-Z0-9(])|:\s+(?=[A-Z0-9(])/).at(-1) ?? ''; // (not at 'U.S.' or 'S.A.')
export function extract(html, { fyeMonth = 12, ccy = null } = {}) {
  const facts = [], conv = [], noUnit = [], seen = new Set(), known = new Map(), classes = [], ytd = new Set();
  const tbs = tables(html);
  // (POST-HOC 2026-12-02, third round) a statement cut into two tables, the second with no header of its own ('Profit/ (loss)
  // attributable to: / Owners of the Company | 171 | 27 | 268 | (105)' right below a ride-hailing company's income statement):
  // the second reads under the first's header, when nothing but the first's last row stands between them and both have the
  // same number of columns
  const width = (t) => Math.max(...t.rows.flat().map((c) => c.c1)) + 1, dated = (rows) => rows.flat().some((c) => c.t && (period(c.t, fyeMonth).end || period(c.t, fyeMonth).months));
  let last = null;
  // (POST-HOC 2026-12-06, fifth round) a second header inside a table, a row of years alone after rows of figures ('2025 | 2025 | 2025 |
  // 2024' over 'Q3 | Q2 | Q1 | Q4': a uranium miner's quarterly summary prints two years in one table), starts a table of its own: its
  // rows were read under the first header, and the year before's larger revenue replaced the quarter's as a 'total'
  const yearRow = (r) => !r[0]?.t && r.filter((c) => c.t).length >= 2 && r.filter((c) => c.t).every((c) => /^(19|20)\d\d$/.test(c.t.trim()));
  const blocks = (tb) => {
    // (with the header rows just above the years, 'Three months ended March 31,' over '2025 | 2024': a silver miner's results table)
    const up = (k) => (k > 1 && !tb.rows[k - 1][0]?.t && !rowValues(tb.rows[k - 1]).vals.some((v) => !isYear(v)) ? up(k - 1) : k);
    const cut = [...new Set(tb.rows.map((r, k) => k).filter((k) => k > 1 && yearRow(tb.rows[k]) && tb.rows.slice(0, k).some((r) => rowValues(r).label && rowValues(r).vals.some((v) => !isYear(v)))).map(up))];
    return cut.length ? [0, ...cut].map((k, i) => ({ ...tb, rows: tb.rows.slice(k, cut[i] ?? tb.rows.length) })) : [tb];
  };
  for (const tb of [...tbs.flatMap(blocks), ...textTables(html), ...(tbs.length ? [] : deckTables(html))]) {
    let first = tb.rows.findIndex((r) => { const { label, vals } = rowValues(r); return label && vals.some((v) => !isYear(v)); });
    const prev = last; last = null;
    const tail = prev && prev.tb.n === tb.n - 1 ? prev.tb.rows.at(-1).map((c) => c.t).filter(Boolean).join(' ') : null;
    const cont = first >= 0 && !tb.text && tail && tb.pre.slice(-(tail.length + 60)).includes(tail) && width(tb) === width(prev.tb) && !dated(tb.rows.slice(0, first));
    if (first < 1 && !cont) continue;
    let heading = '';
    // a lone label just above the first figures is a section heading (TSM: 'NET INCOME ATTRIBUTABLE TO:'), not a header
    const lone = tb.rows[first - 1];
    if (!cont && first > 1 && lone.filter((c) => c.t).length === 1 && lone[0].t && !period(lone[0].t).months && !/\b20\d\d\b/.test(lone[0].t)) { heading = lone[0].t; first--; }
    if (cont) first = 0; // (its label rows head the rows below them)
    const hdr = cont ? prev.hdr : tb.rows.slice(0, first);
    if (!tb.text && dated(hdr)) last = { tb, hdr };
    // an annual statement often heads its columns with the year alone; the duration is in its title above
    // (POST-HOC 2026-12-02, third round) else the one duration the table's own header names, where its cell does not span every
    // column ('Three months ended March 31' over '2026' only, the '$' and 'Notes' columns pushing '2025' out from under it: a
    // silver miner's and a renewables partnership's Q1 2026 statements, whose 2025 column was read as the year 2025 through
    // the title's 'Statements of Earnings'); two durations in the header ('Three months' and 'Nine months') leave such a
    // column unread
    const DUR_RE = /\b(?:(?:three|six|nine|twelve)[- ]months?(?: periods?)?|years?) ended\b[^,.;()]*/gi;
    const hdrDurs = [...new Set(hdr.flat().flatMap((c) => [...c.t.matchAll(DUR_RE)]).map((m) => m[0].trim().toLowerCase()))]; // (cell by cell: not 'ended March 31 Notes 2026 2025')
    const dur = [...tb.pre.matchAll(DUR_RE)].at(-1)?.[0] ?? (hdrDurs.length === 1 ? hdrDurs[0] : '');
    // a note headed '2026 | Three months' whose date is only in its title above ('... periods ended September 30, 2026')
    const endDay = /\bended\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2})\b/i.exec(tb.pre)?.[1];
    const all = `${tb.pre} ${hdr.flat().map((c) => c.t).join(' ')}`;
    // (the except clause's own unit for the share counts: 'except for share amounts which are reflected in thousands')
    const sharesIn = { thousands: 1e3, millions: 1e6 }[/\([^()]*\bexcept\b[^()]*\bshares?\b[^()]*\bin (thousands|millions)\b[^()]*\)/i.exec(all)?.[1]?.toLowerCase()] ?? null;
    const exceptShares = /except[^)]*\b(shares?|ADSs?)\b(?! amounts| data)|except (share|ADS)/i.test(all); // ('except ADS and per ADS data': Daqo)
    const title = `${titleOf(tb.pre)} ${hdr.flat().map((c) => c.t).join(' ')}`, altTitle = ALT_TITLE.test(title) && !STATEMENT_TITLE.test(title);
    // (POST-HOC 2026-12-06, fifth round) a balance sheet gives no flows: a Brazilian telecom's 'BALANCE SHEETS' under 'March 2025 |
    // December 2024' print 'Profit for the period 597,622' in equity, read as the quarter's net income (797,622 in its statement of income)
    if (/\bbalance sheets?\b|statements? of financial position/i.test(title) && !/\b(income|operations|profit or loss|cash flows?|comprehensive|earnings)\b/i.test(title)) continue;
    // (and the parent company's own statements, headed 'Parent Company' with no consolidated column: the same telecom prints them before
    // its consolidated ones since it has subsidiaries, revenue 7,007,333 against the group's 7,069,367 for 3Q26)
    if (hdr.flat().some((c) => /^(parent company|individual)$/i.test(c.t.trim())) && !hdr.flat().some((c) => /\bconsolidated\b/i.test(c.t))) continue;
    // (POST-HOC 2026-12-07) the summarised figures of the issuer and guarantors of registered debt (Regulation S-X 13-01), headed 'Obligor
    // Group': a gold miner's interim report prints its 'Loss for the period (95)' for six months whose group profit was 1,348, and it won
    // where the report's key statistics print no profit line
    if (hdr.flat().some((c) => /\b(obligor|(non-)?guarantor)s?\b/i.test(c.t))) { last = null; continue; }
    // one segment's table (POST-HOC 2026-12-06): its header names the segment, or the sentence above says it holds that segment's figures
    if ((SEGMENT_TITLE.test(hdr.flat().map((c) => c.t).join(' ')) || SEGMENT_OF.test(titleOf(tb.pre))) && !STATEMENT_TITLE.test(title)) { last = null; continue; }
    const over = headerOver(cont ? prev.tb : tb, hdr);
    // a header row of segment names beside a total column: only that column is the company's (POST-HOC 2026-12-06)
    // (POST-HOC 2026-12-06, the 6-K capex round) 'Baidu excl. iQIYI | iQIYI | Baidu, Inc.': a search company's cash flows with its
    // listed subsidiary shown apart; the column that is neither the 'X excl. Y' nor the 'Y' is the company's (its operating cash flow
    // and capital expenditures had been read from 'Baidu excl. iQIYI')
    const exclTotal = (r) => { const ts = r.map((c) => c.t.trim()).filter(Boolean), x = ts.map((t) => t.match(/^(.+?) excl(?:\.|uding) (.+)$/i)).find(Boolean); const rest = x && ts.includes(x[2].trim()) ? ts.filter((t) => t !== x[0] && t !== x[2].trim()) : []; return new Set(rest).size === 1 ? rest[0] : null; };
    const segRow = hdr.find((r) => { const ts = r.map((c) => c.t.trim()).filter(Boolean); return exclTotal(r) || ts.some((t) => TOTAL_COL.test(t)) && ts.filter((t) => !TOTAL_COL.test(t) && !DATED_COL.test(t) && !period(t, fyeMonth).months && !period(t, fyeMonth).end && !/^(%|percent|change|notes?|\$)/i.test(t)).length >= 2; });
    const segOver = segRow ? headerOver(cont ? prev.tb : tb, [segRow]) : null;
    const segTotal = segRow && exclTotal(segRow), isTotal = (t) => TOTAL_COL.test(t) || t === segTotal;
    // (POST-HOC 2026-12-02, third round) a summary of quarters: three or more columns headed by a date alone, each three months
    // after the one beside it ('December 31, 2025 | September 30, 2025 | June 30, 2025 | March 31, 2025', a gold miner's and an
    // oil sands company's MD&A tables) are quarters, whatever duration the text above names ('twelve months ended' read them as
    // years)
    const firstVals = tb.rows.slice(first).map(rowValues).find((x) => x.label && x.vals.length >= 3)?.vals ?? [];
    const bare = firstVals.map((v) => { const h = over(v).join(' '); const q = period(h, fyeMonth); return !q.months && q.end ? q.end : null; });
    const qEnds = [...new Set(bare.filter(Boolean))].sort();
    const byOrder = (() => {
      // (POST-HOC 2026-12-02, fourth round: or one header row of dates under a title that names the one duration, 'For the nine-month
      // period ended September 30, 2026 and 2025' over 'Notes | September 30, 2026 | September 30, 2025': a payments company's interim cash
      // flows, whose 'Amortization of intangible assets | 10 | 21,647 | 15,179' gave 2026's figure to 2025)
      if (!hdr.flat().some((x) => /^notes?$/i.test(x.t.trim())) || (hdr.length < 2 && !dur)) return null;
      const dates = hdr.at(-1).filter((x) => x.t && period(x.t, fyeMonth).end && !period(x.t, fyeMonth).months), durs = hdr.length < 2 ? [{ t: dur.replace(/\bended\b.*$/i, 'ended') }] : hdr.slice(0, -1).flat().filter((x) => x.t && /\b(three|six|nine|twelve) months\b|\byears? ended\b/i.test(x.t));
      if (dates.length < 2 || !durs.length || dates.length % durs.length || dates.length !== hdr.at(-1).filter((x) => x.t && !/^notes?$/i.test(x.t.trim())).length) return null;
      const per = dates.length / durs.length;
      // (only where the position of the cells disagrees with that order somewhere: a table its header spans correctly is left alone)
      const head = (j) => `${durs[Math.floor(j / per)].t} ${dates[j].t}`;
      const probe = tb.rows.slice(first).map(rowValues).find((x) => x.label && x.vals.length >= dates.length);
      if (!probe) return null;
      const pv = probe.vals.slice(probe.vals.length - dates.length);
      return pv.some((v, j) => over(v).join(' ') !== head(j) && period(over(v).join(' '), fyeMonth).end !== period(head(j), fyeMonth).end || period(over(v).join(' '), fyeMonth).months !== period(head(j), fyeMonth).months) ? { n: dates.length, head } : null;
    })();
    // (POST-HOC 2026-12-06, sixth round) duration cells that do not sit over their years (an e-commerce platform's releases: 'Three Months
    // Ended' / 'December 31,' and 'Year Ended' / 'December 31,' over grid columns 33-53, its years and figures at 63-83, so no figure had a
    // duration; its Q3 2026 release's over 21-41 with the years at 39-59, so the quarter's figures read as the nine months'): k durations
    // over one row of n years, n a multiple of k, a year outside every duration's columns and a row's figures n, map in order, as byOrder does
    const DURW = /\b(three|six|nine|twelve) months\b|\byears? ended\b|\bquarters? ended\b/i;
    const inOrder = byOrder ?? (() => {
      const durCells = hdr.flat().filter((x) => x.t && DURW.test(x.t)), yrs = hdr.find((r) => r.filter((x) => x.t).length >= 2 && r.filter((x) => x.t).every((x) => /^(19|20)\d\d$/.test(x.t.trim())))?.filter((x) => x.t);
      const probe = tb.rows.slice(first).map(rowValues).find((x) => x.label && x.vals.length >= 2);
      if (!durCells.length || !yrs || !probe || yrs.length % durCells.length || probe.vals.length !== yrs.length || yrs.every((y) => durCells.some((d) => d.c0 <= y.c0 && y.c1 <= d.c1))) return null;
      const durs = durCells.map((d) => hdr.flat().filter((x) => x.t && x.c0 === d.c0 && x.c1 === d.c1 && !yrs.includes(x) && !/^\(?(un)?audited\)?$/i.test(x.t.trim())).map((x) => x.t).join(' '));
      const per = yrs.length / durs.length, head = (j) => `${durs[Math.floor(j / per)]} ${yrs[j].t}`;
      // (each figure its own period: not one 'Three Months Ended' over a gold miner's dated quarters and their year's total)
      return new Set(yrs.map((y, j) => head(j))).size === yrs.length ? { n: yrs.length, head } : null;
    })();
    const classTotal = hdr.flat().some((x) => /^total$/i.test(x.t.trim())) && hdr.flat().some((x) => /^(common|preferred)( shares?)?$/i.test(x.t.trim()));
    const quarterCols = qEnds.length >= 3 && bare.every(Boolean) && qEnds.slice(1).every((e, k) => { const d = (Date.parse(e) - Date.parse(qEnds[k])) / 864e5; return d >= 88 && d <= 94; });
    const rows = [];
    let prevLabel = '', firstCls = null;
    // (POST-HOC 2026-12-01) a table cut into sections by product ('Copper' / 'Gold', each with its own 'Sales' line: a copper
    // miner's revenue note) gives no revenue from a line under such a section: it is that product's, not the company's
    const sections = tb.rows.slice(first).filter((r) => { const x = rowValues(r); return x.label && !x.vals.length; }).length;
    const partOf = (h) => sections >= 2 && h && !/:\s*$/.test(h) && !/revenue|sales|income|turnover|operations|continuing|statement|measures|metrics|financial|highlights|results|summary/i.test(h) && h.split(' ').length <= 3; // ('Financial measures:' heads the group's own revenue: a ride-hailing company's highlights)
    let block = 0; // (a label row naming a period starts another block of the table: Sea's 2025 segment rows below 2026's)
    // (POST-HOC 2026-12-02) a label row naming a duration inside the table ('For the nine months ended' under a retailer's three-month
    // revenue rows, with the same columns) heads the rows below it: a figure there is not the duration of the header above
    // (a retailer's nine months' 'Total net revenues' 971,688 had replaced the quarter's 309,593 as a larger total)
    let blockMonths = null, prevVals = true;
    const qHere = new Set();
    const epsKinds = new Set(tb.rows.slice(first).map((r) => /^(basic|diluted)\b.*\bper (ordinary |common )?share\b/i.exec(clean(rowValues(r).label ?? ''))?.[1]?.toLowerCase()).filter(Boolean));
    const onlyDiluted = epsKinds.size === 1 && epsKinds.has('diluted');
    // (POST-HOC 2026-12-06, fifth round) a column headed by a month alone ('September 2025') beside a quarter ending that month ('3Q25')
    // is the year to date: a Brazilian telecom's statements of income print '3Q25 | September 2025 | 3Q24 | September 2024', and its EPS
    // note then heads the nine months 'September 2025 | September 2024' alone; the document reads every such month alike
    for (const c of hdr.flat()) { const q = period(c.t, fyeMonth); if (q.months === 3 && q.end) qHere.add(q.end); }
    // (POST-HOC 2026-12-06, sixth round) a 'Unit' column gives each row its own unit ('Revenue | M$ | 681.4', 'Diluted weighted average
    // shares outstanding | M | 794.7': a gold miner's highlights table, whose counts were read as 794.7 shares)
    const unitCol = hdr.flat().find((x) => /^units?$/i.test(x.t))?.c0;
    const ROW_UNIT = { m: 1e6, 'm$': 1e6, '$m': 1e6, 'us$m': 1e6, mm: 1e6, k: 1e3, 'k$': 1e3, '$k': 1e3, b: 1e9, bn: 1e9, '$bn': 1e9, 'b$': 1e9 };
    // (POST-HOC 2026-12-06, the capex round's leftovers: two miners' statements end the operating section with an unlabelled total,
    // right above the investing heading, test/sec-foreign-ocf-unlabelled-1206.test.js) that row is the operating cash flow, in a
    // table with no labelled one; `inOps` = under an operating-activities heading (sub-headings such as 'Adjustments for:' keep it)
    const body = tb.rows.slice(first).map(rowValues), hasOcf = body.some((x) => x.label && x.vals.length && concept('', x.label) === 'ocf'); // (a label-only 'Cash Flows from Operating Activities' is the heading)
    let inOps = false;
    const ownDiluted = body.some((x) => x.label && x.vals.length && concept('', x.label) === 'shares_diluted');
    for (const [ri, r] of tb.rows.slice(first).entries()) {
      const { label, vals } = body[ri];
      if (label && !vals.length) inOps = /operating activities/i.test(label) || (inOps && !/investing|financing/i.test(label));
      const nextLabelled = !label && inOps && !hasOcf ? body.slice(ri + 1).find((x) => x.label) : null;
      // (POST-HOC 2026-12-02) a bare 'Attributable to:' heading under a profit line names that line's split (Nokia: 'Profit for
      // the period' then 'Attributable to:' / 'Equity holders of the parent'): the heading carries the profit line's name
      // (POST-HOC 2026-12-02, third round: an EPS heading over a sub-heading, 'Earnings per share attributable to the equity holders
      // ... (note 8)' / 'Net income' / 'Basic | Diluted' (a gold miner's statements), keeps the EPS words for the rows below)
      if (!vals.length) { if (label) { heading = /^(whereof |of which )?attributable to:?$/i.test(clean(label)) && /profit|net (income|earnings|loss)|loss for the/i.test(prevLabel) ? `${prevLabel} attributable to:` : !prevVals && /earnings per|per share|income per/i.test(heading) && !/per share|earnings per/i.test(label) ? `${heading} ${label}` : label; if (period(label).months || period(label).end) block++; if (period(label).months) blockMonths = period(label).months; prevVals = false; } continue; }
      // 'Weighted average number of shares' right under the basic or diluted EPS line is that line's count (Tower)
      // (and a plain weighted count is the basic one: SK hynix's 'Weighted average number of outstanding ordinary shares')
      prevVals = vals.length > 0;
      // (POST-HOC 2026-12-02: 'Weighted number of outstanding shares', no 'average': a shoe maker's two-class reconciliation)
      // (POST-HOC 2026-12-06, fifth round: 'Weighted average number of shares issued (thousands)' in a note table whose only EPS line is
      // 'Diluted earnings per share (in R$)' is the diluted count: a Brazilian telecom's note 33 (b), its basic count in (a)'s own table)
      // (POST-HOC 2026-12-07) never where the table prints a diluted count of its own: a gold miner's note, 'Diluted headline earnings per
      // ordinary share' then 'Number of shares' / 'Weighted average number of ordinary shares 509,353,643' / 'Dilutive weighted average
      // number of ordinary shares 510,446,777', had its basic count read as the diluted one
      const c = concept(heading, label) ?? (/^weighted (average )?(number of )?(outstanding )?(ordinary |common )?shares( outstanding| issued)?( \((in )?(thousands|millions)\))?$/i.test(clean(label)) ? ((/^diluted\b/i.test(prevLabel) || onlyDiluted) && !ownDiluted ? 'shares_diluted' : 'shares_basic') : null)
        ?? (nextLabelled && !nextLabelled.vals.length && /investing activities/i.test(nextLabelled.label) ? 'ocf' : null);
      prevLabel = label;
      // (POST-HOC 2026-12-06, sixth round) the discontinued section ends at its total ('Loss from discontinued operations'): the
      // 'Net (loss) income' and its split below it are the group's (GDS's statement), no longer that section's lines
      if (/^discontinued operations:?$/i.test(clean(heading)) && /\bfrom discontinued operations$/i.test(clean(label))) heading = '';
      if (!c || (c === 'revenue' && (altTitle || partOf(heading)))) continue;
      const own = /\((?:in )?(thousands?|millions?)( shares)?\)|\((000'?s|'000)\)/i.exec(`${heading} ${label}`);
      // (POST-HOC 2026-12-02, third round) a statement whose figures sit a column off its header (a payments company's 'Nine months
      // ended | Three months ended' over 'Notes | Sep 30, 2026 | Sep 30, 2025 | Sep 30, 2026 | Sep 30, 2025', its cells shifted by
      // the 'Notes' and bracket cells: the nine months' 0.56 was read as the quarter's): where the header has a 'Notes' column,
      // n dated columns under k durations (n a multiple of k), and the row n figures (after a note number), they map in order
      const pos = inOrder && (vals.length === inOrder.n || (vals.length === inOrder.n + 1 && /^\d{1,2}(\.\d)?$/.test(vals[0].raw))) ? vals.slice(vals.length - inOrder.n) : null;
      for (const v of vals) {
        if (inOrder && !pos) continue;
        const hs = pos ? (pos.includes(v) ? [inOrder.head(pos.indexOf(v))] : []) : over(v), header = hs.join(' ');
        if (!hs.length || /^(%|percent|change|inc(rease)?\b|dec(rease)?\b(?![\s.]*\d)|yoy|qoq|note)/i.test(hs.at(-1))) continue; // ratio, change and note columns
        if (segOver && !isTotal(segOver(v).join(' ').trim())) continue; // a segment's column
        // (POST-HOC 2026-12-02, third round) a pro forma column or table is not the company's own figures (an oil producer's 6-K of
        // pro forma statements after an acquisition: 'Year ended December 31, 2024 Pro forma' 2,924,137 read as its 2024 revenue)
        if (/pro[- ]?forma/i.test(`${header} ${titleOf(tb.pre)}`)) continue;
        // (POST-HOC 2026-12-02, third round: an amount per tonne, ounce or barrel is no total: a fertilizer maker's 'Gross margin |
        // Average dollars per tonne 2024' 82 read as its fourth quarter's gross profit)
        if (MONEY.has(c) && /\bper (tonne|ton|metric ton|ounce|oz|barrel|boe|bbl|pound|lb|unit|mwh|gj)\b|\/(t|oz|lb|boe|bbl)\b/i.test(header)) continue;
        // (POST-HOC 2026-12-02, third round) the parent company's own columns beside the consolidated ones ('Parent Company |
        // Consolidated' over 'March 2026 | March 2025 | March 2026': a Brazilian telecom's statements) are not the group's
        if (/\b(parent company|individual)\b/i.test(header) && hdr.flat().some((x) => /^consolidated$/i.test(x.t.trim()))) continue;
        // (POST-HOC 2026-12-02, third round) a correction of errors prints 'As Previously Reported | Correction | As corrected': only the
        // corrected column is the company's figure (a drone maker's 6-K/A of May 2026: 2025 revenue 509,504 as previously reported,
        // 417,981 as corrected, the figure of its 20-F); merge() lets a corrected figure win over the earlier prints
        if (/previously (reported|issued|presented)|\bcorrections?\b(?! of)|restatement adjustments?|\beffects? of (the )?(correction|restatement)/i.test(hs.at(-1)) && !/\bas (corrected|restated|revised)\b/i.test(hs.at(-1))) continue;
        // (POST-HOC 2026-12-02) in a table with a 'Notes' column, a whole number up to 60 on a per-share row is the note's number
        // where the cells sit off the header's columns (a payments company's 'Diluted Earnings per share | 14 | 0.56 | ...' read 14)
        if (/^eps/.test(c) && /^\d{1,2}$/.test(v.raw) && +v.raw <= 60 && /\bnotes?\b/i.test(hdr.flat().map((x) => x.t).join(' '))) continue;
        let p = period(header, fyeMonth);
        if (!p.months && p.end && /^\s*((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? 20\d\d|(0[1-9]|1[0-2])\/20\d\d)\s*$/i.test(header) && (qHere.has(p.end) || ytd.has(p.end))) {
          ytd.add(p.end); p = { ...p, months: ((+p.end.slice(5, 7) - fyeMonth + 11) % 12) + 1 };
        }
        if (!p.months && p.end && quarterCols) p = { ...p, months: 3 };
        // (a date the column gives itself wins over the title's: Sigma Lithium's '3/31/2025' under '... ended March 31 2026 and 2025')
        if (!p.months && dur && /\b20\d\d\b/.test(header)) { const q = period(`${dur} ${header}`, fyeMonth); p = { ...q, end: p.end ?? q.end }; }
        if (p.months && !p.end && endDay && /\b20\d\d\b/.test(header)) p = period(`${endDay} ${header}`, fyeMonth);
        // TSM's annual statements: 'STATEMENTS OF COMPREHENSIVE INCOME' over columns '2025' '2024', no duration anywhere
        const yOnly = /^\D*\b(20\d\d)\b\D*$/.exec(header);
        // (POST-HOC 2026-12-02, third round: or a note headed by the years alone whose years the same document's statements already
        // printed as twelve months: an oil major's EPS note, '2025 | 2024 | 2023' over 'Weighted average number of outstanding shares')
        const yEnd = yOnly && iso(+yOnly[1], fyeMonth, lastDay(+yOnly[1], fyeMonth)), seenYear = yEnd && [...known.keys()].some((kk) => kk.endsWith(`|12|${yEnd}`));
        if (!p.months && yOnly && !hdrDurs.length && (seenYear || /statements? of (consolidated )?(comprehensive )?(income|operations|cash flows|profit or loss|earnings)/i.test(tb.pre)))
          p = period(`year ended ${['', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][fyeMonth]} ${lastDay(+yOnly[1], fyeMonth)} ${yOnly[1]}`, fyeMonth);
        if (blockMonths && p.months && p.months !== blockMonths) continue;
        // (POST-HOC 2026-12-02, third round) a share count under a column headed 'Basic' or 'Diluted' is that count, whatever its row
        // says ('Weighted average shares outstanding | 1,641 | 1,641 | ...' under 'Basic | Diluted' pairs: a gold miner's EPS note,
        // whose diluted columns were dropped as repeats of the basic count)
        const col = /^shares_(basic|diluted)$/.test(c) && /^(basic|diluted)$/i.exec(hs.at(-1).trim())?.[1]?.toLowerCase();
        // (and a count split by share class, 'Common | Preferred | Total' (an oil major's EPS note, one EPS for both classes): the
        // total's column is the count; a class's own column is not)
        if (/^shares_/.test(c) && classTotal && /^(common|preferred|ordinary|class [a-z])( shares?)?$/i.test(hs.at(-1).trim())) continue;
        // (POST-HOC 2026-12-02, fourth round) a column of one share class, 'Class A | Class B' under the year (a shoe maker's EPS
        // reconciliation: net income, weighted shares per class): every such figure is kept in `classes` for the two-class count
        // (foreign-statements.js twoClass); a class other than the table's first is not the company's figure for the line
        const cls = /^class ([a-z])( (ordinary|common) shares?| shares?)?$/i.exec(hs.at(-1).trim())?.[1]?.toUpperCase();
        if (cls && p.months && p.end) {
          classes.push({ concept: col ? `shares_${col}` : c, cls, months: p.months, end: p.end, raw: v.raw, v: v.v, own, label, header, table: tb.n });
          firstCls ??= cls;
          if (cls !== firstCls) continue;
        }
        // (POST-HOC 2026-12-06, fifth round: an EPS 'Per ordinary share (cents)', an oil major's, is a hundredth of its currency)
        // (POST-HOC 2026-12-06, sixth round: or each figure marked 'c', '406.3 c', a miner's income statement)
        const cents = /^eps/.test(c) && (/\b(cents|pence)\b/i.test(`${heading} ${label}`) || !!v.cents);
        const rowK = unitCol == null ? null : ROW_UNIT[(r.find((x) => x.c0 === unitCol)?.t ?? '').replace(/\s/g, '').toLowerCase()] ?? null;
        if (p.months && p.end) rows.push({ c: col ? `shares_${col}` : c, v, p, label, header, own, r: tb.rows.indexOf(r), block, cents, rowK });
      }
    }
    // (POST-HOC 2026-12-02, third round) dots as thousands separators: a table with a stated unit of thousands or millions whose
    // every figure with a dot has exactly three digits after it and none has a comma ('Revenue | 16.892 | 29.700', EUR thousands:
    // a German machine maker's half years, read as 16.892 thousand) holds whole thousands
    const tUnit = scaleOf(hdr.flat().map((x) => x.t).join(' ')) ?? scaleOf(tb.pre);
    const dotted = rows.filter((x) => MONEY.has(x.c) && /\./.test(x.v.raw));
    if (tUnit >= 1e3 && dotted.length && dotted.every((x) => /^\(?[−-]?\d{1,3}(\.\d{3})+\)?$/.test(x.v.raw.replace(/\s/g, ''))) && !rows.some((x) => MONEY.has(x.c) && /,/.test(x.v.raw)))
      for (const x of dotted) x.v = { ...x.v, v: Math.sign(x.v.v) * +x.v.raw.replace(/[^\d]/g, ''), raw: `${x.v.raw} (dots as thousands separators)` };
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
    const unitOf = (c, v, own) => {
      const k = MONEY.has(c) ? scale : /^shares_/.test(c) ? (own ? (/^m/i.test(own[1] ?? '') ? 1e6 : 1e3) : sharesIn ?? (exceptShares ? 1 : scale)) : 1;
      return /^shares_/.test(c) && k > 1 && v * k > 2e11 ? 1 : k; // a count printed in units under a 'millions, except per share' title (STMicro)
    };
    for (const x of classes.filter((y) => y.table === tb.n && y.value == null)) x.value = +(x.v * unitOf(x.concept, x.v, x.own)).toPrecision(15);
    for (const { c, v, p, label, header, own, r, block, cents, rowK } of rows) {
      const k = rowK && (MONEY.has(c) || /^shares_/.test(c)) ? rowK : unitOf(c, v.v, own);
      const f = { concept: c, months: p.months, end: p.end, ccy: p.ccy ?? ccy, value: +((v.v * k) / (cents ? 100 : 1)).toPrecision(15), raw: v.raw, scale: k, label: cents ? `${label} (cents)` : label, header, table: tb.n, ...(/\bas (corrected|restated|revised)\b/i.test(header) ? { corrected: true } : {}) };
      if (!unit && !rowK && MONEY.has(c)) { noUnit.push(f); continue; } // an amount whose unit the document does not give is not used
      const isConv = !!(p.ccy && ccy && p.ccy !== ccy), key = `${c}|${p.months}|${p.end}`;
      // a revenue total below its parts in the same table wins over them (STMicro: 'Net sales' 3,748 + 'Other revenues' 9 =
      // 'NET REVENUES' 3,757)
      const SUM = c === 'revenue_party' || c === 'capex_stream' || c === 'capex' || c === 'capex_intangible'; // (POST-HOC 2026-12-06, capex round: a table's PP&E lines, and its intangibles lines, summed: a silver miner prints 'Expenditures on mining interests' and 'Acquisition of property, plant and equipment')
      const part = (c === 'revenue' || c === 'da' || c === 'da_part' || SUM) && (isConv ? conv : facts).find((x) => x.table === tb.n && x.concept === c && x.months === p.months && x.end === p.end);
      if (part && SUM) { if (!part.rows.includes(r) && !(/^capex(_intangible)?$/.test(c) && part.lines.includes(clean(label)))) { part.rows.push(r); part.lines.push(clean(label)); Object.assign(part, { value: +(part.value + f.value).toPrecision(15), label: `${part.label} + ${label}` }); } continue; }
      if (SUM) Object.assign(f, { rows: [r], lines: [clean(label)] }); // (the same line printed twice in one table, a free-cash-flow bridge's '(902,801)' and '902,801', is one line)
      if (part && c === 'revenue' && f.value > part.value) { Object.assign(part, f); if (!isConv) known.set(key, f.value); continue; }
      // ponytail: D&A lines of one table are summed by distinct figure; two functional lines of the same amount count once
      if (part && (c === 'da' || c === 'da_part')) {
        if (part.rows.includes(r) || part.block !== block) continue; // (another column of the same row: Sea's segments beside its consolidated D&A; another block)
        part.rows.push(r);
        if (!part.total && /^total\b/i.test(clean(label))) Object.assign(part, f, { total: true, parts: [f.value] });
        else if (!part.total && !part.parts.includes(f.value)) Object.assign(part, { value: +(part.value + f.value).toPrecision(15), label: `${part.label} + ${label}`, parts: [...part.parts, f.value] });
        if (!isConv) known.set(key, part.value);
        continue;
      }
      if (c === 'da' || c === 'da_part') Object.assign(f, { parts: [f.value], rows: [r], block, ...(/^total\b/i.test(clean(label)) ? { total: true } : {}) });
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
  // (POST-HOC 2026-12-02) D&A's parts are its D&A where the document prints no D&A line for the period, and only when they hold both
  // a depreciation and an amortisation line (a music streamer's 'Amortization of intangible assets' alone, 5 million in a non-GAAP
  // bridge, is not its D&A)
  for (const list of [facts, conv]) for (const x of list.filter((y) => y.concept === 'da_part' && /depreciat/i.test(y.label) && /amorti/i.test(y.label))) {
    if (!list.some((y) => y.concept === 'da' && y.months === x.months && y.end === x.end)) list.push({ ...x, concept: 'da', label: `${x.label} (its parts: no depreciation and amortisation line printed)` });
  }
  // (POST-HOC 2026-12-06, STNE) a note headed by the wrong years: a payments company's Q1 2025 interim notes head its net income
  // 'Three months ended March 31, 2024 | 2023' over 514,458 | 372,981 (its EPS note below heads the same figures 2025 | 2024), so
  // Q1 2024's 372,981 was read as Q1 2023's (226,639). A figure of the same line printed in the same document at another period
  // end, from another table, is a mislabelled copy: dropped where its period end is the rarer one in the document
  const n = new Map(); for (const x of facts) n.set(x.end, (n.get(x.end) ?? 0) + 1);
  const copy = (x) => MONEY.has(x.concept) && Math.abs(x.value) >= 1e5 && facts.some((y) => y !== x && y.concept === x.concept && y.months === x.months && y.end !== x.end && y.table !== x.table && y.value === x.value && n.get(y.end) > n.get(x.end));
  const own = (x) => x.concept !== 'revenue_party' && x.concept !== 'da_part' && !copy(x);
  return { facts: facts.filter(own), conv: conv.filter(own), noUnit, classes: classes.map(({ v, own: o, ...x }) => x) };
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
    // (POST-HOC 2026-12-02, third round) a figure printed 'As corrected' / 'As restated' wins over the vote of the earlier prints:
    // the latest corrected one
    const fixed = list.filter((x) => x.corrected).sort((a, b) => b.filed.localeCompare(a.filed) || a.scale - b.scale)[0];
    const best = fixed ?? top.reduce((b, x) => (top.filter((y) => same(x, y)).length > top.filter((y) => same(b, y)).length ? x : b), top[0]);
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
