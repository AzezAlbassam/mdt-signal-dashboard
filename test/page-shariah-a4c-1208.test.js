// A4c (POST-HOC 2026-12-08): the Shariah split guard against a stale market value. A saved quote keeps TradingView's
// market value at the price of the day it was saved (`tv.px`, engine freshQuote); the daily quotes (quotes.js layQuotes)
// then move `close` alone. Close x the filing's count against that old value crossed 1/1.5 after an 8% day for two
// stocks with no split, and their «غير جائز» became «ما ينحكم». The guard now reads the market value at the close
// (tvCap). The stocks here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageFns } from './lib/page-fns.js';
import { freshQuote, ratioPrice } from '../engine/fairvalue.js';
import * as E from '../engine/shariah.js';

const sic = JSON.parse(readFileSync('data/shariah/sic-activity.json', 'utf8'));
const period = { start: '2026-07-01', end: '2026-09-30', form: '10-Q', filed: '2026-11-01', months: 3 };
// debt 50% of the quarter's average market value (10 x 100M shares): a fail that needs the market value
const ZZQA = { cik: '0009999991', sic: '3590', period, revenue: 1e8, illicit: 0, debt: 5e8, bookEquity: 1e8, shares: 1e8, sharesMV: 1e8 };
const stocks = Object.fromEntries(['ZZQA', 'ZZQB', 'ZZQC', 'ZZQD', 'ZZQE', 'ZZQF'].map((t, i) => [t, { ...ZZQA, cik: '000999999' + (i + 1) }]));
const avg = Object.fromEntries(Object.keys(stocks).map((t) => [t, { s: period.start, e: period.end, a: 10, n: 64 }]));
// a quote as TradingView saved it at `px` (its market value and P/E at that price), then a daily close laid over it
const laid = (px, cap, close) => freshQuote({ currency: 'USD', description: 'Made Up Inc.', market_cap_basic: cap, price_earnings_ttm: px / 0.5, earnings_per_share_diluted_ttm: 0.5, total_shares_outstanding: cap / px, close, __at: Date.parse('2026-12-08') });
const loss = { currency: 'USD', description: 'Made Up Inc.', earnings_per_share_diluted_ttm: -0.5, price_earnings_ttm: null, total_shares_outstanding: 1.4e8, __at: Date.parse('2026-12-08') };
const quotes = {
  'NASDAQ:ZZQA': laid(10, 1.45e9, 9.2),   // TradingView counts 145M shares (another class); the close fell 8% since the save
  'NASDAQ:ZZQB': laid(10, 0.69e9, 10.8),  // TradingView counts 69M (a buyback since the filing); the close rose 8%
  'NASDAQ:ZZQC': laid(100, 1e9, 100),     // a 1:10 reverse split after the filing: 10M shares at 100, the filing says 100M
  'NASDAQ:ZZQD': laid(10, 1e9, 100),      // the same split between the save and the daily close: the close alone is on the new basis
  // a loss maker: no P/E and no forward P/E, so the price of its market value is the saved quote's own close, which the
  // daily quotes keep beside the new one (`saved_close`, quotes.js layQuotes)
  'NASDAQ:ZZQE': freshQuote({ ...loss, market_cap_basic: 1.45e9, close: 9.2, saved_close: 10 }),
  'NASDAQ:ZZQF': freshQuote({ ...loss, market_cap_basic: 1e9, close: 100, saved_close: 10 }),  // a 1:10 reverse split since the save
};
const P = pageFns(['saOf', 'shIn', 'tvCap', 'shareMismatch', 'fewShares', 'shCompute', 'savedAvg', 'mvBounds', 'shJudge'],
  { ...E, SHARIAH: { stocks, avg, sic, saudi: null }, state: { quotes, sh: {} }, shTry: {}, quotedAt: {} });

test('A4c: the saved quote keeps the price its market value was computed at, not the daily close laid over it', () => {
  const q = quotes['NASDAQ:ZZQA'];
  assert.equal(q.close, 9.2);
  assert.equal(q.tv.px, 10);
  assert.equal(q.tv.market_cap_basic, 1.45e9);
  assert.ok(Math.abs(P.tvCap(q) - 1.334e9) < 1);           // TradingView's own count at today's close
});

test('A4c: a close that moved 8% from the saved quote\'s price is not a split: the verdict stays', () => {
  for (const t of ['ZZQA', 'ZZQB', 'ZZQE']) {
    const j = P.shJudge('NASDAQ:' + t);
    assert.equal(j.state, 'غير جائز', t);                  // was «ما ينحكم»: 9.2 x 100M / 1.45B = 0.63; 10.8 x 100M / 0.69B = 1.57
    assert.ok(!j.missing.includes('split') && !j.fewShares, t);
    assert.ok(Math.abs(j.numbers.debtRatio - 0.5) < 1e-9, t);
  }
});

test('A4c: a real 1:10 reverse split after the filing is still flagged, also when it came between the save and the daily close', () => {
  for (const t of ['ZZQC', 'ZZQD', 'ZZQF']) {
    const q = quotes['NASDAQ:' + t], j = P.shJudge('NASDAQ:' + t);
    assert.equal(P.shareMismatch(q.close, 1e8, P.tvCap(q)), true, t);
    assert.equal(j.state, 'ما ينحكم', t);
    assert.ok(j.missing.includes('split'), t);
  }
});

test('A4c: without the price the market value was computed at, or without a saved copy, the market value is read as before', () => {
  assert.equal(P.tvCap({ close: 9.2, market_cap_basic: 1e9, tv: { market_cap_basic: 1.45e9 } }), 1.45e9);
  assert.equal(P.tvCap({ close: 9.2, market_cap_basic: 1e9, tv: { market_cap_basic: 1.45e9, px: 0 } }), 1.45e9);
  assert.equal(P.tvCap({ close: 9.2, market_cap_basic: 1e9 }), 1e9);
  assert.equal(P.tvCap(undefined), undefined);
});

test('A4c: with no P/E the price a saved market value was computed at is the saved quote\'s close, not the daily close laid over it', () => {
  const raw = { ...loss, market_cap_basic: 1.45e9, close: 9.2, saved_close: 10 };
  assert.equal(freshQuote(raw).tv.px, 10);                                         // was 9.2: the fresh close
  assert.equal(freshQuote({ ...raw, saved_close: undefined }).tv.px, 9.2);         // a quote as TradingView answered it: its own close
  assert.equal(freshQuote({ ...raw, price_earnings_ttm: 22, earnings_per_share_diluted_ttm: 0.5 }).tv.px, 11); // a P/E still wins
  assert.equal(freshQuote({ ...raw, currency: 'SAR', change: -8 }).tv.px, 9.2 / 0.92);  // Tadawul's rule is untouched
  assert.equal(freshQuote({ ...raw, currency: 'SAR', change: null }).tv.px, 9.2);
  // only the guard's price: what freshQuote shows (market value, ratios) is as before this fix
  assert.equal(ratioPrice(raw), 9.2);
  assert.deepEqual({ ...freshQuote(raw), tv: null, saved_close: null }, { ...freshQuote({ ...raw, saved_close: undefined }), tv: null, saved_close: null });
});
