// The validation of the SEC statements (the owner, 2026-11-30: «لازم نحط اختبارات يمر على كل معلومه ويتأكد أنها صحيحه
// ١٠٠٪ بعدين يأخذ كل الأسهم ويختبرها»): every stock, every fact, every check; a per-stock, per-check report and a summary.
//   node scripts/sec/validate.js <out dir of load-statements.js> <export dir> [golden fixture]
// Writes <out dir>/validation-report.txt (every failure: stock, period, field, both values, filing) and
// validation-summary.json, and prints the summary. Both name the owner's stocks: scratchpad only.
//
// The checks, fixed before the first run (a change after it is marked POST-HOC):
//   sums      the quarters inside each fiscal year (by their own start and end dates) add up to the year, for revenue,
//             net income, cash from operations and capex, within rounding: 2.5 units of the coarsest rounding among the
//             five figures (a figure filed in millions can be off by half a million each). Fewer than four quarters is
//             a failure of its own kind (a gap).
//   eps       a FILED EPS against net income to common / diluted shares of the same period: within 2%, or within half a
//             cent (EPS is filed rounded to the cent). Failures are explained as preferred dividends (filed for the
//             period while the numerator is NetIncomeLoss), two-class (the company files participating-securities
//             tags), else listed as unexplained.
//             POST-HOC (coordinator's research, 2026-11-30): the unrounded figure must ROUND to the filed cents (half a
//             cent, divided by the split factor for a figure put on today's basis); beyond that, under 2% is
//             "beyond rounding", over 2% with neither explanation is a filer tag error (an EPS tag that disagrees with
//             the filing's own net income / shares: 0.92 tagged where 629M / 327M = 1.92). Release figures are
//             checked the same way.
//   gaps      (POST-HOC, the coordinator's point 10) a period with net income but no revenue, or with CFO but no capex
//             (a non-financial company), or with net income but no CFO, or with no EPS at all: company facts leave out
//             a company's own extension tags (NVDA's fiscal 2018 capex). Counted per field over the whole history.
//             POST-HOC 2026-12-01: the loader now fills gaps in the site's window from the filings' own XBRL
//             (scripts/sec/xbrl.js); the summary's statements.xbrl counts that window's gaps before and after it, and
//             statements.refused the values the loader refused, by reason.
//   gross     a FILED gross profit = filed revenue - filed cost of revenue, within rounding (1.5 units).
//   balance   total assets = liabilities-and-equity (exactly, within rounding), and = total liabilities + total equity
//             (+ temporary equity when tagged), within rounding; no total-liabilities tag: not checkable, counted apart.
//   fcf       FCF = CFO - capex exactly, wherever all three exist.
//   periods   quarters are consecutive (no missing label between the first and the last), no label twice, each
//             quarter of revenue / net income / CFO starts the day after the previous one ends; years consecutive.
//   splits    no jump between consecutive quarters in diluted shares, shares outstanding or EPS by a split-like ratio
//             (1.5, 2, 3 ... 100 or the inverse, within 0.3% for shares, 3% for EPS) that a split explains but was not
//             adjusted; a jump no detected split explains is listed too.
//   golden    the hand-read values of test/fixtures/sec-golden.json: CFO, capex and FCF of the latest 10-K (the year) and
//             10-Q (year to date = the sum of the year's quarters to that date), to the dollar.
//   tv        TradingView's saved fq / fin values (the export's q/<sym> and cache/<sym>) per field and period:
//             within 1%, 1-2%, over 2%, or missing on one side. Labels are compared at the offset (-1, 0, +1 period)
//             where most revenues agree within 1%; an offset is reported as a labelling difference. A difference over
//             2% gets a likely cause when one fits: sign, x1000 scale, a split ratio, TradingView's total debt holding
//             leases, the neighbouring period's value, EPS rounding.
//             POST-HOC: SEC's EPS is compared UNROUNDED (TradingView keeps net income / shares); TradingView's EPS is
//             only its saved `eps` series (earnings_per_share_diluted_fq_h / _fy_h, GAAP); its earnings_per_share_fq /
//             _fy fields are adjusted (non-GAAP) and are never compared. eps_ttm: the sum of four quarters on each side
//             (TradingView's TTM is the sum of its four quarterly EPS). A bank's revenue difference is named when
//             TradingView's is the gross figure (interest income + noninterest income).
//   basis     POST-HOC (2026-12-01, fourth round, after two faults found by hand: a share count 1,000 times too big, and a
//             per-share history put on a wrong split basis with the page's net income empty): per stock, (1) a weighted
//             share count 1,000 or 1,000,000 times (or 1/1,000 of) the same period's shares outstanding, within 15%
//             (either may be the one tagged at the wrong scale; outstanding counts are not used by the site);
//             (2) the loader's basis check fired (statements.js basisBreak: per-share figures filed before a date are
//             refused), one row with its reason; (3) a fiscal year's EPS as the page reads it (shadow.js cell) over 100
//             times today's price in absolute value, from the export's saved quotes: a split the ledger missed, or a real
//             collapse of the share basis, to be read by hand; (4) a fiscal year whose SEC net income is filed but whose
//             net income as the page reads it is empty.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { splitRatio, addDays, unitOf } from './statements.js';
import { cell } from '../site/shadow.js';

