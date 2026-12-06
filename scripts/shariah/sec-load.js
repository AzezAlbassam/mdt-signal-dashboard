// Build data/shariah/sec-inputs.json: SEC inputs for every US stock on the dashboard.
// Usage: SEC_USER_AGENT="Name email" node scripts/shariah/sec-load.js [TICKER ...]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getter, loadTickers, fqTickers, newErrors, MAX_NEW_ERRORS, staleReads } from './sec-lib.js';

const get = getter();
const tickers = process.argv.slice(2).length ? process.argv.slice(2) : fqTickers();
const out = { built: new Date().toISOString(), source: 'SEC EDGAR companyfacts + submissions; FRED BAMLC0A0CMEY', stocks: loadTickers(tickers, get) };
// a fetch SEC refused looks like a company without numbers: more than a few new ones stop the run, the old file stays
const prev = existsSync('data/shariah/sec-inputs.json') ? JSON.parse(readFileSync('data/shariah/sec-inputs.json', 'utf8')).stocks : {};
const lost = newErrors(prev, out.stocks);
if (lost.length > MAX_NEW_ERRORS) { console.error(`\nSTOPPED: ${lost.length} stocks newly without SEC numbers (more than ${MAX_NEW_ERRORS}): ${lost.join(', ')}`); process.exit(1); }
writeFileSync('data/shariah/sec-inputs.json', JSON.stringify(out));
const stale = staleReads(out.stocks);
if (stale.length) console.log(`\nhand reads left behind by a newer quarter (re-read them, progress/SHARIAH-PLAN.md N3): ${stale.join('; ')}`);
console.log('\nwrote', Object.keys(out.stocks).length, lost.length ? `(newly without SEC numbers: ${lost.join(', ')})` : '');
