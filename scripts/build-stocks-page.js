// Builds pages/stocks.html from pages/stocks.template.html by inlining engine/fairvalue.js,
// engine/score.js and the page logic pages/stocks.app.js, so the page computes the score with exactly the tested code. Each
// module runs in its own scope and hands its exports to the page, like an ES module would.
//   node scripts/build-stocks-page.js
import fs from 'node:fs'
import { pageInputs } from './shariah/sec-lib.js'

function inline(file) {
  const src = fs.readFileSync(file, 'utf8')
  const names = [...src.matchAll(/^export (?:const|function|async function) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])
  const body = src
    .split('\n')
    .filter((l) => !/^import .* from /.test(l))
    .map((l) => l.replace(/^export (const|function|async function)/, '$1'))
    .join('\n')
  return `// ---- ${file}\nconst { ${names.join(', ')} } = (() => {\n${body}\nreturn { ${names.join(', ')} }\n})();\n`
}

const engine = ['engine/fairvalue.js', 'engine/score.js', 'engine/expectations.js', 'engine/projection.js', 'engine/svr.js', 'engine/ranks.js', 'engine/rdcf.js', 'engine/snowflake.js', 'engine/ehs.js', 'engine/shariah.js'].map(inline).join('\n')
// Only the fields the page reads, so the page stays small, and the quarter averages from the saved daily bars (sec-lib).
function shariah() {
  const d = JSON.parse(fs.readFileSync('data/shariah/sec-inputs.json', 'utf8'))
  const { stocks, avg } = pageInputs(d.stocks)
  // Saudi stocks (plan N2, 2026-12-07): Al Rajhi Capital's own published list, code -> 1 compliant / 0 not
  const sa = JSON.parse(fs.readFileSync('data/shariah/alrajhi-saudi.json', 'utf8'))
  // a list more than two quarters past its own quarter is not used silently: the build stops until it is re-read
  const [, q, y] = /^Q([1-4]) (\d{4})$/.exec(sa.period), end = Date.UTC(+y, 3 * q, 0)
  if (Date.now() - end > 274 * 864e5) throw new Error(`data/shariah/alrajhi-saudi.json is for ${sa.period}, more than two quarters old: re-read Al Rajhi Capital's list (progress/SHARIAH-PLAN.md N2)`)
  return JSON.stringify({ built: d.built, stocks, avg, sic: JSON.parse(fs.readFileSync('data/shariah/sic-activity.json', 'utf8')), saudi: { period: sa.period, read: sa.read, source: sa.source, ok: Object.fromEntries(sa.rows.map((r) => [r.code, r.ok ? 1 : 0])) } })
}
const page = fs.readFileSync('pages/stocks.template.html', 'utf8').replace('/*ENGINE*/', () => engine).replace('/*APP*/', () => fs.readFileSync('pages/stocks.app.js', 'utf8').replace('/*SECTORS*/null', () => fs.readFileSync('pages/sector-pe.json', 'utf8')).replace('/*PEERS*/null', () => fs.readFileSync('pages/peer-margins.json', 'utf8')).replace('/*BENCH*/null', () => fs.readFileSync('pages/bench.json', 'utf8')).replace('/*SHARIAH*/null', () => shariah()).replace('/*FUNDS*/null', () => (fs.existsSync('data/shariah/funds.json') ? fs.readFileSync('data/shariah/funds.json', 'utf8') : 'null')))
fs.writeFileSync('pages/stocks.html', page)
console.log(`pages/stocks.html: ${page.length} bytes`)
