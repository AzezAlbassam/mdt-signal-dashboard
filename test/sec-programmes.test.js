// scripts/sec/programmes.js and scripts/site/buybacks.js programmePanel (plan B5): announced buyback programmes, on
// synthetic filings written for this test (no real company), each answer worked out by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tableRemaining, textRemaining, programmes, latest, expiryIn, firstDate, unitIn, cellAmount, xbrlRemaining, readCompany } from '../scripts/sec/programmes.js'
import { programmePanel } from '../scripts/site/buybacks.js'

// a table laid out the usual way: "$" in its own cell, the heading over two rows, a Total row without the value
const T1 = `<p>Share repurchase activity during the three months ended September 30, 2026 (in millions, except number of
shares, which are reflected in thousands, and per-share amounts):</p>
<table><tr><td>Period</td><td colspan="2">Total Number of Shares Purchased</td><td colspan="2">Average Price Paid Per Share</td>
<td colspan="2">Total Number of Shares Purchased as Part of Publicly Announced Plans or Programs</td><td colspan="2">Approximate Dollar Value of Shares That</td></tr>
<tr><td></td><td colspan="2"></td><td colspan="2"></td><td colspan="2"></td><td colspan="2">May Yet Be Purchased Under the Plans or Programs</td></tr>
<tr><td>July 1, 2026 &#8211; July 31, 2026</td><td></td><td>2,921</td><td>$</td><td>393.77</td><td></td><td>2,921</td><td>$</td><td>39,480</td></tr>
<tr><td>August 2026</td><td></td><td>1,394</td><td></td><td>494.12</td><td></td><td>1,394</td><td></td><td>38,790</td></tr>
<tr><td>September 2026</td><td></td><td>2,172</td><td></td><td>499.62</td><td></td><td>2,172</td><td></td><td>37,705</td></tr>
<tr><td>Total</td><td></td><td>6,487</td><td></td><td></td><td></td><td>6,487</td><td></td><td></td></tr></table>`

test('P2: the last row with a value in the "may yet be purchased" column, scaled by the "in millions" said of dollars', () => {
  const r = tableRemaining(T1)
  assert.equal(r.usd, 37_705e6) // not the thousands said of the shares
  assert.equal(r.unit, 'usd'); assert.equal(r.from, 'table')
  assert.match(r.quote, /May Yet Be Purchased.*September 2026 2,172 499\.62 2,172 37,705/)
})

test('P2: a Total row with the value is read; a Total row with a dash is not; a dash in a month is zero; words in the cell win', () => {
  const t = (rows, pre = '') => `${pre}<table><tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid</td><td>Approximate Dollar Value that May Yet Be Purchased</td></tr>${rows}</table>`
  assert.equal(tableRemaining(t('<tr><td>June</td><td>10</td><td>5.00</td><td></td></tr><tr><td>Total</td><td>10</td><td></td><td>$114,004</td></tr>', '(in millions)')).usd, 114_004e6)
  assert.equal(tableRemaining(t('<tr><td>June</td><td>10</td><td>5.00</td><td>$2,500,000</td></tr><tr><td>Total</td><td>10</td><td></td><td>—</td></tr>')).usd, 2_500_000)
  assert.equal(tableRemaining(t('<tr><td>June</td><td>10</td><td>5.00</td><td>$2,500,000</td></tr><tr><td>July</td><td>10</td><td>5.00</td><td>&#8212;</td></tr>')).usd, 0)
  assert.equal(tableRemaining(t('<tr><td>June</td><td>10</td><td>5.00</td><td>$1.2 billion (1)</td></tr>', '(in thousands)')).usd, 1.2e9)
  // no average price column: not the repurchase table
  assert.equal(tableRemaining('<table><tr><td>Amount remaining</td></tr><tr><td>$5</td></tr></table>'), null)
})

test('P2: a column that counts shares is a number of shares, scaled only by a unit said of shares', () => {
  const h = `(shares in thousands)<table><tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid per Share</td><td>Maximum Number of Shares that May Yet Be Purchased</td></tr>
<tr><td>October</td><td>100</td><td>$20.00</td><td>4,000</td></tr></table>`
  assert.deepEqual([tableRemaining(h).shares, tableRemaining(h).unit], [4_000_000, 'shares'])
  assert.equal(unitIn('(in millions, except shares, which are in thousands)', 'shares'), 1e3)
  assert.equal(unitIn('(shares in thousands)', 'usd'), null)
  assert.deepEqual(cellAmount('$ 39,480 (1)'), { v: 39480, word: null })
  assert.equal(cellAmount('N/A'), null)
})

