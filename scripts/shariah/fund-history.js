// Plan N4 (owner, 2026-12-06): each fund's verdict over its last reports, quarter by quarter, with the purification.
//   NPORT_LAST=8 python3 -I scripts/shariah/nport.py <mf.json> <FUND ...> > <scratchpad>/nport-history.jsonl
//   SEC_USER_AGENT=... node scripts/shariah/fund-history.js <scratchpad>/nport-history.jsonl
// Writes data/shariah/fund-history.json. A past report is screened as it could have been then: each company on the facts
// SEC had from filings made by the report's own filing date (sec-lib inputsAt), at the report's prices (the price band of
// fund-load, without quarter averages), with the same engine and the owner's fund rule. The latest report of each fund is
// taken from data/shariah/funds.json as published, so the history ends on the card's own verdict. A Saudi share is judged
// by Al Rajhi Capital's list only for the quarter of that list; earlier, it cannot be judged (their older lists are not
// published). Companies are fetched once each and not kept on disk.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { getter, companies, yieldAverager, inputsAt } from './sec-lib.js';
import { buildMaps, mapHolding, holdingKind, screenHolding, fundSummary, holdingWeight, onShares, splitBasis, billQuarter, saudiHolding, pastQuarter, pastOnShares } from '../../engine/funds.js';

const file = process.argv[2], needFile = process.argv[3];
if (!file) throw new Error('usage: fund-history.js <nport-history.jsonl> [<need.json>]');
const reports = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.holdings && r.as_of);
const list = JSON.parse(readFileSync('data/shariah/funds-list.json', 'utf8')).funds.filter((f) => f.kind !== 'none').map((f) => f.sym);
const live = Object.fromEntries(JSON.parse(readFileSync('data/shariah/funds.json', 'utf8')).funds.filter((f) => f.rows).map((f) => [f.sym, f]));
// review 2026-12-07 (POST-HOC): a fund with rows in the saved history and no report line now (nport.py prints one error
// line for the whole fund) stops the run, nothing written, as fund-load's lostFunds does: the file was rewritten without it
const lost = existsSync('data/shariah/fund-history.json') ? Object.entries(JSON.parse(readFileSync('data/shariah/fund-history.json', 'utf8')).funds)
  .filter(([s, rows]) => rows.length && list.includes(s) && !reports.some((r) => r.fund === s)).map(([s]) => s) : [];
if (lost.length) { console.error(`stopped, nothing written: no report lines for ${lost.join(', ')}, which the saved history holds`); process.exit(1); }
const sic = JSON.parse(readFileSync('data/shariah/sic-activity.json', 'utf8'));
const SAUDI = JSON.parse(readFileSync('data/shariah/alrajhi-saudi.json', 'utf8'));
// review 2026-12-07 (POST-HOC): the quarter's first day, not its last: a report dated inside the list's quarter is judged
// by the list, as the plan says and the live card does (KSA's report of 2026-08-31 would have turned unjudged in the history)
const qStart = (p) => { const m = /^Q([1-4]) (\d{4})$/.exec(p); return m ? `${m[2]}-${['01-01', '04-01', '07-01', '10-01'][m[1] - 1]}` : null; };
const saudiFrom = qStart(SAUDI.period); // the list applies to reports dated in its own quarter or later

const get = getter();
const cos = companies(get);
const seed = reports.flatMap((r) => r.holdings).filter((h) => h.ticker && h.isin).map((h) => ({ isin: h.isin, ticker: h.ticker, name: h.name, country: h.country }));
const maps = buildMaps(cos, seed);
const tickerOf = new Map();
for (const c of cos) if (!tickerOf.has(c.cik)) tickerOf.set(c.cik, c.ticker);
const avgYield = yieldAverager(get), bill = yieldAverager(get, 'DTB3');
const ownInterest = (asOf) => billQuarter(bill(new Date(Date.parse(asOf) - 91 * 864e5).toISOString().slice(0, 10), asOf));
// POST-HOC 2026-12-07: quarter averages from saved daily bars (data/us/bars, and PAST_BARS: a folder of the same files
// fetched for the past reports), by ticker as SEC writes it (BRK.B -> BRK-B); the quarters they cannot give are listed in
// <need.json> for fetching
const BARS = new Map();
for (const dir of ['data/us/bars', process.env.PAST_BARS].filter((d) => d && existsSync(d)))
  for (const f of readdirSync(dir)) BARS.set(f.replace(/\.json\.gz$/, '').replace(/^[A-Z]+_/, '').replace(/\./g, '-'), `${dir}/${f}`);
const barData = new Map();
const barsOf = (t) => { if (!t || !BARS.has(t)) return null; if (!barData.has(t)) barData.set(t, JSON.parse(gunzipSync(readFileSync(BARS.get(t))))); return barData.get(t); };
const needQ = new Map();
const nsPrice = (h) => (h.units === 'NS' && h.balance > 0 && h.usd > 0 ? h.usd / h.balance : null);

// the past reports (the latest of each fund comes from funds.json): which companies, at which filing dates
const latest = new Map();
for (const r of reports) if (!latest.has(r.fund) || r.as_of > latest.get(r.fund).as_of) latest.set(r.fund, r);
const past = reports.filter((r) => latest.get(r.fund) !== r && list.includes(r.fund));
const need = new Map(); // cik -> Set of dates
for (const r of past) for (const h of r.holdings) {
  if (holdingKind(h) !== 'equity' || (r.as_of >= saudiFrom && saudiHolding(h, SAUDI))) continue;
  const { cik } = mapHolding(h, maps);
  if (cik) { if (!need.has(cik)) need.set(cik, new Set()); need.get(cik).add(r.filed); }
}
const at = new Map(); // `${cik}@${date}` -> inputs
let n = 0;
for (const [cik, dates] of need) {
  const cf = get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`), sub = get(`https://data.sec.gov/submissions/CIK${cik}.json`);
  for (const d of dates) at.set(`${cik}@${d}`, inputsAt(cik, cf, sub, d, avgYield));
  if (++n % 50 === 0) process.stderr.write(`${n}/${need.size}\n`);
}