const val = (x) => (x && Number.isFinite(x.value) ? x.value : null);
const filing = (x) => (x ? (x.accn ? `${x.form ?? ''} ${x.accn} filed ${x.filed}` : x.derived ? `derived: ${x.derived}${x.from?.[0]?.accn ? ` (${x.from.map((p) => (typeof p === 'string' ? p : `${p.accn}`)).join(', ')})` : ''}` : x.from ? x.from.map((p) => p.accn).join(' + ') : '') : '');
export { unitOf }; // the rounding unit of a filed figure (statements.js: the Q4 EPS check shares it)
const tolOf = (vals, k) => k * Math.min(...vals.map(unitOf));
const fail = (o) => ({ ok: false, ...o });
const pass = (o) => ({ ok: true, ...o });

/** sums: the year's quarters add up to the year */
export function checkSums(s, fields = ['revenue', 'net_income', 'cfo', 'capex']) {
  const out = [];
  s.fin.labels.forEach((label, i) => {
    for (const f of fields) {
      const y = s.fin.series[f][i];
      if (val(y) == null || !y.start) continue;
      const qs = s.fq.series[f].filter((q) => val(q) != null && q.start >= y.start && q.end <= y.end);
      const base = { check: 'sums', period: `FY ${label}`, field: f, sec: y.value };
      if (qs.length !== 4) { out.push(fail({ ...base, other: `${qs.length} quarters`, cause: qs.length ? 'fewer than four quarters inside the year' : 'no quarter of the year in XBRL (before its XBRL filings began, or not tagged)', filing: filing(y) })); continue; }
      const sum = qs.reduce((a, q) => a + q.value, 0), d = sum - y.value, tol = tolOf([y.value, ...qs.map((q) => q.value)], 2.5);
      if (Math.abs(d) <= tol) { out.push(pass(base)); continue; }
      const tags = new Set([y, ...qs].map((x) => x.tag ?? x.derived)), filed = new Set([y, ...qs].map((x) => x.filed).filter(Boolean));
      const cause = tags.size > 1 ? 'the year and its quarters are under different tags' : qs.some((q) => q.orig) || y.orig ? 'restated: year and quarters from different filings' : filed.size > 1 ? 'year and quarters from different filings' : 'unexplained';
      out.push(fail({ ...base, other: sum, diff: d, cause, filing: `year ${filing(y)}; quarters ${qs.map((q) => `${q.end} ${q.tag ?? ''} ${q.accn ?? q.derived}`).join('; ')}` }));
    }
  });
  return out;
}

/** eps: a filed EPS against net income to common / diluted shares */
export function checkEps(s) {
  const out = [];
  for (const [p, name] of [[s.fq, 'Q'], [s.fin, 'FY']]) p.labels.forEach((label, i) => {
    const e = p.series.eps[i], n = p.series.net_income_common[i], sh = p.series.diluted_shares[i];
    // filed EPS against filed (not derived) net income and shares only (POST-HOC: derived Q2/Q3 shares made false alarms)
    if (val(e) == null || e.derived || val(n) == null || n.derived || !(val(sh) > 0) || sh.derived) return;
    const implied = n.value / sh.value, d = e.value - implied, base = { check: 'eps', period: `${name === 'Q' ? '' : 'FY '}${label}`, field: 'eps', sec: e.value };
    if (Math.abs(d) <= 0.005 / (e.split ?? 1) + 1e-9) { out.push(pass(base)); return; }
    const pref = val(p.series.preferred_dividends?.[i]);
    const cause = pref && n.tag === 'NetIncomeLoss' ? 'preferred dividends (numerator is net income before them)' : s.twoClass?.length ? 'two-class method (participating securities)'
      : Math.abs(d) <= 0.02 * Math.abs(e.value) ? 'beyond rounding, under 2%'
        : Math.abs(e.value + implied) <= 0.005 + 0.02 * Math.abs(e.value) ? 'filer tag error: EPS tagged with the wrong sign'
          : [1e3, 1e-3, 1e6, 1e-6].some((k) => Math.abs(e.value - implied * k) <= 0.02 * Math.abs(e.value)) ? 'filer tag error: shares or net income tagged at the wrong scale'
            : "filer tag error: the EPS tag disagrees with the filing's own net income / shares";
    out.push(fail({ ...base, other: implied, diff: d, cause, filing: `${filing(e)}; NI ${n.tag} ${n.value}; shares ${sh.value}` }));
  });
  return out;
}