test('P3: no table: the Item\'s sentence naming the amount remaining', () => {
  const t = 'Item 2. Unregistered Sales of Equity Securities and Use of Proceeds Our Board of Directors has approved a program for us to repurchase shares of our common stock. As of August 31, 2026, approximately $6.3 billion remained available for stock repurchases pursuant to our stock repurchase program. There was no stock repurchase activity. Item 5. Other Information'
  const r = textRemaining(t)
  assert.equal(r.usd, 6.3e9); assert.equal(r.from, 'text')
  assert.match(r.quote, /^As of August 31, 2026, approximately \$6\.3 billion remained available/)
  assert.equal(textRemaining('Item 2. Unregistered Sales of Equity Securities None. Item 3. Defaults'), null)
})

test('P5 and P6: the programme sentence, its amount after the verb, its date and its expiry', () => {
  const t = 'In fiscal 2026 we repurchased $2.0 billion of shares under the program authorized in 2024. On April 30, 2026, the Company announced an additional program to repurchase up to $100 billion of its common stock. The programs do not have an expiration date. On May 1, 2025, the Company announced a program to repurchase up to $100 billion of its common stock.'
  const p = programmes(t)
  assert.deepEqual(p.map((x) => [x.usd, x.date]), [[100e9, '2026-04-30'], [100e9, '2025-05-01']]) // the first sentence: "repurchased $2.0 billion" is not authorised
  assert.deepEqual(p[0].expiry, { none: true, quote: 'The programs do not have an expiration date.' })
  assert.deepEqual(expiryIn('The authorization expires on December 31, 2027.'), { date: '2027-12-31' })
  assert.deepEqual(expiryIn('repurchases may be made through June 2028'), { date: '2028-06' })
  assert.equal(expiryIn('repurchases may be made from time to time'), null)
  assert.equal(firstDate('In March 2026 the Board approved'), '2026-03')
  // an amount following "remaining" is not the programme
  assert.deepEqual(programmes('The Board authorized repurchases; $3.1 billion remaining under the authorization at quarter end.'), [])
})

test('P5: the latest date wins; at the same date the 8-K (the announcement) wins over the 10-Q', () => {
  const q = { form: '10-Q', filed: '2026-08-01' }, k = { form: '8-K', filed: '2026-05-01' }
  assert.equal(latest([{ usd: 1, date: '2025-05-01', src: k }, { usd: 2, date: '2026-04-30', src: q }]).usd, 2)
  assert.equal(latest([{ usd: 1, date: '2026-04-30', src: q }, { usd: 2, date: '2026-04-30', src: k }]).usd, 2)
  assert.equal(latest([{ usd: 1, date: null, src: q }, { usd: 2, date: '2020-01', src: q }]).usd, 2) // an undated sentence only when nothing is dated
  assert.equal(latest([{ usd: 1, date: null, src: q }]).usd, 1)
  assert.equal(latest([]), null)
})

// one synthetic company, read end to end through fake getters (no network)
const DOC = `<html><body><p>NOTES. Share Repurchases. On September 16, 2025, our Board of Directors approved a share repurchase program
authorizing up to $60.0 billion in share repurchases. The program has no expiration date.</p><p>ITEM 2. UNREGISTERED SALES OF EQUITY SECURITIES</p>${T1}</body></html>`
const PR = '<html><p>TESTVILLE - September 16, 2025 - The Board of Directors approved a new share repurchase program of up to $60 billion. The program has no expiration date.</p></html>'
const fakes = (facts) => {
  const sub = { filings: { recent: { form: ['8-K', '10-Q/A', '10-Q', '10-K'], accessionNumber: ['a1', 'a2', '0000000001-26-000010', 'a4'], filingDate: ['2026-11-01', '2026-10-30', '2026-10-28', '2026-07-30'], reportDate: ['', '', '2026-09-30', '2026-06-30'], primaryDocument: ['x.htm', 'y.htm', 'q3.htm', 'k.htm'] } } }
  const search = { hits: { hits: [{ _id: '0000000001-25-000040:ex99.htm', _source: { file_date: '2025-09-16', file_type: 'EX-99.1' } }, { _id: '0000000001-25-000041:main.htm', _source: { file_date: '2025-09-16', file_type: '8-K' } }] } }
  const urls = []
  const get = (u) => { urls.push(u); return u.endsWith('/q3.htm') ? DOC : u.endsWith('/ex99.htm') ? PR : u.includes('companyfacts') ? facts : null }
  const getDay = (u) => { urls.push(u); return u.includes('submissions') ? sub : u.includes('efts.sec.gov') ? search : null }
  return { get, getDay, urls }
}

