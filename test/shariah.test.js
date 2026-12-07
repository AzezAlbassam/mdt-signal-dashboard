import test from 'node:test';
import assert from 'node:assert/strict';
import { shariahVerdict as verdict, purificationPerShare, estimateInterest, fundVerdict, debtRatio, illicitShare } from '../engine/shariah.js';

const base = { activity: 'ok', debt: 10, marketValue: 100, bookEquity: 50, illicit: 1, illicitEstimated: false, revenue: 100, shares: 10 };
const v = o => verdict({ ...base, ...o });

test('Al Rajhi example: 1,000 / 100,000 shares x 2,000 = 20', () => {
  assert.equal(purificationPerShare(1000, 100000) * 2000, 20);
});
test('purification still owed by a loss-making company; no shares -> null', () => {
  assert.equal(purificationPerShare(500, 100), 5);
  assert.equal(purificationPerShare(500, 0), null);
  assert.equal(purificationPerShare(null, 100), null);
});
test('R2 at 29.99 / 30 / 30.01 percent', () => {
  assert.equal(v({ debt: 29.99 }).state, 'مختلط جائز');
  assert.equal(v({ debt: 30 }).state, 'مختلط جائز');
  const f = v({ debt: 30.01 });
  assert.equal(f.state, 'غير جائز'); assert.deepEqual(f.failed, ['R2']);
});
test('R2 uses book equity when market value is below it', () => {
  assert.equal(debtRatio(40, 100, 50), 0.4);
  assert.equal(debtRatio(40, 100, 200), 0.2);
  assert.equal(v({ debt: 40, marketValue: 100, bookEquity: 200 }).state, 'مختلط جائز');
});
test('R3 at 4.99 / 5 / 5.01 percent', () => {
  assert.equal(v({ illicit: 4.99 }).state, 'مختلط جائز');
  assert.equal(v({ illicit: 5 }).state, 'مختلط جائز');
  assert.deepEqual(v({ illicit: 5.01 }).failed, ['R3']);
});
test('R3 with zero or negative revenue', () => {
  assert.deepEqual(v({ revenue: 0, illicit: 3 }).failed, ['R3']);
  // G6.6 (post-hoc, review finding): negative revenue is bad data, not a fail
  assert.equal(v({ revenue: -5, illicit: 3 }).state, 'ما ينحكم');
  assert.equal(illicitShare(0, 0), 0);
  assert.equal(v({ revenue: 0, illicit: 0 }).state, 'مختلط جائز');
});
test('each missing input -> ما ينحكم, never a pass; zero is not missing', () => {
  for (const k of ['activity', 'debt', 'marketValue', 'illicit', 'revenue']) {
    for (const bad of [null, undefined, NaN]) {
      const r = v({ [k]: bad });
      assert.equal(r.state, 'ما ينحكم', `${k}=${bad}`); assert.ok(r.missing.includes(k));
    }
  }
  assert.equal(v({ activity: 'review' }).state, 'ما ينحكم');
  assert.equal(v({ activity: 'OK' }).state, 'ما ينحكم');
  assert.equal(v({ debt: '10' }).state, 'ما ينحكم'); // a string is not a number
});
test('book equity missing only matters when it could change R2', () => {
  assert.equal(v({ bookEquity: null }).state, 'ما ينحكم');
});
test('a certain failure beats a missing input', () => {
  const r = v({ debt: 90, illicit: null });
  assert.equal(r.state, 'غير جائز'); assert.deepEqual(r.failed, ['R2']);
  assert.equal(v({ activity: 'fail', debt: null }).state, 'غير جائز');
  assert.deepEqual(v({ activity: 'fail' }).failed, ['R1']);
});
test('pure only with zero debt, zero illicit, nothing estimated', () => {
  assert.equal(v({ debt: 0, illicit: 0 }).state, 'حلال (نقي)');
  assert.equal(v({ debt: 0, illicit: 0, illicitEstimated: true }).state, 'مختلط جائز');
  assert.equal(v({ debt: 1, illicit: 0 }).state, 'مختلط جائز');
});
test('numbers are returned with the verdict', () => {
  const r = v({});
  assert.equal(r.numbers.debtRatio, 0.1); assert.equal(r.numbers.illicitShare, 0.01); assert.equal(r.numbers.purificationPerShare, 0.1);
});
test('A8 estimate: balance x yield x days/365 (higher balance since G1)', () => {
  assert.ok(Math.abs(estimateInterest({ cashStart: 1000, cashEnd: 1000, yieldPct: 4, days: 91 }) - 1000 * 0.04 * 91 / 365) < 1e-9);
  assert.equal(estimateInterest({ cashStart: null, cashEnd: 1, yieldPct: 4, days: 91 }), null);
});
test('fund rule (owner A5): non-compliant weight below 5% passes', () => {
  const ok = { state: 'مختلط جائز', illicit: 1, marketValue: 100 };
  const bad = { state: 'غير جائز', illicit: 50, marketValue: 100 };
  const r = fundVerdict([{ ...ok, weight: 0.97 }, { ...bad, weight: 0.03 }]);
  assert.equal(r.state, 'مختلط جائز'); assert.equal(r.badWeight, 0.03);
  assert.ok(Math.abs(r.purificationPct - (0.97 * 0.01 + 0.03 * 0.5)) < 1e-12);
  assert.equal(fundVerdict([{ ...ok, weight: 0.95 }, { ...bad, weight: 0.05 }]).state, 'غير جائز');
  const u = fundVerdict([{ ...ok, weight: 0.94 }, { state: 'ما ينحكم', illicit: null, marketValue: null, weight: 0.06 }]);
  assert.equal(u.state, 'ما ينحكم'); assert.equal(u.unknownWeight, 0.06);
  // 3% failing + 3% unknown could be 6% failing: not judged (cautious)
  assert.equal(fundVerdict([{ ...ok, weight: 0.94 }, { ...bad, weight: 0.03 }, { state: 'ما ينحكم', illicit: null, marketValue: null, weight: 0.03 }]).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...ok, weight: 0.96 }, { state: 'ما ينحكم', illicit: null, marketValue: null, weight: 0.04 }]).state, 'مختلط جائز');
});

