// Earnings watcher, part 2: the Shariah inputs of the companies scripts/watch/new-filings.js found with a new results
// filing, fetched again and merged into the existing outputs; every other company is left exactly as it was.
// Run book: progress/EARNINGS-WATCH.md.
//
//   node scripts/watch/refresh.js <new.json> <export dir> <work dir>
//
// - Each company once, through sec-lib's inputsFor (the weekly loaders' own path, with the foreign filers' 6-K path), at
//   2 SEC requests a second at most. SEC_ARCHIVE_CACHE as in the weekly run.
// - Dashboard stocks: their entries in data/shariah/sec-inputs.json (`built` stays the weekly build's; `refreshed` is
//   this run's time). His other US stocks: the export's secx documents (<export dir>/secx/b0 … b7.json), rebuilt with
//   sec-lib's pageInputs and secxDocs; only the documents whose rows changed are written, to <work dir>/secx/bN.json,
//   for the run book to save with each one's version. Funds' held companies: data/shariah/fund-companies.json
//   (`built` stays the weekly fetch's), then the run book runs fund-load.js --reuse-week when `fundsAffected`.
// - A company that had numbers (or an industry code, or a 6-K quarter) and now has none (a refused or failed fetch,
//   sec-lib's newErrors) keeps its old entry everywhere and its filings are retried next run.
// - A filing settles when its company's numbers were read again; a 10-Q or 10-K only when the quarter in use was filed
//   on or after its date (SEC's company facts can lag a filing): otherwise it is retried (new-filings.js settle counts
//   the tries). An 8-K item 2.02 settles at once: its numbers come with the 10-Q.
// Writes <work dir>/refresh.json: changed, kept, settled, retry, fundsAffected, secxDocs, newQuarter.
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inputsFor, yieldAverager, foreignContext, newErrors, pageInputs, secxDocs, secxQp, SECX_DOCS } from '../shariah/sec-lib.js';
import { pacedGetter } from './new-filings.js';

/** JSON with every object's keys sorted (the database export sorts them), to tell a real change */
export const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));

/** The export's secx documents: [{at, rows}] by number, and ticker -> row */
export function readSecx(dir) {
  const docs = Array.from({ length: SECX_DOCS }, (_, i) => {
    const f = `${dir}/secx/b${i}.json`;
    if (!existsSync(f)) return { at: null, rows: {} };
    const d = JSON.parse(readFileSync(f, 'utf8'));
    return d.data ?? d;
  });
  const rows = new Map();
  for (const d of docs) for (const r of Object.values(d.rows ?? {})) rows.set(r.t, r);
  return { docs, rows };
}

/** pageIn for mergeCompany: a stock's inputs and quarter average as sec-extra.js keeps them, the private averages of
 *  <dir>/secx/qp.json included (POST-HOC 2026-12-07: without them a refreshed private stock lost its saved average) */
export function pageInFor(dir) {
  const qp = secxQp(dir);
  return (t, fresh) => { const p = pageInputs({ [t]: fresh }, qp); return { in: p.stocks[t], avg: p.avg[t] ?? null }; };
}

/** One company's fresh inputs merged into the three stores (mutated); pageIn(t, fresh) -> {in, avg} as the page keeps it */
export function mergeCompany(c, fresh, { stocks, fundCos, secxRows }, pageIn) {
  const olds = [...c.dash.map((t) => stocks[t]), ...c.own.map((t) => secxRows.get(t)?.in), ...(c.fund ? [fundCos[c.cik]] : [])].filter(Boolean);
  const lost = olds.flatMap((o) => newErrors({ [c.ticker ?? c.cik]: o }, { [c.ticker ?? c.cik]: fresh }));
  if (lost.length) return { kept: lost[0], changed: { dash: [], own: [], fund: false } };
  const changed = { dash: [], own: [], fund: false };
  for (const t of c.dash) if (canon(stocks[t]) !== canon(fresh)) { stocks[t] = fresh; changed.dash.push(t); }
  for (const t of c.own) {
    const p = pageIn(t, fresh), row = { t, in: p.in, ...(p.avg ? { avg: p.avg } : {}) }, o = secxRows.get(t);
    if (!o || canon({ in: o.in, avg: o.avg }) !== canon({ in: row.in, avg: row.avg })) { secxRows.set(t, row); changed.own.push(t); }
  }
  if (c.fund && canon(fundCos[c.cik]) !== canon(fresh)) { fundCos[c.cik] = fresh; changed.fund = true; }
  return { kept: null, changed };
}

/** Which of a company's filings settle now and which are retried */
export function settleFilings(c, fresh, kept) {
  const out = { settled: [], retry: [] };
  for (const f of c.filings) {
    const waiting = kept || (/^10-[QK]T?$/.test(f.form) && !(fresh?.period?.filed >= f.date));
    out[waiting ? 'retry' : 'settled'].push(f.acc);
  }
  return out;
}