/** gross: a filed gross profit = filed revenue - filed cost of revenue */
export function checkGross(s) {
  const out = [];
  for (const [p, name] of [[s.fq, ''], [s.fin, 'FY ']]) p.labels.forEach((label, i) => {
    const g = p.series.gross_profit[i], r = p.series.revenue[i], c = p.series.cost_of_revenue[i];
    if ([g, r, c].some((x) => val(x) == null || x.derived)) return;
    const d = g.value - (r.value - c.value), base = { check: 'gross', period: name + label, field: 'gross_profit', sec: g.value };
    out.push(Math.abs(d) <= tolOf([g.value, r.value, c.value], 1.5) ? pass(base)
      : fail({ ...base, other: r.value - c.value, diff: d, cause: r.tag === 'Revenues' ? 'revenue tag holds more than the gross-profit revenue line' : 'unexplained', filing: `${filing(g)}; revenue ${r.tag}; cost ${c.tag}` }));
  });
  return out;
}

/** balance: assets = liabilities and equity = liabilities + equity (+ temporary equity) */
export function checkBalance(s) {
  const out = [];
  for (const [p, name] of [[s.fq, ''], [s.fin, 'FY ']]) p.labels.forEach((label, i) => {
    const a = p.series.total_assets[i], le = p.series.liabilities_and_equity[i], l = p.series.total_liabilities[i], e = p.series.total_equity[i], m = p.series.mezzanine[i];
    if (val(a) == null) return;
    const base = { check: 'balance', period: name + label, field: 'total_assets', sec: a.value };
    if (val(le) != null) out.push(Math.abs(a.value - le.value) <= tolOf([a.value, le.value], 1.5) ? pass({ ...base, part: 'A = L&E' })
      : fail({ ...base, part: 'A = L&E', other: le.value, diff: a.value - le.value, cause: 'assets differ from liabilities and equity', filing: filing(a) }));
    if (val(l) == null || val(e) == null) { out.push({ ok: null, ...base, part: 'A = L + E', cause: val(l) == null ? 'no total liabilities tag' : 'no equity tag' }); return; }
    const sum = l.value + e.value + (val(m) ?? 0), d = a.value - sum;
    out.push(Math.abs(d) <= tolOf([a.value, l.value, e.value], 2) ? pass({ ...base, part: 'A = L + E' })
      : fail({ ...base, part: 'A = L + E', other: sum, diff: d, cause: e.tag === 'StockholdersEquity' ? 'equity without non-controlling interests or other equity-like lines' : 'a line between liabilities and equity not tagged', filing: `${filing(a)}; L ${l.tag}; E ${e.tag}` }));
  });
  return out;
}

/** fcf: FCF = CFO - capex exactly */
export function checkFcf(s) {
  const out = [];
  for (const [p, name] of [[s.fq, ''], [s.fin, 'FY ']]) p.labels.forEach((label, i) => {
    const f = p.series.fcf[i], c = p.series.cfo[i], x = p.series.capex[i];
    if (val(c) == null || val(x) == null || ['bank', 'broker', 'insurer'].includes(s.kind)) return; // no FCF for financials, by rule
    const base = { check: 'fcf', period: name + label, field: 'fcf', sec: val(f) };
    out.push(val(f) === c.value - x.value ? pass(base) : fail({ ...base, other: c.value - x.value, cause: 'FCF is not CFO - capex', filing: `${filing(c)}; ${filing(x)}` }));
  });
  return out;
}

const qIndex = (l) => { const m = /^Q([1-4]) (\d{4})$/.exec(l); return m ? +m[2] * 4 + +m[1] - 1 : null; };
/** periods: no gaps, no duplicates, each quarter starting the day after the previous */
export function checkPeriods(s) {
  const out = [], q = s.fq.labels.map(qIndex), seen = new Set();
  q.forEach((n, i) => {
    const base = { check: 'periods', period: s.fq.labels[i], field: 'label' };
    if (seen.has(n)) out.push(fail({ ...base, cause: 'the same quarter twice', other: s.fq.ends[i] }));
    else if (i && n !== q[i - 1] + 1) out.push(fail({ ...base, cause: `gap: ${n - q[i - 1] - 1} quarter(s) missing before it`, other: s.fq.labels[i - 1] }));
    else out.push(pass(base));
    seen.add(n);
    if (!i) return;
    for (const f of ['revenue', 'net_income', 'cfo']) {
      const a = s.fq.series[f][i - 1], b = s.fq.series[f][i];
      if (val(a) == null || val(b) == null || n !== q[i - 1] + 1) continue;
      const bb = { check: 'periods', period: s.fq.labels[i], field: f };
      out.push(b.start === addDays(a.end, 1) ? pass(bb) : fail({ ...bb, cause: 'the quarter does not start the day after the previous one ends', sec: `${b.start}..${b.end}`, other: `previous ends ${a.end}`, filing: filing(b) }));
    }
  });
  const y = s.fin.labels.map(Number);
  y.forEach((n, i) => {
    const base = { check: 'periods', period: `FY ${n}`, field: 'label' };
    out.push(i && n === y[i - 1] ? fail({ ...base, cause: 'the same year twice', other: s.fin.ends[i] }) : i && n !== y[i - 1] + 1 ? fail({ ...base, cause: `gap: ${n - y[i - 1] - 1} year(s) missing before it` }) : pass(base));
  });
  return out;
}

