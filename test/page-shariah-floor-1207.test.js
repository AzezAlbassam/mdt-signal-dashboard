// review 2026-12-07 (POST-HOC): the stocks page's Shariah block, RENDERED (not matched in the source), for three real
// entries saved as they stood that day (test/fixtures/shariah-floor-1207.json):
//   IONQ  fails on a confirmed MINIMUM of its interest income (19.8M of 173.8M; the cautious estimate is 40.8M)
//   VZLA  fails on interest income whose amount is not published (a `positive` read; the floor is a 1-dollar placeholder)
//   SHMD  a half-year filer that passes
// The review found the purification of the first two printed as an exact amount ($0.0459; $0.0000), their interest row
// marked «؟» beside the verdict «غير جائز», and SHMD's six months of interest labelled "for the quarter".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageFns } from './lib/page-fns.js';
import * as E from '../engine/shariah.js';

const stocks = JSON.parse(readFileSync('test/fixtures/shariah-floor-1207.json', 'utf8'));
const sic = JSON.parse(readFileSync('data/shariah/sic-activity.json', 'utf8'));
// SHMD passes on its quarter average, as the page had it that day
const avg = { SHMD: { s: stocks.SHMD.period.start, e: stocks.SHMD.period.end, a: 6.894065040650407, n: 123 } };
const P = pageFns(['fmt', 'pct', 'esc', 'SH_CLS', 'saQuarter', 'saOf', 'shIn', 'tvCap', 'shareMismatch', 'fewShares', 'shCompute', 'savedAvg', 'mvBounds', 'shJudge', 'shChip', 'illNote', 'loanWords', 'mvMissing', 'illRange', 'purOn', 'leaseWords', 'debtWords', 'purFloor', 'purMissing', 'fxNote', 'shNoPeriod', 'shBlock'],
  { ...E, SHARIAH: { stocks, avg, sic, saudi: null }, state: { quotes: {}, sh: {} }, shTry: {}, quotedAt: {} });
const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function block(t) {
  const html = P.shBlock('NASDAQ:' + t).replace(/<details[\s\S]*<\/details>/, '');
  const rows = [...html.matchAll(/<div class="shi"><div class="shk">([\s\S]*?)<\/div><div class="shx">([\s\S]*?)<\/div>(?:<div class="shd">([\s\S]*?)<\/div>)?<\/div>/g)].map((m) => m.slice(1).map((x) => strip(x ?? '')));
  return { html, rows, int: rows[2], pur: rows[3], inp: html.match(/data-pps="([^"]*)" data-floor="([^"]*)"/), state: P.shJudge('NASDAQ:' + t).state };
}

test('a fail decided by an interest minimum: the row is marked ✕, and the purification says "at least", in the row and in the calculator', () => {
  const b = block('IONQ');
  assert.equal(b.state, 'غير جائز');
  assert.match(b.int[1], /^✕ 11\.42%/);                 // was «؟»: the minimum alone is over the limit
  assert.match(b.pur[1], /^\$0\.0459 على الأقل$/);       // was the bare amount
  assert.equal(b.inp[2], '1');                           // the calculator says "at least" too
});

test('interest income with no published amount: no purification amount is printed and no calculator offered', () => {
  const b = block('VZLA');
  assert.equal(b.state, 'غير جائز');
  assert.match(b.int[1], /^✕/);
  assert.doesNotMatch(b.pur.join(' '), /\$0\.0000|\$0\.0 مليون/);   // was "$0.0000, worked out on $0.0 million of interest"
  assert.match(b.pur.join(' '), /مبلغ إيراد الفوائد ما انشر/);
  assert.equal(b.inp, null);
});

test('a half-year filer: the purification is for the half-year, not "the quarter"', () => {
  const b = block('SHMD');
  assert.equal(b.state, 'مختلط جائز');
  assert.match(b.pur[0], /^التطهير عن النصف السنوي لكل سهم/);
  assert.equal(b.inp[2], '0');                           // an ordinary pass keeps the plain amount
  // its debt read is a maximum (two convertibles counted whole): said as one, with its source, not as "$0.0 to $48.7 million"
  assert.match(b.rows[1][1], /^✓ 11\.6%$/);
  assert.match(b.rows[1][2], /^ديون بفائدة ما تتعدى \$48\.7 مليون \(أعلى حد، قرأناه من تقرير الشركة نفسه: Review 2026-12-07/);
  assert.match(b.html, /data-per="هالنصف"/);                // the calculator answers "for this half-year"
});