/** The secx documents rebuilt from the rows; the numbers of those whose rows changed */
export function secxChanges(oldDocs, secxRows, at) {
  const stocks = {}, avg = {};
  for (const [t, r] of secxRows) { stocks[t] = r.in; if (r.avg) avg[t] = r.avg; }
  const docs = secxDocs(stocks, avg, at);
  return { docs, changed: docs.map((d, i) => (canon(d.rows) !== canon(oldDocs[i]?.rows ?? {}) ? i : -1)).filter((i) => i >= 0) };
}

function main([newFile, dir, work]) {
  if (!newFile || !dir || !work) throw new Error('usage: refresh.js <new.json> <export dir> <work dir>');
  const found = JSON.parse(readFileSync(newFile, 'utf8')).companies ?? [];
  const sec = JSON.parse(readFileSync('data/shariah/sec-inputs.json', 'utf8'));
  const fc = JSON.parse(readFileSync('data/shariah/fund-companies.json', 'utf8'));
  if (found.some((c) => c.own.length) && !existsSync(`${dir}/secx`)) throw new Error(`${dir}/secx is missing: list the collection secx first (his stocks' inputs would be lost)`);
  const { docs: oldDocs, rows: secxRows } = existsSync(`${dir}/secx`) ? readSecx(dir) : { docs: [], rows: new Map() };
  const stores = { stocks: sec.stocks, fundCos: fc.companies, secxRows };
  const pageIn = pageInFor(dir);

  const get = found.length ? pacedGetter() : null;
  const ay = found.length ? yieldAverager(get) : null, fctx = found.length ? foreignContext(get, ay) : null;
  const out = { at: new Date().toISOString(), companies: found.length, changed: { dash: [], own: [], fund: [] }, kept: [], settled: [], retry: [], newQuarter: [] };
  for (const c of found) {
    const before = c.dash.map((t) => stores.stocks[t]).concat(c.own.map((t) => secxRows.get(t)?.in), c.fund ? [stores.fundCos[c.cik]] : []).find(Boolean);
    const fresh = inputsFor(c.cik, get, ay, fctx);
    const m = mergeCompany(c, fresh, stores, pageIn);
    if (m.kept) out.kept.push(`${c.ticker ?? c.cik} (${m.kept})`);
    out.changed.dash.push(...m.changed.dash); out.changed.own.push(...m.changed.own); if (m.changed.fund) out.changed.fund.push(c.cik);
    if (!m.kept && fresh.period && before?.period?.end !== fresh.period.end) out.newQuarter.push({ ticker: c.ticker, cik: c.cik, from: before?.period?.end ?? null, to: fresh.period.end, form: fresh.period.form, filed: fresh.period.filed });
    const s = settleFilings(c, fresh, !!m.kept);
    out.settled.push(...s.settled); out.retry.push(...s.retry);
    process.stderr.write('.');
  }
  const now = new Date().toISOString();
  if (out.changed.dash.length) writeFileSync('data/shariah/sec-inputs.json', JSON.stringify({ ...sec, refreshed: now }));
  if (out.changed.fund.length) writeFileSync('data/shariah/fund-companies.json', JSON.stringify({ ...fc, refreshed: now }));
  out.secxDocs = [];
  rmSync(`${work}/secx`, { recursive: true, force: true });   // (a document of an earlier run is never saved again)
  if (out.changed.own.length) {
    const { docs, changed } = secxChanges(oldDocs, secxRows, Date.now());
    mkdirSync(`${work}/secx`, { recursive: true });
    for (const i of changed) writeFileSync(`${work}/secx/b${i}.json`, JSON.stringify(docs[i]));
    out.secxDocs = changed;
  }
  // fund-load reads the dashboard's entries too: any changed company a fund holds
  const held = new Set(JSON.parse(readFileSync('data/shariah/funds.json', 'utf8')).funds.flatMap((f) => (f.rows ?? []).map((x) => x.t)).filter(Boolean));
  out.fundsAffected = out.changed.fund.length > 0 || out.changed.dash.some((t) => held.has(t));
  writeFileSync(`${work}/refresh.json`, JSON.stringify(out, null, 1));
  console.log(`\nrefreshed ${found.length} companies: changed dashboard ${out.changed.dash.length}, his list ${out.changed.own.length} (secx documents ${out.secxDocs.join(',') || 'none'}), funds' companies ${out.changed.fund.length}; new quarters ${out.newQuarter.length}; kept ${out.kept.length}; retry ${out.retry.length}; fundsAffected ${out.fundsAffected}`);
  for (const k of out.kept) console.log(`KEPT (newly without SEC numbers, old entry kept): ${k}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