/** splits: no split-like jump left between consecutive quarters */
export function checkSplits(s) {
  const out = [];
  for (const f of ['diluted_shares', 'shares_outstanding', 'eps']) {
    const v = s.fq.series[f];
    for (let i = 1; i < v.length; i++) {
      const a = val(v[i - 1]), b = val(v[i]);
      if (!(a > 0) || !(b > 0)) continue;
      const base = { check: 'splits', period: s.fq.labels[i], field: f };
      const r = f === 'eps' ? epsJump(b / a) : splitRatio(b / a);
      if (!r && f !== 'eps' && [1e3, 1e6].some((k) => Math.abs((b / a) / k - 1) < 0.1 || Math.abs((a / b) / k - 1) < 0.1)) { out.push(fail({ ...base, sec: b, other: a, cause: 'a share count filed at the wrong scale (x1000)', filing: filing(v[i]) })); continue; }
      if (!r) { out.push(pass(base)); continue; }
      const known = (s.splits ?? []).find((x) => Math.abs(x.ratio - 1 / r) < 1e-9 || Math.abs(x.ratio - r) < 1e-9);
      // EPS can double or halve on its own (SBUX's December 2014 quarter held a one-off gain); an EPS jump is a failure
      // only when the diluted shares jump by the inverse at the same quarter (POST-HOC)
      const sh = s.fq.series.diluted_shares, shr = val(sh[i]) > 0 && val(sh[i - 1]) > 0 ? splitRatio(val(sh[i]) / val(sh[i - 1])) : null;
      if (f === 'eps' && !(shr && Math.abs(shr * r - 1) < 0.05)) { out.push(pass(base)); continue; }
      out.push(fail({ ...base, sec: b, other: a, ratio: r, cause: known ? `split of ${known.ratio} (dated ${known.date}) not adjusted here` : 'a split-like jump no detected split explains', filing: filing(v[i]) }));
    }
  }
  return out;
}
const epsJump = (r) => { for (const k of [2, 3, 4, 5, 10, 20]) { if (Math.abs(r * k - 1) <= 0.03) return 1 / k; if (Math.abs(r / k - 1) <= 0.03) return k; } return null; };

/** basis: share counts, per-share figures and the page's net income on one basis (see the header); close: today's price */
export function checkBasis(s, close = null) {
  const out = [], near = (m) => [1e3, 1e6].some((k) => Math.abs(m / k - 1) < 0.15);
  for (const [p, nm] of [[s.fq, ''], [s.fin, 'FY ']]) p.labels.forEach((l, i) => {
    const d = val(p.series.diluted_shares?.[i]), o = val(p.series.shares_outstanding?.[i]);
    if (!(d > 0) || !(o > 0)) return;
    const base = { check: 'basis', period: nm + l, field: 'diluted_shares' };
    out.push(near(Math.max(d / o, o / d)) ? fail({ ...base, sec: d, other: o, cause: 'diluted and outstanding share counts 1,000 times apart: one of them tagged at the wrong scale and not put back', filing: filing(p.series.diluted_shares[i]) }) : pass(base));
  });
  if (s.basisBreak) out.push(fail({ check: 'basis', period: `filed before ${s.basisBreak.date}`, field: 'per-share', cause: 'per-share history refused: the split ledger does not reconcile the filings', sec: null, other: null, filing: s.basisBreak.accn }));
  s.fin.labels.forEach((l, i) => {
    const e = cell('eps', s.fin.series, i).value, ni = cell('net_income', s.fin.series, i), filed = val(s.fin.series.net_income?.[i]);
    if (e != null && close > 0) out.push(Math.abs(e) > 100 * close ? fail({ check: 'basis', period: `FY ${l}`, field: 'eps', sec: e, other: close, cause: 'EPS over 100 times today\'s price: a split basis to check by hand', filing: filing(s.fin.series.eps_continuing?.[i]?.value != null ? s.fin.series.eps_continuing[i] : s.fin.series.eps[i]) }) : pass({ check: 'basis', period: `FY ${l}`, field: 'eps' }));
    if (filed != null) out.push(ni.value == null ? fail({ check: 'basis', period: `FY ${l}`, field: 'net_income', sec: filed, other: null, cause: `the page's net income is empty where the SEC's is filed: ${ni.why ?? 'no reason'}` }) : pass({ check: 'basis', period: `FY ${l}`, field: 'net_income' }));
  });
  return out;
}

/** golden: the hand-read cash-flow values, to the dollar; POST-HOC (2026-12-01, fifth round): the hand-read borrowings
 *  (`debt`, total_debt) and cash and short-term investments (`cash`, cash_sti) at the filing's balance-sheet date, within
 *  1% of the value or one of its `alt`ernative definitions (carrying amounts against the face value some notes print) */