// G1 review findings (2026-11-21): every case where the code was looser than the PDFs.
test('G1: impossible inputs never pass (market value <= 0, negative debt or illicit)', () => {
  assert.equal(v({ marketValue: 0, bookEquity: -10, debt: 50 }).state, 'ما ينحكم');
  assert.equal(v({ marketValue: 0, bookEquity: 0, debt: 0, illicit: 0 }).state, 'ما ينحكم');
  assert.equal(v({ debt: -5 }).state, 'ما ينحكم');
  assert.equal(v({ illicit: -20 }).state, 'ما ينحكم');
  assert.equal(purificationPerShare(-20, 10), null);
});
test('G1: estimate is cautious: the higher balance, not the average', () => {
  assert.equal(estimateInterest({ cashStart: 100, cashEnd: 300, yieldPct: 5, days: 365 }), 15);
  assert.equal(estimateInterest({ cashStart: -1, cashEnd: 300, yieldPct: 5, days: 365 }), null);
});
test('G1: fund rule never passes on bad data', () => {
  const ok = { state: 'مختلط جائز', illicit: 1, marketValue: 100 };
  assert.equal(fundVerdict([]).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...ok, weight: 0.97 }, { state: 'غير جائز', illicit: 1, marketValue: 1, weight: NaN }]).state, 'ما ينحكم');
  assert.equal(fundVerdict([{ ...ok, weight: 0.50 }]).state, 'ما ينحكم');           // half the fund not listed
  assert.equal(fundVerdict([{ ...ok, weight: 0.10 }, { ...ok, state: 'fail', weight: 0.90 }]).state, 'ما ينحكم'); // unknown state
  assert.equal(fundVerdict([{ ...ok, weight: 97 }, { ...ok, weight: 3 }]).state, 'ما ينحكم'); // percent, not fractions
  assert.equal(fundVerdict([{ ...ok, weight: 1.05 }, { state: 'غير جائز', illicit: 1, marketValue: 1, weight: -0.05 }]).state, 'ما ينحكم'); // short position
  const r = fundVerdict([{ ...ok, weight: 0.98 }, { state: 'مختلط جائز', illicit: null, marketValue: 100, weight: 0.02 }]);
  assert.equal(r.state, 'مختلط جائز'); assert.equal(r.purificationUnknownWeight, 0.02);
  assert.equal(fundVerdict([{ ...ok, weight: 0.996 }]).unknownWeight.toFixed(3), '0.004'); // unlisted rest counts as unknown
});