test('readCompany: P1 skips amendments; the 8-K announcement is the programme; the table is what remains; the XBRL agrees', () => {
  const facts = { facts: { 'us-gaap': { StockRepurchaseProgramRemainingAuthorizedRepurchaseAmount1: { units: { USD: [{ accn: '0000000001-26-000010', end: '2026-09-30', val: 37_705e6 }] } } } } }
  const { get, getDay, urls } = fakes(facts), r = readCompany('0000000001', get, getDay, '2026-12-02')
  assert.deepEqual(r.filing, { form: '10-Q', accn: '0000000001-26-000010', filed: '2026-10-28', period: '2026-09-30', url: 'https://www.sec.gov/Archives/edgar/data/1/000000000126000010/q3.htm' })
  assert.equal(r.rem.usd, 37_705e6); assert.equal(r.rem.xbrl, 37_705e6)
  assert.equal(r.prog.usd, 60e9); assert.equal(r.prog.date, '2025-09-16'); assert.equal(r.prog.src.form, '8-K')
  assert.equal(r.prog.src.url, 'https://www.sec.gov/Archives/edgar/data/1/000000000125000040/ex99.htm')
  assert.equal(r.prog.expiry.none, true)
  assert.ok(urls.some((u) => u.includes('startdt=2021-12-02&enddt=2026-12-02') && u.includes('forms=8-K')))
  assert.ok(!urls.some((u) => u.endsWith('/main.htm'))) // only EX-99 exhibits are read
  assert.equal(xbrlRemaining(facts, 'other', '2026-09-30'), null)
})