export function checkGolden(s, g) {
  const out = [];
  for (const f of g.filings ?? []) for (const k of ['cfo', 'capex', 'fcf', 'debt', 'cash']) {
    const want = f[k]?.value, field = f[k]?.field ?? k, bal = k === 'debt' || k === 'cash';
    if (want == null) continue;
    const base = { check: 'golden', period: `${f.form} ${f.start}..${f.end}`, field, other: want, url: f[k].url ?? f.url };
    let got = null;
    if (bal) {
      const p = /^10-K/.test(f.form) ? s.fin : s.fq;
      got = val(p.series[field]?.[p.ends.indexOf(f.end)]);
      const hit = got != null && [want, ...(f[k].alt ?? [])].some((w) => Math.abs(got - w) <= 0.01 * Math.abs(w));
      out.push(hit ? pass({ ...base, sec: got }) : fail({ ...base, sec: got, diff: got == null ? null : got - want, cause: got == null ? 'not in the SEC series' : 'over 1% from the filing as read' }));
      continue;
    }
    if (/^10-K/.test(f.form)) got = val(s.fin.series[field][s.fin.ends.indexOf(f.end)]);
    else {
      const qs = s.fq.series[field].filter((q) => val(q) != null && q.start >= f.start && q.end <= f.end);
      if (qs.length && qs[0].start === f.start && qs.at(-1).end === f.end) got = qs.reduce((a, q) => a + q.value, 0);
    }
    out.push(got === want ? pass({ ...base, sec: got }) : fail({ ...base, sec: got, diff: got == null ? null : got - want, cause: got == null ? 'not in the SEC series' : 'differs from the filing as read' }));
  }
  return out;
}

const TV_FIELDS = ['revenue', 'net_income', 'eps', 'gross_profit', 'fcf', 'ebitda', 'total_debt'];
const near = (a, b, p) => Math.abs(a - b) <= p * Math.max(Math.abs(a), Math.abs(b));
/** the label offset (-1, 0, +1 period) at which most revenues of the two sources agree within 1% */
export function bestOffset(secP, tvP, step) {
  const tv = new Map(tvP.labels.map((l, i) => [l, val(tvP.series.revenue?.[i])]));
  let best = { off: 0, n: -1 };
  for (const off of [0, -1, 1]) {
    let n = 0;
    secP.labels.forEach((l, i) => { const t = tv.get(step(l, off)), v = val(secP.series.revenue[i]); if (t != null && v != null && near(t, v, 0.01)) n++; });
    if (n > best.n) best = { off, n };
  }
  return best.off;
}
const qStep = (l, off) => { const n = qIndex(l) + off; return `Q${(n % 4) + 1} ${Math.floor(n / 4)}`; };
const yStep = (l, off) => String(+l + off);
/** why two figures differ, when a simple reason fits */
export function likelyCause(f, sec, tv, ctx = {}) {
  if (sec == null && f === 'total_debt' && ctx.leases != null && near(ctx.leases, tv, 0.02)) return 'TradingView total debt is lease liabilities only (no borrowings tagged)';
  if (sec == null) return 'not in the SEC series';
  if (tv == null) return 'not in TradingView';
  if (Math.sign(sec) === -Math.sign(tv) && near(-sec, tv, 0.01)) return 'sign';
  for (const k of [1e3, 1e6]) if (near(sec * k, tv, 0.01) || near(sec, tv * k, 0.01)) return `scale x${k}`;
  const r = splitRatio(sec / tv);
  if (r && (f === 'eps' || f === 'diluted_shares')) return `split ratio ${r}`;
  if (f === 'revenue' && ctx.gross != null && near(ctx.gross, tv, 0.02)) return "TradingView's bank revenue is gross (interest income + noninterest income)";
  if (f === 'total_debt' && ctx.leases != null && near(sec + ctx.leases, tv, 0.02)) return 'TradingView total debt includes lease liabilities';
  if (f === 'eps' && Math.abs(sec - tv) <= 0.0051) return 'EPS rounding';
  if ((ctx.neighbours ?? []).some((n) => n != null && near(n, tv, 0.01))) return "TradingView's figure is the neighbouring period's";
  if (f === 'fcf' && ctx.cfo != null && near(ctx.cfo, tv, 0.01)) return 'TradingView FCF = CFO (no capex)';
  if (f === 'ebitda' && ctx.oi != null && ctx.da == null) return 'no D&A tagged';
  return 'definition or tag differs';
}
/** the SEC EPS compared with TradingView: unrounded when it rounds to the filed cents, else the filed figure (a filing
 *  whose own shares are at the wrong scale gives a meaningless unrounded figure) */
export function epsOf(e) {
  if (!e || val(e) == null) return null;
  if (e.unrounded == null || e.derived) return e.unrounded ?? e.value;
  return Math.abs(e.unrounded - e.value) <= 0.005 / (e.split ?? 1) + 1e-9 ? e.unrounded : e.value;
}