// review 2026-12-07 (POST-HOC): which side of a split the report price is on, by the dates, as fund-load settles it for
// the latest reports. Every price of a company that had ever split was left open both ways here, and the lower one
// taken: Amazon's 2024 prices were divided by 20 for its split of 2022, so a past report's purification came out many
// times too high (SPUS: 0.09% to 0.17% a quarter in its past rows against 0.047% on its card) and its price band too wide
const basisOf = (c, price, asOf) => splitBasis({ price, asOf, splitRatio: c?.splitRatio, splitWindow: c?.splitWindow });
// one price band per company and report date across all funds, as fund-load does for the latest reports
const prices = new Map();
for (const r of past) for (const h of r.holdings) {
  const p = holdingKind(h) === 'equity' ? nsPrice(h) : null, cik = p && mapHolding(h, maps).cik;
  const c = cik && at.get(`${cik}@${r.filed}`);
  if (!c?.period) continue;
  const k = `${cik}@${c.period.end}`;
  for (const x of onShares(p, basisOf(c, p, r.as_of), c.splitRatio)) prices.set(k, [...(prices.get(k) ?? []), { p: x, date: r.as_of }]);
}
const rangeOf = (cik, c) => {
  const all = prices.get(`${cik}@${c.period.end}`) ?? [], inq = all.filter((x) => x.date >= c.period.start && x.date <= c.period.end);
  const use = (inq.length ? inq : all).map((x) => x.p);
  return use.length ? [Math.min(...use), Math.max(...use)] : null;
};

function screen(r) {
  const rows = r.holdings.map((h) => {
    const kind = holdingKind(h), row = { n: h.name.slice(0, 48), w: holdingWeight(h, r.net_assets), k: kind };
    if (kind === 'debt' || kind === 'cash-fund' || kind === 'collateral') return { ...row, pur: ownInterest(r.as_of) };
    if (kind !== 'equity') return row;
    const sa = r.as_of >= saudiFrom ? saudiHolding(h, SAUDI) : null;
    if (sa) return { ...row, ...sa };
    const { cik } = mapHolding(h, maps), c = cik ? at.get(`${cik}@${r.filed}`) : null, raw = nsPrice(h);
    const price = raw ? onShares(raw, basisOf(c, raw, r.as_of), c?.splitRatio)[0] : raw; // the lower one when the side is unknown: more purification
    const t = cik ? tickerOf.get(cik) ?? null : null, q0 = c?.period && raw ? pastQuarter(barsOf(t), c.period.start, c.period.end, r.as_of, raw) : null;
    const q = pastOnShares(q0, c?.splitRatio);
    const s = screenHolding(c, price, sic, q, c?.period ? rangeOf(cik, c) : null);
    if (!q && t && s.missing?.includes('priceBand')) needQ.set(`${t}@${c.period.end}`, { t, start: c.period.start, end: c.period.end, asOf: r.as_of });
    const is = s.numbers?.illicitShare ?? null;
    return { ...row, t, s: s.state, why: [...(s.failed ?? []), ...(s.state === 'غير جائز' ? [] : s.missing ?? [])],
      pur: s.purification ?? null, is: is === Infinity ? 1 : is };
  });
  const sum = fundSummary(rows.map((x) => ({ w: x.w, kind: x.k, state: x.s, purification: x.pur, illicitShare: x.is == null ? null : Math.min(1, x.is) })));
  const bad = rows.filter((x) => x.k !== 'collateral' && (x.s === 'غير جائز' || x.k === 'debt' || x.k === 'cash-fund')).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 5)
    .map((x) => ({ t: x.t ?? null, n: x.n, w: x.w, why: x.k === 'equity' ? x.why : [x.k] }));
  return { state: sum.state, badWeight: sum.badWeight, unknownWeight: sum.unknownWeight, purificationPct: sum.purificationPct, purificationCoveredWeight: sum.purificationCoveredWeight, bad };
}

const out = { built: new Date().toISOString(), source: 'SEC N-PORT (each report), SEC EDGAR companyfacts as filed by each report\'s filing date', funds: {} };
for (const sym of list) {
  const rs = reports.filter((r) => r.fund === sym).sort((a, b) => (a.as_of < b.as_of ? 1 : -1));
  if (!rs.length) continue;
  out.funds[sym] = rs.map((r) => {
    const head = { as_of: r.as_of, filed: r.filed, accession: r.accession };
    const f = live[sym];
    if (r === latest.get(sym) && f?.accession === r.accession) return { ...head, live: true, state: f.state, badWeight: f.badWeight, unknownWeight: f.unknownWeight, purificationPct: f.purificationPct, purificationCoveredWeight: f.purificationCoveredWeight }; // the card's own verdict
    if (r === latest.get(sym)) return { ...head, state: null, why: 'not yet in funds.json' };
    return { ...head, ...screen(r) };
  });
}
writeFileSync('data/shariah/fund-history.json', JSON.stringify(out));
if (needFile) writeFileSync(needFile, JSON.stringify([...needQ.values()]));
console.log(`funds ${Object.keys(out.funds).length}, companies ${need.size}`);
for (const [s, h] of Object.entries(out.funds)) console.log(s.padEnd(5), h.map((x) => `${x.as_of} ${x.state ?? '-'} ${x.badWeight != null ? (100 * x.badWeight).toFixed(1) : '-'}%`).join(' | '));
