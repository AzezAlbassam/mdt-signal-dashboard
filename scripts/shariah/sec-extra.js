// SEC inputs for the US stocks of the owner's list that data/fq does not hold (sec-load.js reads only data/fq; 184 of his
// 703 US stocks had no Shariah verdict on 2026-11-30). His list is private and this repository public, so these inputs
// never go into data/shariah or pages/stocks.html: they are written to <out dir>/secx/b0.json … b7.json and saved as the
// documents secx/b0 … b7 of the stocks page's database, which the page reads at load and uses exactly as the inputs
// built into it (a built-in entry wins). The tickers are read from his lists each run, so a stock he adds is covered
// at the next run, and one he removes drops out (every document is rewritten).
//   SEC_USER_AGENT=… node scripts/shariah/sec-extra.js <export dir> <out dir>
// <export dir>: an export of the stocks page's database holding `lists` (and `secx`, last week's, when there is one).
// Stops like sec-load.js, writing nothing, with exit 1: SEC refusing for about 15 minutes, or more than 5 stocks that had
// SEC numbers last week having none now.
import { mkdirSync, writeFileSync } from 'node:fs';
import { getter, loadTickers, extraTickers, pageInputs, secxDocs, prevSecx, newErrors, MAX_NEW_ERRORS, secxReads, secxQp } from './sec-lib.js';

const [dir, outDir] = process.argv.slice(2);
if (!dir || !outDir) { console.error('usage: node scripts/shariah/sec-extra.js <export dir> <out dir>'); process.exit(1); }
const get = getter();
const tickers = extraTickers(dir);
const all = loadTickers(tickers, get, secxReads(dir)); // plan N3: the private hand reads too (secx/rules)
const lost = newErrors(prevSecx(dir), all);
if (lost.length > MAX_NEW_ERRORS) { console.error(`\nSTOPPED: ${lost.length} stocks newly without SEC numbers (more than ${MAX_NEW_ERRORS}): ${lost.join(', ')}`); process.exit(1); }
const { stocks, avg } = pageInputs(all, secxQp(dir)); // and the private quarter averages (secx/qp)
const docs = secxDocs(stocks, avg, Date.now());
mkdirSync(`${outDir}/secx`, { recursive: true });
let bytes = 0;
docs.forEach((d, i) => { const s = JSON.stringify(d); bytes += s.length; writeFileSync(`${outDir}/secx/b${i}.json`, s); });
console.log(`\nwrote ${tickers.length} stocks (${Object.values(all).filter((r) => r.period).length} with a quarter, ${Object.keys(avg).length} with a saved-bar average) in ${docs.length} documents, ${bytes} bytes`, lost.length ? `(newly without SEC numbers: ${lost.join(', ')})` : '');