/** tv: per field and period, SEC against TradingView */
export function compareTv(s, tvQ, tvFin) {
  const out = [];
  for (const [p, tvp, step, name] of [[s.fq, tvQ, qStep, ''], [s.fin, tvFin, yStep, 'FY ']]) {
    if (!tvp?.labels?.length) continue;
    const off = bestOffset(p, tvp, step), tvAt = new Map(tvp.labels.map((l, i) => [l, i]));
    if (off) out.push({ check: 'tv', ok: false, period: `${name}all`, field: 'label', cause: `TradingView labels these periods ${off > 0 ? 'one later' : 'one earlier'}`, offset: off });
    p.labels.forEach((l, i) => {
      const j = tvAt.get(step(l, off));
      if (j == null) return;
      for (const f of TV_FIELDS) {
        const sec = f === 'eps' ? epsOf(p.series.eps[i]) : val(p.series[f][i]), tv = val(tvp.series[f]?.[j]);
        if (sec == null && tv == null) continue;
        if (f === 'fcf' && sec == null && ['bank', 'broker', 'insurer'].includes(s.kind)) continue; // no FCF for financials, by rule
        const base = { check: 'tv', period: name + l, field: f, sec, other: tv, filing: filing(p.series[f][i]) };
        const d = sec != null && tv != null ? Math.abs(sec - tv) / Math.max(Math.abs(sec), Math.abs(tv), 1e-9) : null;
        const band = d == null ? 'missing' : d <= 0.01 ? '<=1%' : d <= 0.02 ? '1-2%' : '>2%';
        if (band === '<=1%') { out.push(pass({ ...base, band })); continue; }
        const neighbours = [val(p.series[f][i - 1]), val(p.series[f][i + 1])];
        out.push(fail({ ...base, band, cause: likelyCause(f, sec, tv, { leases: val(p.series.leases?.[i]), gross: val(p.series.revenue_gross?.[i]), neighbours, cfo: val(p.series.cfo[i]), oi: val(p.series.operating_income[i]), da: val(p.series.da[i]) }) }));
      }
    });
  }
  return out;
}

/** eps_ttm: four consecutive quarters' EPS summed on each side (SEC unrounded), at the label offset of compareTv */
export function compareTtm(s, tvQ) {
  const out = [];
  if (!tvQ?.labels?.length) return out;
  const off = bestOffset(s.fq, tvQ, qStep), tvAt = new Map(tvQ.labels.map((l, i) => [l, i])), q = s.fq.labels.map(qIndex);
  const eps = (i) => epsOf(s.fq.series.eps[i]);
  for (let i = 3; i < q.length; i++) {
    if (q[i] - q[i - 3] !== 3) continue;
    const js = [0, 1, 2, 3].map((k) => tvAt.get(qStep(s.fq.labels[i - k], off)));
    const sv = [0, 1, 2, 3].map((k) => eps(i - k)), tv = js.map((j) => (j == null ? null : val(tvQ.series.eps?.[j])));
    if (sv.some((x) => x == null) || tv.some((x) => x == null)) continue;
    const a = sv.reduce((x, y) => x + y, 0), b = tv.reduce((x, y) => x + y, 0), d = Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-9);
    const band = d <= 0.01 ? '<=1%' : d <= 0.02 ? '1-2%' : '>2%', base = { check: 'tv', period: `TTM to ${s.fq.labels[i]}`, field: 'eps_ttm', sec: a, other: b, band };
    out.push(band === '<=1%' ? pass(base) : fail({ ...base, cause: Math.abs(a - b) <= 0.02 ? 'EPS rounding' : 'a quarter differs (see eps)' }));
  }
  return out;
}

/** gaps: a value company facts do not hold while the period has its neighbours (see the header) */
export function checkGaps(s) {
  const out = [], fin = ['bank', 'broker', 'insurer'].includes(s.kind);
  for (const [p, name] of [[s.fq, ''], [s.fin, 'FY ']]) p.labels.forEach((label, i) => {
    const has = (f) => val(p.series[f][i]) != null, base = { check: 'gaps', period: name + label };
    const rules = [['revenue', has('net_income')], ['cfo', has('net_income')], ['eps', has('net_income')], ['capex', !fin && has('cfo')]];
    for (const [f, due] of rules) if (due) out.push(has(f) ? pass({ ...base, field: f }) : fail({ ...base, field: f, cause: 'not in us-gaap company facts (an extension tag, or not filed)' }));
  });
  return out;
}

/** FCF evidence for the capex rule: TradingView's FCF against CFO - capex as built, without the software part and
 *  without the equipment-on-lease part */
export function fcfEvidence(s, tvQ, tvFin) {
  const rows = [];
  for (const [p, tvp, step] of [[s.fq, tvQ, qStep], [s.fin, tvFin, yStep]]) {
    if (!tvp?.labels?.length) continue;
    const off = bestOffset(p, tvp, step), tvAt = new Map(tvp.labels.map((l, i) => [l, i]));
    p.labels.forEach((l, i) => {
      const j = tvAt.get(step(l, off)), c = p.series.capex[i], cfo = val(p.series.cfo[i]), tv = j == null ? null : val(tvp.series.fcf?.[j]);
      if (tv == null || cfo == null || val(c) == null) return;
      const parts = c.from?.length ? c.from : [c], part = (re) => parts.filter((x) => re.test(x.tag ?? '')).reduce((a, x) => a + x.value, 0);
      const sw = part(/Software/), lease = part(/EquipmentOnLease/);
      rows.push({ ppeTag: parts[0].tag, software: sw !== 0, lease: lease !== 0, rule: near(cfo - c.value, tv, 0.01), noSoftware: near(cfo - (c.value - sw), tv, 0.01),
        noLease: near(cfo - (c.value - lease), tv, 0.01), cfoOnly: near(cfo, tv, 0.01) });
    });
  }
  return rows;
}