test('P4: a table value more than 10 times off the filing\'s XBRL tag is refused, with both numbers', () => {
  const facts = { facts: { 'us-gaap': { StockRepurchaseProgramRemainingAuthorizedRepurchaseAmount1: { units: { USD: [{ accn: '0000000001-26-000010', end: '2026-09-30', val: 37_705e3 }] } } } } }
  const { get, getDay } = fakes(facts), r = readCompany('1', get, getDay, '2026-12-02')
  assert.match(r.rem.bad, /reads \$37,705,000,000 where the filing's XBRL tags \$37,705,000/)
})

test('P8: the share of market value; a count of shares at the close; over the whole market value not shown', () => {
  const filing = { form: '10-Q', accn: 'x', filed: '2026-10-28', period: '2026-09-30', url: 'u' }
  const prog = { usd: 60e9, date: '2025-09-16', expiry: { none: true, quote: 'q' }, quote: 's', src: { form: '8-K', accn: 'k', filed: '2025-09-16', url: 'v', exhibit: 'EX-99.1' } }
  const p = programmePanel({ filing, rem: { usd: 37_705e6, unit: 'usd', from: 'table', quote: 'row' }, prog }, { market_cap_basic: 3_770.5e9, close: 500 })
  assert.equal(p.pct, 0.01); assert.equal(p.rem.usd, 37_705e6); assert.equal(p.prog.src.exhibit, 'EX-99.1')
  assert.equal(programmePanel({ filing, rem: { shares: 4e6, unit: 'shares', from: 'table', quote: 'row' } }, { market_cap_basic: 1e9, close: 25 }).pct, 0.1)
  const big = programmePanel({ filing, rem: { usd: 2e9, unit: 'usd', from: 'table', quote: 'row' } }, { market_cap_basic: 1e9 })
  assert.equal(big.rem, null); assert.match(big.remWhy, /more than the company's whole market value/)
  assert.match(programmePanel({ filing, rem: null, prog }, {}).remWhy, /states no amount remaining/)
  assert.match(programmePanel(null).none, /not a US 10-K or 10-Q filer/)
  assert.equal(programmePanel({ none: 'nothing', filing }).none, 'nothing')
})

// POST-HOC fixes of 2026-12-02 (scripts/sec/programmes.js header), each on the shape that broke on the first real run
test('POST-HOC P2: cells written as <td/>, a unit row under the heading, a zero-width "Total" label', () => {
  const t = `<table><tr><td colspan="3">Period</td><td colspan="3">Total Number of Shares Purchased</td><td colspan="3">Average Price Paid</td><td colspan="3">Approximate Dollar Value That May Yet Be Purchased</td></tr>
<tr><td colspan="3"/><td colspan="3">(in thousands)</td><td colspan="3"/><td colspan="3">(in millions)</td></tr>
<tr><td colspan="3">September</td><td colspan="2">1,308</td><td/><td>$</td><td>311.44</td><td/><td>$</td><td>394</td><td/></tr>
<tr><td colspan="3">&#8203;Total</td><td colspan="2">1,308</td><td/><td colspan="3"/><td>$</td><td>—</td><td/></tr></table>`
  const r = tableRemaining(t)
  assert.equal(r.usd, 394e6); assert.equal(r.said, true)
  assert.match(r.quote, /\(in millions\) … September 1,308 \$ 311\.44 \$ 394$/)
})

test('POST-HOC P2b: a table with no unit takes the scale that matches the filing\'s XBRL or its own words; else a small number is refused', () => {
  const doc = (words) => `<p>Item 2. Issuer Purchases of Equity Securities. ${words}</p><table><tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid per Share</td><td>Approximate Dollar Value of Shares that May Yet Be Purchased</td></tr><tr><td>September</td><td>719,314</td><td>288.52</td><td>$1,992</td></tr></table>`
  const run = (words, facts = null) => {
    const sub = { filings: { recent: { form: ['10-Q'], accessionNumber: ['0000000002-26-000001'], filingDate: ['2026-11-04'], reportDate: ['2026-09-30'], primaryDocument: ['q.htm'] } } }
    return readCompany('2', (u) => (u.endsWith('q.htm') ? doc(words) : u.includes('companyfacts') ? facts : null), (u) => (u.includes('submissions') ? sub : { hits: { hits: [] } }), '2026-12-02')
  }
  const w = run('The Board approved a $4.4 billion increase relative to the remaining $0.6 billion authorization. As of the date of this filing, we have approximately $2.0 billion of remaining authority for repurchases.')
  assert.equal(w.rem.usd, 1992e6); assert.match(w.rem.unitFrom, /approximately \$2\.0 billion of remaining authority/) // the first sentence ($0.6B) is 3.3 times off: the second matches
  assert.equal(run('', { facts: { 'us-gaap': { StockRepurchaseProgramRemainingAuthorizedRepurchaseAmount1: { units: { USD: [{ accn: '0000000002-26-000001', end: '2026-09-30', val: 1.99e9 }] } } } } }).rem.unitFrom, "the filing's XBRL tag")
  assert.match(run('Nothing else is said.').rem.bad, /gives 1,992 with no unit/)
})

test('POST-HOC P5: tables are not programme sentences; "the remaining amount authorized" is not a programme; end dates are not its date', () => {
  assert.deepEqual(programmes('At September 30, 2026, the remaining amount authorized by the Board of Directors for future share repurchases was $166.6 million with no time limitation.'), [])
  const sub = { filings: { recent: { form: ['10-Q'], accessionNumber: ['0000000003-26-000001'], filingDate: ['2026-11-04'], reportDate: ['2026-09-30'], primaryDocument: ['q.htm'] } } }
  const doc = '<table><tr><td>Preferred stock, $1.00 par value; authorized, 0.3 shares; repurchased $5,000,000 under the program approved</td></tr></table><p>The Board of Directors authorized a new $50.0 million repurchase program through June 30, 2027.</p>'
  const r = readCompany('3', (u) => (u.endsWith('q.htm') ? doc : null), (u) => (u.includes('submissions') ? sub : { hits: { hits: [] } }), '2026-12-02')
  assert.deepEqual([r.prog.usd, r.prog.date, r.prog.expiry.date], [50e6, null, '2027-06-30'])
})

test('POST-HOC P5 (second round): the nearest authorisation word; "from $X to $Y"; no "previously announced", notes or headlines; no expiry from "since inception"', () => {
  const p = programmes('Further, on October 29, 2026, our board approved an increase in our annual base dividend to $4.72 per share and declared a dividend. 43 Table of Contents On July 30, 2026, our board of directors approved an increase in our common stock repurchase program, from $8.0 billion to $16.0 billion, excluding the excise tax. Since the inception of the stock repurchase program through October 30, 2026, we have repurchased 44.2 million shares for $6.3 billion.')
  assert.deepEqual([p.length, p[0].usd, p[0].date, p[0].expiry], [1, 16e9, '2026-07-30', null])
  assert.deepEqual(programmes('Amount as of October 4, 2026 and reflects stock repurchases by the Company pursuant to its previously announced Stock Repurchase Plan totaling $6.2 million during the quarter.'), [])
  assert.deepEqual(programmes('The Company also announced that it has obtained approximately $450 million in new financing, the net proceeds of which were used for the repurchase of the Notes.'), [])
  assert.deepEqual(programmes("Testco Announces First Quarter 2026 Financial Results Global retail sales growth of 3.4% " + 'and more words '.repeat(40) + 'excluding the $3.6 million positive impact of currency; share repurchases continued.'), [])
})

test('POST-HOC third round: a footnote row inside the table; "$" makes dollars; small bare share counts refused; no trillion from "in thousands"; bare small amounts in a 10-Q', () => {
  const head = '<tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid</td><td>Maximum number of shares that may yet be purchased</td></tr>'
  assert.equal(tableRemaining(`<table>${head}<tr><td>Sept</td><td>5</td><td>$1.00</td><td>$ 100</td></tr></table>`).unit, 'usd')
  const foot = `<table>${head}<tr><td>Sept</td><td>5</td><td>$1.00</td><td>12,000,000</td></tr><tr><td colspan="4">(1) Effective November 12, 2025, the Board authorized a stock repurchase program of up to $400 million.</td></tr></table>`
  assert.equal(tableRemaining(foot).shares, 12e6)
  const big = `(in thousands)<table><tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid</td><td>Approximate Dollar Value That May Yet Be Purchased</td></tr><tr><td>Sept</td><td>5</td><td>$1.00</td><td>$ 1,287,245,287</td></tr></table>`
  assert.equal(tableRemaining(big).usd, 1287245287)
  assert.deepEqual(programmes('In January 2023, our Board authorized a repurchase program for up to $500,000 of our common stock.', 1e6), [])
  assert.equal(programmes('In January 2023, our Board authorized a repurchase program for up to $500,000 of our common stock.').length, 1) // in an 8-K the figure is as written
})

test('POST-HOC fourth and last rounds: the right-most heading run, never the label, short value cells, bullets, and amounts that are not a new authorisation', () => {
  const citi = `<table><tr><td colspan="3">In thousands, except per share amounts and remaining program dollar value</td><td colspan="3">Total shares purchased</td><td colspan="3">Average price paid per share</td><td colspan="3">Approximate remaining dollar value of shares that may yet be purchased (in billions)</td></tr>
<tr><td colspan="3">Total for 3Q26</td><td colspan="2">22,410</td><td/><td>$</td><td>133.87</td><td/><td>$</td><td>23.0</td><td/></tr></table>`
  assert.equal(tableRemaining(citi).usd, 23e9)
  const att = `<table><tr><td>Period</td><td>Total Number of Shares Purchased</td><td>Average Price Paid</td><td>Approximate Dollar Value That May Yet Be Purchased</td></tr><tr><td>Sept</td><td>5</td><td>$1.00</td><td>$8,496,000,000</td></tr><tr><td colspan="4">2 Of the shares repurchased or transferred, 78,718 were acquired through withholding of taxes.</td></tr></table>`
  assert.equal(tableRemaining(att).usd, 8.496e9)
  assert.deepEqual(programmes('Sales of $18.6 billion • Increased share repurchase authority by $2 billion to a total authorization of $9 billion • Record backlog of $179 billion').map((p) => p.usd), [9e9])
  assert.deepEqual(programmes('Subsequent to August 31, 2026, we repurchased 607,371 shares pursuant to the 2025 Authorization at an aggregate cost of $75.0 million.'), [])
  assert.deepEqual(programmes('We completed $37 million of share repurchases, with additional purchases in April exhausting the outstanding authorization and bringing the year-to-date total to $77 million.'), [])
  assert.deepEqual(programmes('This authorization is in addition to the $300 million previously authorized by the Board under the 2022 Repurchase Plan.'), [])
})
