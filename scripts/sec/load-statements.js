// Load the SEC statements (scripts/sec/statements.js) of every US stock of the owner's lists.
//   node scripts/sec/load-statements.js <export dir> <out dir> [cache dir]
// <export dir>: an export of the stocks page's database (lists/<id>.json hold the symbols). Writes, in <out dir>:
//   stocks/<EXCHANGE>_<TICKER>.json  one company's { fq, fin, meta, splits, ... } (buildStatements)
//   golden/<TICKER>.json             the same for the companies of test/fixtures/sec-golden.json
//   index.json                       per symbol: domestic | foreign | none | no CIK | no XBRL facts, with its CIK
//   foreign.txt                      the 20-F / 40-F / 6-K filers (another loader's job)
// The output names the owner's stocks: it goes to the scratchpad only, never into the repository.
// SEC is read through scripts/sec/fetch.js (cache, 4 requests a second at most, the contact header from the environment).
// For the Q4 EPS (statements.js POST-HOC), the earnings releases of the last RELEASE_YEARS (default 4) fiscal years are read
// too: the 8-K item 2.02 filing index and its exhibit 99.1.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { secGet } from './fetch.js';
import { buildStatements, filerType, mergePredecessor, rowsOf, firstReport, releaseEps, applyReleases } from './statements.js';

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
 *  ends whose Q4 EPS is derived: [{ end, accn, filed, eps: [diluted EPS figures it prints] }] */
export function releasesFor(s, sub, get, years = 4) {
  const r = sub?.filings?.recent, cik = +s.cik, out = [];
  if (!r) return out;
  for (const end of s.fin.ends.slice(-years)) {
    const i = s.fq.ends.indexOf(end);
    if (i < 0 || !s.fq.series.eps[i].derived) continue;
    const j = r.form.findIndex((f, k) => f === '8-K' && /(^|,)\s*2\.02/.test(r.items?.[k] ?? '') && r.filingDate[k] > end && (Date.parse(r.filingDate[k]) - Date.parse(end)) / 864e5 <= 75);
    if (j < 0) continue;
    const acc = r.accessionNumber[j].replace(/-/g, ''), idx = get(`https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/index.json`);
    // the exhibits, ex-99-named first (NVDA names its release q4fy26pr.htm, KO ...ex-9.htm): the first, of at most 3,
    // that prints a diluted EPS
    const names = (idx?.directory?.item ?? []).map((x) => x.name).filter((n) => /\.html?$/i.test(n) && !/index/i.test(n) && n !== r.primaryDocument[j] && !/^R\d+\.htm/i.test(n));
    for (const ex of [...names.filter((n) => /ex.?99|ex-?9\b|exhibit99/i.test(n)), ...names.filter((n) => !/ex.?99|ex-?9\b|exhibit99/i.test(n))].slice(0, 3)) {
      const html = get(`https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/${ex}`, false), eps = html ? releaseEps(htmlToRows(html)) : [];
      if (eps.length) { out.push({ end, accn: r.accessionNumber[j], filed: r.filingDate[j], doc: ex, eps }); break; }
    }
  }
  return out;
}

function loadOne(t, cik, get, years = 4) {
  const sub = get(`https://data.sec.gov/submissions/CIK${cik}.json`);
  const type = filerType(sub);
  if (type !== 'domestic') return { row: { cik, type, name: sub?.name ?? null } };
  let cf = get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
  if (!cf?.facts) return { row: { cik, type: 'no XBRL facts', name: sub?.name ?? null } };
  const old = predecessorOf(cf, get);
  if (old) cf = mergePredecessor(cf, old);
  const s = buildStatements(cf, { sic: sub?.sic ?? null, ipo: firstReport(sub) });
  if (years) applyReleases(s, (s.releases = releasesFor(s, sub, get, years)));
  return { row: { cik, type, name: s.name, sic: s.sic, kind: s.kind, quarters: s.fq.labels.length, years: s.fin.labels.length, ...(old ? { predecessor: s.predecessor.cik } : {}) }, s };
}

function main() {
  const [dir, out, cache] = process.argv.slice(2);
  if (!dir || !out) { console.error('usage: node scripts/sec/load-statements.js <export dir> <out dir> [cache dir]'); process.exit(1); }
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
    const { row, s } = loadOne(t, cik, get, years);
    index[sym] = row;
    if (s) writeFileSync(`${out}/stocks/${sym.replace(/[^A-Za-z0-9._-]/g, '_')}.json`, JSON.stringify({ sym, at, ...s }));
    process.stderr.write(`\r${i + 1}/${symbols.length} ${sym}        `);
  }
  const golden = existsSync('test/fixtures/sec-golden.json') ? Object.keys(JSON.parse(readFileSync('test/fixtures/sec-golden.json', 'utf8')).companies ?? {}) : [];
  for (const t of golden) { const { s } = loadOne(t, cikOf[t], get, years); if (s) writeFileSync(`${out}/golden/${t}.json`, JSON.stringify({ sym: t, at, ...s })); }
  writeFileSync(`${out}/index.json`, JSON.stringify(index, null, 1));
  const by = (k) => Object.entries(index).filter(([, r]) => r.type === k).map(([s]) => s);
  writeFileSync(`${out}/foreign.txt`, by('foreign').join('\n') + '\n');
  const counts = Object.values(index).reduce((c, r) => ({ ...c, [r.type]: (c[r.type] ?? 0) + 1 }), {});
  console.error(`\n${symbols.length} US symbols:`, counts, `golden: ${golden.length}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