export function validateStock(s, tv, golden, close = null) {
  return [...checkSums(s), ...checkEps(s), ...checkGross(s), ...checkBalance(s), ...checkFcf(s), ...checkPeriods(s), ...checkSplits(s), ...checkGaps(s), ...checkBasis(s, close),
    ...(golden ? checkGolden(s, golden) : []), ...(tv ? [...compareTv(s, tv.fq, tv.fin), ...compareTtm(s, tv.fq)] : [])];
}

/** counts per check: stocks, facts, pass, fail, not checkable; causes with up to 3 examples */
export function summarise(results) {
  const by = {};
  for (const [sym, rs] of Object.entries(results)) for (const r of rs) {
    const c = (by[r.check] ??= { stocks: new Set(), failStocks: new Set(), facts: 0, pass: 0, fail: 0, na: 0, causes: {}, bands: {} });
    c.stocks.add(sym); c.facts += 1;
    if (r.band) c.bands[r.band] = (c.bands[r.band] ?? 0) + 1;
    if (r.ok === true) c.pass += 1; else if (r.ok === null) c.na += 1;
    else {
      c.fail += 1; c.failStocks.add(sym);
      const k = `${r.field === 'label' ? '' : r.field + ': '}${r.cause}`, x = (c.causes[k] ??= { n: 0, stocks: new Set(), examples: [] });
      x.n += 1; x.stocks.add(sym);
      if (x.examples.length < 3) x.examples.push(`${sym} ${r.period} ${r.field} SEC ${fmt(r.sec)} vs ${fmt(r.other)}${r.filing ? ` [${r.filing}]` : ''}`);
    }
  }
  return Object.fromEntries(Object.entries(by).map(([k, c]) => [k, { stocks: c.stocks.size, stocksAllPass: c.stocks.size - c.failStocks.size, facts: c.facts, pass: c.pass, fail: c.fail, notCheckable: c.na, bands: c.bands,
    causes: Object.entries(c.causes).sort((a, b) => b[1].n - a[1].n).map(([cause, x]) => ({ cause, n: x.n, stocks: x.stocks.size, examples: x.examples })) }]));
}
const fmt = (v) => (typeof v === 'number' ? (Math.abs(v) >= 1e5 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : String(+v.toFixed(4))) : String(v ?? '—'));