test('R1 by SIC code: fail, review, ok, unknown', async () => {
  const { activityFromSic } = await import('../engine/shariah.js');
  const table = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  assert.equal(activityFromSic('2084', table), 'fail');      // wines
  assert.equal(activityFromSic('6022', table), 'fail');      // state banks
  assert.equal(activityFromSic('5331', table), 'review');    // variety stores (Costco, Walmart)
  assert.equal(activityFromSic('7990', table), 'review');
  assert.equal(activityFromSic('3674', table), 'ok');        // semiconductors
  assert.equal(activityFromSic('', table), null);
  assert.equal(activityFromSic(null, table), null);
  assert.equal(activityFromSic('abc', table), null);
});
test('an estimate is an upper bound: it decides only when it passes', () => {
  const r = v({ illicit: 8, illicitEstimated: true });
  assert.equal(r.state, 'ما ينحكم'); assert.ok(r.missing.includes('illicit')); assert.deepEqual(r.failed, []);
  assert.equal(v({ illicit: 4, illicitEstimated: true }).state, 'مختلط جائز');
  assert.equal(v({ illicit: 8, illicitEstimated: true, debt: 90 }).state, 'غير جائز'); // R2 fails for sure
});
test('audit: the unlisted remainder of a fund has no purification figure either', () => {
  const r = fundVerdict([{ weight: 0.9, state: 'مختلط جائز', illicit: 0.01, marketValue: 1 }]);
  assert.ok(Math.abs(r.purificationUnknownWeight - 0.1) < 1e-12, String(r.purificationUnknownWeight));
});
test('audit: R1 table fixes: wine and spirits makers filed under 2080 Beverages fail, wholesale alcohol fails, restaurants under 5810 are reviewed', async () => {
  const { activityFromSic } = await import('../engine/shariah.js');
  const table = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  assert.equal(activityFromSic('2080', table, '0000014693'), 'fail');    // Brown-Forman (Jack Daniel's)
  assert.equal(activityFromSic('2080', table, '0000016918'), 'fail');    // Constellation Brands (Corona, Modelo, wine)
  assert.equal(activityFromSic('2080', table, '0000021344'), 'ok');      // Coca-Cola shares the code
  assert.equal(activityFromSic('2080', table), 'ok');
  assert.equal(activityFromSic('5180', table), 'fail');                  // wholesale beer, wine and spirits
  assert.equal(activityFromSic('5810', table), 'review');                // Starbucks, Wendy's: SEC's eating and drinking places
  assert.equal(activityFromSic('2015', table, '0000100493'), 'fail');    // Tyson: pork 8.7% of revenue (N1, POST-HOC 2026-12-07; review before)
  assert.equal(activityFromSic('5500', table, '0000726958'), 'fail');    // Casey's: beer, wine, tobacco (N1 second round, POST-HOC 2026-12-07; review before)
});
test('final check: an estimate a finance business cannot pass on is open with its own reason, and purifies nothing (Ameriprise)', async () => {
  const { screenStock, purificationIllicit } = await import('../engine/shariah.js');
  const table = { fail: [], review: [[6100, 6299, 'finance']], companies: {} };
  const r = { period: { end: '2026-09-30' }, revenue: 5191, illicit: 154, illicitEstimated: true, illicitOpen: true, estimate: { cashStart: 1, cashEnd: 1, yieldPct: 5, days: 92 },
    debt: 0, bookEquity: 1, shares: 86.8, sic: '6282' };
  const s = screenStock(r, 4e4, table);
  assert.equal(s.state, 'ما ينحكم'); assert.deepEqual(s.missing, ['illicitBook']);
  assert.equal(purificationIllicit(r), null); assert.equal(s.numbers.purificationPerShare, null);
  // an open exact figure keeps its code (and its floor)
  assert.deepEqual(screenStock({ ...r, illicitEstimated: false, estimate: null }, 4e4, table).missing, ['illicitRange']);
});
test('final check: statements the company withdrew (8-K item 4.02) prove nothing but the activity test, and purify nothing (Datavault AI)', async () => {
  const { screenStock, purificationIllicit } = await import('../engine/shariah.js');
  const table = { fail: [[6020, 6036, 'banks']], review: [], companies: {} };
  const r = { period: { end: '2026-06-30' }, revenue: 6.717, illicit: 0.277, illicitEstimated: true, estimate: {}, debt: 0, bookEquity: 245.9, shares: 727.6, sic: '7372', nonReliance: '2026-10-26' };
  const s = screenStock(r, 300, table);
  assert.equal(s.state, 'ما ينحكم'); assert.deepEqual(s.missing, ['restated']); assert.deepEqual(s.failed, []);
  assert.equal(purificationIllicit(r), null); assert.equal(s.numbers.purificationPerShare, null);
  // a prohibited activity still fails: it needs no statements
  const bank = screenStock({ ...r, sic: '6021' }, 300, table);
  assert.equal(bank.state, 'غير جائز'); assert.deepEqual(bank.failed, ['R1']);
});
test('final check: a debt test open on the liabilities bound says so, not "two readings of the debt lines" (Shoals, WhiteFiber)', async () => {
  const { screenStock } = await import('../engine/shariah.js');
  const table = { fail: [], review: [], companies: {} };
  const r = { period: { end: '2026-09-30' }, revenue: 100, illicit: 1, illicitEstimated: false, debt: 163.75, debtHigh: 304.18, debtPartial: true, bookEquity: 1, shares: 10, sic: '3674' };
  assert.deepEqual(screenStock(r, 1000, table).missing, ['debtBound']);
  assert.deepEqual(screenStock({ ...r, debtPartial: undefined }, 1000, table).missing, ['debtRange']);
});
test("owner's decisions of 2026-11-22 (post-hoc): Al Rajhi's type two fails outright by its own list; defense makers and rating agencies await Al Rajhi; derivatives exchanges fail", async () => {
  const { activityFromSic } = await import('../engine/shariah.js');
  const table = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  // type two (resolution 336): tobacco, gambling, obscenity, riba banks, companies dealing in debts
  assert.equal(activityFromSic('2111', table), 'fail');                  // cigarettes (Philip Morris, Altria)
  assert.equal(activityFromSic('6162', table), 'fail');                  // mortgage bankers (Rocket)
  assert.equal(activityFromSic('6141', table), 'fail');                  // personal credit
  assert.equal(activityFromSic('7011', table, '0001300514'), 'fail');    // Las Vegas Sands
  assert.equal(activityFromSic('7370', table, '0001635327'), 'fail');    // Flutter (FanDuel) under a software code
  assert.equal(activityFromSic('6199', table, '0001601712'), 'fail');    // Synchrony
  assert.equal(activityFromSic('6798', table, '0001043219'), 'fail');    // Annaly, a mortgage REIT
  assert.equal(activityFromSic('6153', table, '0001000045'), 'ok');      // Old Market Capital sold its loans, now broadband (N1, 2026-12-07; review before)
  assert.equal(activityFromSic('6199', table), 'review');                // finance services also hold crypto miners
  assert.equal(activityFromSic('7011', table), 'review');                // hotels
  assert.equal(activityFromSic('6411', table), 'review');                // insurance brokers: not decided
  // defense makers: under review until Al Rajhi answers (Dow Jones Islamic, FTSE and MSCI exclude them; S&P permits); by SIC
  // still, by company settled in N1 (POST-HOC 2026-12-07: no answer came, the owner asked for it settled): they fail
  assert.equal(activityFromSic('3760', table), 'review');                // Lockheed Martin
  assert.equal(activityFromSic('3724', table, '0000101829'), 'fail');    // RTX (N1)
  assert.equal(activityFromSic('7372', table, '0001321655'), 'fail');    // Palantir (N1)
  assert.equal(activityFromSic('3812', table), 'ok');                    // Garmin shares the navigation code
  // credit ratings await Al Rajhi; exchanges whose revenue is mostly derivatives fail (AAOIFI SS20)
  assert.equal(activityFromSic('7320', table, '0001059556'), 'fail');    // Moody's (N1 second round, POST-HOC 2026-12-07: no answer came; review before)
  assert.equal(activityFromSic('7320', table, '0000064040'), 'fail');    // S&P Global (same)
  assert.equal(activityFromSic('7320', table), 'ok');                    // other credit reporting
  assert.equal(activityFromSic('6200', table, '0001156375'), 'fail');    // CME
  assert.equal(activityFromSic('6200', table), 'review');
});
test('2026-11-23: without the quarter average a verdict is still proven when both ends of the price range agree (the block showed nothing while TradingView was refusing)', async () => {
  const { screenStockRange } = await import('../engine/shariah.js');
  const table = { fail: [[6020, 6036, 'banks']], review: [], companies: {} };
  const r = (o) => ({ period: { end: '2026-09-30' }, revenue: 100, illicit: 1, illicitEstimated: false, debt: 10, bookEquity: 50, shares: 10, sic: '3674', ...o });
  // the average lies between the 52-week low and high: it passes even at the low (the ratio shown is its upper bound)
  const pass = screenStockRange(r({ debt: 30, bookEquity: 10 }), 120, 300, table);
  assert.equal(pass.state, 'مختلط جائز'); assert.equal(pass.bound, 'max'); assert.ok(Math.abs(pass.numbers.debtRatio - 0.25) < 1e-12);
  // it fails even at the high: a fail for any average
  const fail = screenStockRange(r({ debt: 40, bookEquity: 10 }), 20, 100, table);
  assert.equal(fail.state, 'غير جائز'); assert.deepEqual(fail.failed, ['R2']); assert.equal(fail.bound, 'min');
  // the ends disagree: the price decides, and both ratios are shown
  const open = screenStockRange(r({ debt: 40, bookEquity: 10 }), 100, 200, table);
  assert.equal(open.state, 'ما ينحكم'); assert.deepEqual(open.missing, ['priceBand']); assert.deepEqual(open.failed, []);
  assert.deepEqual(open.debtRange.map((x) => +x.toFixed(4)), [0.2, 0.4]);
  // no price at all: debt within 30% of book equity passes at any price (the denominator is never below book equity)
  const book = screenStockRange(r({ debt: 10, bookEquity: 50 }), 0, null, table);
  assert.equal(book.state, 'مختلط جائز'); assert.equal(book.bound, 'max');
  assert.equal(screenStockRange(r({ debt: 0, illicit: 0 }), 0, null, table).state, 'حلال (نقي)');
  // debt above 30% of book equity with no price: not judged, and never a fail
  const need = screenStockRange(r({ debt: 20, bookEquity: 50 }), 0, null, table);
  assert.equal(need.state, 'ما ينحكم'); assert.ok(need.missing.includes('marketValue')); assert.deepEqual(need.failed, []);
  // the tests that need no price still fail without one
  assert.deepEqual(screenStockRange(r({ illicit: 9 }), 0, null, table).failed, ['R3']);
  assert.deepEqual(screenStockRange(r({ sic: '6021' }), 0, null, table).failed, ['R1']);
});
test('N3 (POST-HOC 2026-12-07): a confirmed interest floor above 5% fails R3 even beside an estimate or an open range, and is purified at least (IonQ: 19.8 of 173.8)', async () => {
  const { screenStock, purificationIllicit } = await import('../engine/shariah.js');
  const table = { fail: [], review: [], companies: {} };
  const r = { period: { end: '2026-09-30' }, revenue: 173.8, illicit: 40.8, illicitEstimated: true, estimate: { cashStart: 1, cashEnd: 1, yieldPct: 5, days: 92 },
    illicitFloor: 19.8, illicitFloorTag: 'InterestIncomeExpenseNet', debt: 0, bookEquity: 1, shares: 300, sic: '3571' };
  const s = screenStock(r, 1e4, table);
  assert.equal(s.state, 'غير جائز'); assert.deepEqual(s.failed, ['R3']);
  assert.equal(purificationIllicit(r), 19.8); assert.ok(Math.abs(s.numbers.purificationPerShare - 19.8 / 300) < 1e-12);
  assert.ok(Math.abs(s.numbers.illicitShare - 19.8 / 173.8) < 1e-12); assert.equal(s.numbers.illicitEstimated, false);
  // open readings and a finance business's open book: the floor still decides a fail
  assert.equal(screenStock({ ...r, illicitOpen: true }, 1e4, table).state, 'غير جائز');
  // a floor under 5% changes nothing
  const low = screenStock({ ...r, illicitFloor: 5 }, 1e4, table);
  assert.equal(low.state, 'ما ينحكم'); assert.equal(purificationIllicit({ ...r, illicitFloor: 5 }), null);
  // an exact figure above the floor stays the figure
  assert.equal(purificationIllicit({ ...r, illicitEstimated: false, estimate: null, illicit: 25 }), 25);
});
test('N1 (POST-HOC 2026-12-07): the open activities settled by company: defense makers, media and conventional finance fail, crypto miners and treasuries pass (the side lines and rating agencies left open here were settled later the same day: next test)', async () => {
  const { activityFromSic } = await import('../engine/shariah.js');
  const table = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  for (const [cik, want] of [['0001501585', 'fail'], ['0001321655', 'fail'], ['0001069183', 'fail'], ['0001133421', 'fail'],   // Huntington Ingalls, Palantir, Axon, Northrop
    ['0001639920', 'fail'], ['0002012383', 'fail'], ['0001167419', 'ok'], ['0001000045', 'ok']]) // Spotify, BlackRock, Riot, Old Market Capital
    assert.equal(activityFromSic('9999', table, cik), want, cik);
  for (const [cik, [v, note]] of Object.entries(table.companies)) { assert.ok(['fail', 'review', 'ok'].includes(v), cik); assert.ok(note.length > 10, cik); }
});
// POST-HOC 2026-12-07 (later the same day; the owner asked for every open activity to be decided by the evidence, none
// left waiting): the companies whose prohibited share is not published are settled by what the two Shariah index funds
// do (SPUS on S&P's screen, HLAL on FTSE's, holdings of 2026-08-31): both leave out the grocers, the restaurant chains
// with pork or alcohol and the rating agencies although their debt and interest pass, and hold retailers without these
// lines. Segment shares are two readers' figures from the Q3 2026 reports. No company and no SIC-range stock in the
// list is left on 'review'.
test('N1 (POST-HOC 2026-12-07, second round): every open activity is decided, none left on review', async () => {
  const { activityFromSic } = await import('../engine/shariah.js');
  const fs = await import('node:fs');
  const table = JSON.parse(fs.readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  const fail = ['0000104169', '0000909832', '0000029534', '0000829224', '0001058090', '0001575515', '0000030697', '0000726958', // Walmart, Costco, Dollar General, Starbucks, Chipotle, Sprouts, Wendy's, Casey's
    '0001059556', '0000064040', '0001860160', '0001775734', '0001381197', '0001754581', '0001872195', '0000064803',             // Moody's, S&P Global, Firefly, Beneficient, Interactive Brokers, Futu, Bullish, CVS
    '0001166691', '0001091667', '0001411579', '0001099160', '0001428439'];                                                     // Comcast, Charter, AMC, Beasley, Roku
  const ok = ['0001520358', '0001710350', '0001899123', '0001819989', '0000827876', '0001839341', '0001964789', '0001878848',   // Mama's Creations, Bit Digital, Bitdeer, Cipher, CleanSpark, Core Scientific, Hut 8, IREN
    '0001507605', '0001050446', '0001956744', '0001083301', '0002070457'];                                                     // MARA, Strategy, Tron, TeraWulf, Twenty One
  for (const cik of fail) assert.equal(activityFromSic('9999', table, cik), 'fail', cik);
  for (const cik of ok) assert.equal(activityFromSic('6199', table, cik), 'ok', cik);
  for (const [cik, [v, note]] of Object.entries(table.companies)) { assert.notEqual(v, 'review', cik); assert.doesNotMatch(note, /awaits/, cik); }
  const stocks = JSON.parse(fs.readFileSync(new URL('../data/shariah/sec-inputs.json', import.meta.url))).stocks;
  for (const [t, r] of Object.entries(stocks)) assert.notEqual(activityFromSic(r.sic, table, r.cik), 'review', t);
});
test('N1 (POST-HOC 2026-12-07): a company ruled by name shows its own reason, not only its SEC industry', async () => {
  const { activityRuling } = await import('../engine/shariah.js');
  const table = JSON.parse((await import('node:fs')).readFileSync(new URL('../data/shariah/sic-activity.json', import.meta.url)));
  const pltr = activityRuling({ cik: '0001321655', sic: '7372' }, table);
  assert.match(pltr, /^Palantir: government 53\.7% of 2025 revenue/); // (review 2026-12-07: the year named) assert.match(pltr, /\(our reading, not a fatwa\)$/); assert.doesNotMatch(pltr, /N1|POST-HOC/);
  assert.equal(activityRuling({ cik: '0000014693' }, table), table.companies['0000014693'][1]); // an older note stays as written
  assert.equal(activityRuling({ cik: '0000320193', sic: '3571' }, table), null); // no ruling: the SEC industry decides
  assert.equal(activityRuling(null, table), null);
});
test('N3 (POST-HOC 2026-12-07): a fail on a hand-read minimum names the read, not a tag', async () => {
  const { purificationIllicit } = await import('../engine/shariah.js');
  const r = { period: { end: '2026-09-30' }, revenue: 100, illicit: 4, illicitEstimated: true, estimate: {}, illicitFloor: 8, illicitFloorTag: null, illicitFloorRead: '10-Q: “Interest income, net 8.0”' };
  assert.equal(purificationIllicit(r), 8);
});
