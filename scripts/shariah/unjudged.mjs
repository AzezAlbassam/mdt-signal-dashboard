// Which stocks the screen leaves unjudged, and what each is missing, read offline as the stocks page reads them without a
// live price (the saved quarter averages of sec-lib.js pageInputs): the list the quarter-average step works from
// (progress/REMAINING-PLAN.md, step B2).
//   node scripts/shariah/unjudged.mjs [--need] [<export>/secx]
// Without a folder: the public stocks (data/shariah/sec-inputs.json; averages from the saved bars, else quarter-prices.json).
// With <export>/secx (b0..b7.json and rules.json of the stocks page's database): the owner's other stocks instead.
// That output names his stocks: write it to the scratchpad only, never into this public repository.
// --need prints only a JSON array [{t, start, end}]: the stocks that have a share count and no saved average, with the
// period whose average daily close is needed (the input shape of progress/SHARIAH-TV-BRIEF.md, before the TradingView symbol is added).
import { readFileSync } from 'node:fs';
import { screenStock, screenStockRange } from '../../engine/shariah.js';
import { pageInputs } from './sec-lib.js';

const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const args = process.argv.slice(2), need = args.includes('--need'), dir = args.find((a) => !a.startsWith('--'));
const table = J('data/shariah/sic-activity.json');
const rows = []; // [ticker, inputs, saved average or null]
if (dir) {
  const D = (f) => { const d = J(`${dir}/${f}.json`); return d.data ?? d; }; // an export may wrap the document in {data}
  Object.assign(table.companies, D('rules').companies);
  for (let i = 0; i < 8; i++) for (const x of Object.values(D(`b${i}`).rows)) rows.push([x.t, x.in, x.avg?.a ?? null]);
} else {
  const { stocks, avg } = pageInputs(J('data/shariah/sec-inputs.json').stocks);
  for (const [t, r] of Object.entries(stocks)) rows.push([t, r, avg[t]?.a ?? null]);
}
const count = {}, why = {}, wanted = [];
for (const [t, r, avg] of rows) {
  const shares = r?.sharesMV ?? r?.shares, v = !r ? null : avg && shares ? screenStock(r, avg * shares, table) : screenStockRange(r, 0, null, table);
  const state = v?.state ?? 'no verdict';
  count[state] = (count[state] ?? 0) + 1;
  if (state !== 'ما ينحكم') continue;
  const mv = v.missing.includes('marketValue');
  (why[v.missing.join(',') + (mv && !shares ? ' (no share count)' : '')] ??= []).push(t);
  if (mv && shares && avg == null && r.period) wanted.push({ t, start: r.period.start, end: r.period.end }); // an average is all it lacks for a market value
}
if (need) console.log(JSON.stringify(wanted, null, 1));
else { console.log(count); for (const [k, ts] of Object.entries(why)) console.log(`${k.padEnd(44)} ${ts.length} ${ts.join(' ')}`); }