function main() {
  const [out, dir, goldenFile = 'test/fixtures/sec-golden.json'] = process.argv.slice(2);
  if (!out || !dir) { console.error('usage: node scripts/sec/validate.js <out dir> <export dir> [golden fixture]'); process.exit(1); }
  const golden = existsSync(goldenFile) ? JSON.parse(readFileSync(goldenFile, 'utf8')).companies ?? {} : {};
  const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
  const results = {}, lines = [], evidence = [];
  const stocks = readdirSync(`${out}/stocks`).map((f) => read(`${out}/stocks/${f}`));
  // today's price per symbol: the newest saved quote of the export (qsnap rows), for the basis check
  const close = {};
  for (const f of existsSync(`${dir}/qsnap`) ? readdirSync(`${dir}/qsnap`) : []) for (const r of Object.values(((d) => d?.data ?? d)(read(`${dir}/qsnap/${f}`))?.rows ?? {})) if (r?.sym && r.row?.close > 0 && !(close[r.sym]?.at > r.at)) close[r.sym] = { at: r.at, c: r.row.close };
  for (const s of stocks) {
    const tv = { fq: read(`${dir}/q/${s.sym}.json`)?.fq, fin: read(`${dir}/cache/${s.sym}.json`)?.fin };
    const t = s.sym.split(':')[1];
    results[s.sym] = validateStock(s, tv, golden[t], close[s.sym]?.c ?? null);
    evidence.push(...fcfEvidence(s, tv.fq, tv.fin));
  }
  for (const t of Object.keys(golden)) { const s = read(`${out}/golden/${t}.json`); if (s) results[`golden:${t}`] = validateStock(s, null, golden[t]); }
  for (const [sym, rs] of Object.entries(results)) {
    const bad = rs.filter((r) => r.ok === false);
    const per = Object.entries(rs.reduce((c, r) => { const x = (c[r.check] ??= [0, 0]); x[r.ok === false ? 1 : 0] += 1; return c; }, {})).map(([k, [p, f]]) => `${k} ${p}/${p + f}`).join(' · ');
    lines.push(`== ${sym}: ${per}`);
    for (const r of bad) lines.push(`  ${r.check} ${r.period} ${r.field}${r.part ? ` (${r.part})` : ''}: SEC ${fmt(r.sec)} vs ${fmt(r.other)}${r.diff != null ? ` (diff ${fmt(r.diff)})` : ''}${r.band ? ` [${r.band}]` : ''} — ${r.cause}${r.filing ? ` — ${r.filing}` : ''}${r.url ? ` — ${r.url}` : ''}`);
  }
  const sum = summarise(results);
  const ev = (rows) => ({ n: rows.length, rule: rows.filter((r) => r.rule).length, noSoftware: rows.filter((r) => r.noSoftware).length, noLease: rows.filter((r) => r.noLease).length, cfoOnly: rows.filter((r) => r.cfoOnly).length });
  const capex = { all: ev(evidence), withSoftware: ev(evidence.filter((r) => r.software)), withLease: ev(evidence.filter((r) => r.lease)), byPpeTag: Object.fromEntries([...new Set(evidence.map((r) => r.ppeTag))].map((t) => [t, ev(evidence.filter((r) => r.ppeTag === t))])) };
  // per-field bands of the TradingView comparison, and what the statements carry
  const tvBands = {};
  for (const rs of Object.values(results)) for (const r of rs) if (r.check === 'tv' && r.band) { const b = (tvBands[r.field] ??= {}); b[r.band] = (b[r.band] ?? 0) + 1; }
  const stats = { q4Eps: { release: 0, derived: 0, releaseDiffers: 0, releaseHow: {}, releaseRestated: 0, missing: 0 }, restatedValues: 0, preIpoStocks: 0, splits: 0, splitStocks: 0, predecessor: 0, kinds: {},
    // POST-HOC 2026-12-01: the window's gaps before and after the filings' own XBRL (scripts/sec/xbrl.js), values refused
    xbrl: { stocks: 0, filings: 0, unread: 0, added: 0, gaps: {}, remaining: {}, remainingStocks: {}, classes: 0 }, refused: {}, refusedStocks: 0, scaledShares: 0, listedDrop: 0 };
  const add = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
  for (const st of stocks) {
    stats.kinds[st.kind] = (stats.kinds[st.kind] ?? 0) + 1;
    if (st.ipo) stats.preIpoStocks += 1;
    if (st.predecessor) stats.predecessor += 1;
    stats.splits += st.splits.length; if (st.splits.length) stats.splitStocks += 1;
    for (const end of st.fin.ends) {
      const e = st.fq.series.eps[st.fq.ends.indexOf(end)];
      if (!e) continue;
      if (e.value == null) { stats.q4Eps.missing += 1; continue; }
      if (e.release === true) { stats.q4Eps.release += 1; add(stats.q4Eps.releaseHow, e.how ?? 'agrees'); } else if (e.derived) stats.q4Eps.derived += 1;
      if (e.release?.differs) stats.q4Eps.releaseDiffers += 1;
      if (e.release?.restated) stats.q4Eps.releaseRestated += 1;
    }
    if (st.ext) {
      const x = stats.xbrl; x.stocks += 1; x.filings += st.ext.filings; x.unread += st.ext.unread; x.added += st.ext.added; if (st.ext.classes?.length) x.classes += 1;
      for (const [f, k] of Object.entries(st.ext.gaps ?? {})) add(x.gaps, f, k);
      for (const [f, k] of Object.entries(st.ext.remaining ?? {})) { add(x.remaining, f, k); add(x.remainingStocks, f); }
    }
    for (const r of st.refused ?? []) add(stats.refused, `${r.field}: ${r.reason.replace(/[\d.,]+/g, 'N').replace(/\(.*?\)/g, '').slice(0, 70)}`);
    if (st.refused?.length) stats.refusedStocks += 1;
    if (st.scaled?.length) stats.scaledShares += 1;
    if ((st.notes ?? []).some((x) => /before its first 10-K/.test(x))) stats.listedDrop += 1;
    for (const p of [st.fq, st.fin]) for (const v of Object.values(p.series)) for (const x of v) if (x.restated) stats.restatedValues += 1;
  }
  writeFileSync(`${out}/validation-report.txt`, lines.join('\n') + '\n');
  writeFileSync(`${out}/validation-summary.json`, JSON.stringify({ at: new Date().toISOString(), stocks: stocks.length, summary: sum, tvBands, stats, capexEvidence: capex }, null, 1));
  for (const [k, c] of Object.entries(sum)) {
    console.log(`${k}: ${c.stocks} stocks (${c.stocksAllPass} all pass), ${c.facts} facts: ${c.pass} pass, ${c.fail} fail${c.notCheckable ? `, ${c.notCheckable} not checkable` : ''}${Object.keys(c.bands).length ? ` ${JSON.stringify(c.bands)}` : ''}`);
    for (const x of c.causes.slice(0, 6)) console.log(`   ${x.n} (${x.stocks} stocks) ${x.cause}\n      e.g. ${x.examples[0]}`);
  }
  console.log('capex evidence (TradingView FCF within 1%):', JSON.stringify(capex));
  console.log('TradingView bands per field:', JSON.stringify(tvBands));
  console.log('statements:', JSON.stringify(stats));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
