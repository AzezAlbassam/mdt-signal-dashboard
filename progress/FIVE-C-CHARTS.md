# Every chart in this project, and its claim under the five Cs

2026-11-29. The owner's rule from this day: every chart, graph, dashboard tile, table with a message and presentation
visual here is built with his `five-c-charts` skill (Clear, Colour, Claim, Cause, Context), loaded before any chart code
or colour choice; no other chart style and no library defaults; if the skill is missing in a session, say so before
drawing. This file is the audit he asked for first. NOTHING has been rebuilt: he approves the list and the preview
(`five-c-preview.png`, the valuation chart of one stock) before the rest is touched.

Rules for the rebuild, from him: no invented causes, context numbers or recommendations (ask where one is missing);
every source line, as-of date and "unverified / weak / not ranked / not tested" flag a chart carries today is kept.

How to read the tables: "Claim" is the title sentence the chart should carry. For a live chart it is a template filled
from the data at every refresh; the example in brackets uses the numbers saved on 2026-11-29. "Instrument" means the
chart has no single message: it gets Clear and Colour and a title that states the current reading, and no story.

How the method fits these charts: the focus is almost always one stock today (its price or its multiple), and the
benchmark is its own history's middle value, its Aziz Value, or a market line (8% a year plus inflation, the S&P 500).
The instruments are the stock wheel, the list and compare tables, the key-number tiles, the worked trade examples and
the TradingView indicators.

Open questions to the owner are at the end.

## 1. AzizValue site (`site/azizvalue.template.html`), live, English

| # | Chart (function) | Shows now | Claim it should make |
|---|---|---|---|
| 1 | Stock wheel (canvas, `frame`) | every stock as a dot, green below its Aziz Value, red above, hair = size of gap | Instrument. Reading: "N of M valued stocks are priced below their Aziz Value" |
| 2 | Aziz Value card and gauge (`cardHtml`, `drawGauge`) | price against Aziz Value, gap in % | "$SYM is priced X% above/below its Aziz Value of $V" (the card says this in pieces today) |
| 3 | "The big picture" tiles (`drawStats`) | counts of stocks, valued, below value | KPI tiles. Reading as in 1, one tile carrying it |
| 4 | "Where do the stocks sit against their Aziz Value?" (`drawHist`) | histogram of gaps, green and red bars | "N of M valued stocks trade below their Aziz Value" |
| 5 | Stock list rows and the ten signal checkboxes (`drawRows`) | table of stocks with gap chips and signal numbers | Instrument. Heading: "N stocks meet the ticked signals" |
| 6 | "Every model, one by one" (`drawModels`) | one bar per model, coloured by above/below price, pencil tick at price | "K of the N counted models put $SYM above today's $P" |
| 7 | "Its signals, one by one" (`drawSig`) | table: applies / does not apply / cannot be read | "K of 10 signals apply to $SYM, W of them warnings" |
| 8 | "Fast enough, and how deep has it fallen?" (`paceBlock`) | price, 8% plus inflation line, 40%-under-real-peak line | "$SYM grew X% a year since MON YYYY, ahead of/behind 8% plus inflation"; the drawdown becomes a tile |
| 9 | "Cheap or expensive against its own history?" (`drawVal`) | multiple by month over five coloured zones, zone boxes, measure table | "$SYM trades at X× sales, twice its middle value of Y×" [RKLB: 47× against 24×]. This is the preview |
| 10 | "Is it buying back its own shares?" (`drawBb`) | share count per fiscal year | "$SYM retired X% of its shares a year over the last 5 years" [AAPL: 2.7%] |
| 11 | Key numbers (`drawKeys`) | about 20 tiles, each a number or a reason | Instrument (KPI tiles), no claim |
| 12 | "Sales and profit by year" (`drawYears`) | blue sales bars, green/red profit bars | "Sales grew X% a year over N years" or "Profit turned positive in YYYY" (rule to pick, see questions) |
| 13 | Card image, 1080 x 1350 (`drawShot`) | the Aziz Value card with model list | Presentation visual: the card's claim as in 2 |
| 14 | Market: "This year so far" (`drawRace`) | S&P 500, Nasdaq-100, Bitcoin from 100; gold missing | "Bitcoin is down 32% this year while the S&P 500 is up 5%" (focus chosen by largest change) |
| 15 | Market: forecast P/E map (`drawFp`) | 14 favourites, forecast P/E against expected profit | "8 of the 14 largest favourites trade under 20 times forecast earnings" |
| 16 | Market: the two lines per index (`paceBlock`, three charts) | as 8, for S&P 500, Nasdaq-100, Nasdaq Composite | "The Nasdaq-100 grew 7.8% a year since Jan 2000, behind 8% plus inflation"; "The S&P 500 grew 12.5% a year since Dec 2016, ahead of it" |
| 17 | The page as a PDF (print styles) | every panel on a sheet | Presentation: all five Cs with the story panel, when the deck is designed (plan step B10) |

Flags these carry and keep: "Price from DATE", "not ranked" with its reason, the model's "not counted" reasons, the
listing note and its SEC source, "no dividends", "the latest months use the last consumer-price level published",
FRED source lines and fetch date, "Gold is missing", "fiscal year in progress", "A signal is a fact, not advice".

## 2. Stocks page (`pages/stocks.app.js`, `pages/stocks.template.html`), live, Arabic

| Chart | Shows now | Claim it should make |
|---|---|---|
| History bars (`histBlock`) | EPS, debt or dividend per share, 10 fiscal years, analyst estimate hatched | "EPS grew X% a year over 10 years" (accent on the estimate bar only if the claim is about it) |
| Quarterly bars (`qChart` in `earnBlock`) and their number table | revenue, net income or EPS by quarter, estimate, legend | "Revenue beat the estimate in K of the last 8 quarters" or the latest quarter's growth |
| Surprise table (`earnBlock`) | expected, actual, difference | same claim as a heading; accent on the latest row |
| Net margin line (`marginView`) | quarterly net margin | "Net margin is X%, against Y% a year ago" |
| Snowflake radar (`snowSvg`), mini and compare versions | 5 axes 0 to 6, red-to-green fill | "It passes N of 30 checks; weakest on AXIS". Radar is not a five-C form: see questions |
| Snowflake stat tiles, earnings grade chips | six ratios; grade A to F | Instrument (KPI tiles) |
| Range bars (`rangeBlock`) | 52-week range and analyst targets with price marker | "The price is X% under its 52-week high" |
| Fair-value record (`trackBlock`, `renderTrackLine`) | fair value against price by month; hit rate | "The fair value was above the price in K of 6 months"; keeps "تقدير ضعيف" and "بالصدفة" |
| "Why the score?" bars | five score parts out of 2 | "It scores X of 10; weakest on PART" |
| Extra-measure tiles (`ctx`) | 12 expandable tiles, each with its weakness | Instrument |
| Revenue-DCF grid (`fairBlock`) | value per margin x growth cell | "It is worth more than today's price in K of N cases" |
| 5-year projection table (`projBlock`) | bear, base, bull price per year | Instrument; keeps "ما اختبرناها على الماضي" |
| Compare view | table across chosen stocks | Instrument |
| Shariah fund table | holding, weight, verdict | "X% of the fund's weight is compliant"; keeps holdings date |
| Sector P/E history (`sectorChart`) | sector P/E by month with top and bottom 10% zones | "SECTOR trades at X×, in the top/bottom tenth of its history"; keeps "ما اختبرناه كإشارة" |
| SVR line (`svrBlock`) | SVR by quarter, 4-quarter average, ceiling | "SVR is X, above/below its ceiling of Y" |
| Main list (14 columns) and the four changelog tables | sortable table; before/after fair values | Instrument; changelog heading states how many values changed |

## 3. Tweets page (`pages/tweets.html`) and the cards

| Chart | Shows now | Claim it should make |
|---|---|---|
| Canvas bar card (`frame/bars`) and line card (`line`) | bars or closes from each tweet's chart spec | the tweet's own headline (the owner's words); keeps "المصدر: TradingView" |
| Followers sparkline (`renderGrowth`) | followers over time, change in N days | "Followers grew by N in the last D days" |
| "وش نجح؟" table | idea type, tweets, median views and likes | "TYPE posts get the most views, X at the median" |
| Sketch cards, five kinds (`scripts/cards/sketch/sketch.html`: story, holdings, bars, line, donut), 18 data files | hand-drawn cards | Each card's headline already is its claim and is the owner's wording: it stays. The rebuild changes Clear and Colour only (the donut is the hard one: see questions) |
| Older HTML cards (`scripts/cards/*.html`, 23 variants) | bars, tiles, gauges for posts already published | their headlines stay; in scope only if he says so |
| Video clips (`scripts/clips`, 6 scenes) | index race, scoreboard, value bars | their headlines stay; two-colour races become one accent and grey |

Flags kept: "مو توصية", "رأيي الشخصي", "نموذج", "رسم توضيحي مو بيانات", source and date lines, photo credits.

## 4. Study and indicator pages (root `*.html`), built once from registered studies

| Page | Charts | Claim |
|---|---|---|
| us.html | 22 worked trade SVGs, 11 big numbers and stat rows, hero tiles, 2 tables | trade SVGs are instruments (examples); each strategy card's claim is its registered result |
| study6.html | bars over 24 coins, BTC price with marks, 8 tables | the study's verdict per signal; keeps "post-hoc" |
| caps.html | bar race, bump chart, about 6 tables | each section's finding from the page text |
| mvrv.html | BTC and stock price with cost basis and Z, 5 tables, 2 verdict cards | the two verdicts already stated ("البيتكوين: يضبط، بشروط", "الأسهم: لا يضبط"); keeps "(يستخدم المستقبل)" |
| mizan.html, logreg.html, hcp.html, harmonic*.html, swing.html, forward.html, ofv.html | 1 interactive SVG, 1 image, about 30 tables, verdict tiles | each page's registered verdict as the heading above its table |
| spx.html, plan-a.html, plan-b.html, tracker-a/b.html | hero numbers, stat rows, progress bars, 16 tables | hero number already is the claim; trackers are instruments |
| reports/*.png and other images | mock charts and guides | static images; redrawn only if their page is |

These pages report pre-registered studies. Their numbers and verdict wording are not changed by a restyle; the claim is
the verdict the study already reached.

## 5. TradingView Pine scripts (`pine/`, 13 scripts)

Instruments drawn by TradingView on the owner's chart: fair-value, flt-mod, harmonic, hcp, metal-log-regression,
mizan-levels, mvrv-zscore-btc, od-vortex (two), open-flow-vwap, pullback-reversion, stock-mvrv-zscore, swing-lab.
Only Clear and Colour can apply (fewer plots, one accent, the rest grey); titles and tiles are not available there.

## Questions to the owner before the rebuild

1. Look: keep the paper tokens the site has (the skill says to use a project's own design system), or move the site to
   the skill's "Albassam dark"? And do the hand-drawn strokes (rough.js) stay?
2. Accent: one accent everywhere. The preview uses the site's orange. Green and red for below/above value would go,
   except where good/bad is itself the message. Is that acceptable for the Aziz Value card and the wheel?
3. Causes: no chart has a known cause today (why a stock is expensive, why Bitcoin fell). The subtitle will carry the
   metric definition until he gives a cause; which charts does he want to supply causes for?
4. Recommendations: the site says it is not advice, so no recommendation box anywhere. Confirm, or say where one goes.
5. Language of the claims: English on the site, Arabic on the stocks page and the cards?
6. Scope: are the published tweet cards, the old HTML cards, the study pages and the Pine scripts rebuilt, or only what
   is live and used (the site, the stocks page, the tweets page, future cards)?
7. Forms the skill avoids: the snowflake radar and the donut cards. Replace with sorted bars, or keep as they are?
8. Charts with two messages (growth and drawdown on one chart; sales and profit): one claim with the other as a tile,
   or two charts?

## What happened next

2026-11-29, late. The owner saw a glimpse of a stock's page in two looks and chose the first: the paper colours the
site already had, flat cards, one orange accent («هذا اللي ابيه الموقع يكون كذا»). That settles questions 1 and 2 for the
site (no rough.js strokes on charts, green and red gone, the below-value side takes the accent) and, as shown in the
glimpse, 4 (no recommendation box), 5 (English on the site) and 8 (one claim, the second message as a tile).

The site was then rebuilt in that look: every chart, tile row and message table of the list, the stock's page and the
Market page in `site/azizvalue.template.html` (section 1 above), with the claims as computed titles. Checks after the
rebuild: 649 unit tests, 100 browser checks at 1280px and 390px. Judgements made on the way, to confirm with him:
- The gap is now said as price against value everywhere ("55% below its Aziz Value"); the old chips said value against
  price ("+121%"). The sort order did not change.
- "Warnings" among the signals are: selling zones, cyclical earnings, deep under its real peak, heavy debt.
- Sales and profit: a change of sign in profit is the claim when there is one, otherwise sales growth.
- "Twice" and "half" are used within 2.5% of 2 and 0.5; "in line" within 5%.
- A short history is still annualised (a stock listed 15 months ago reads "fell 58.5% a year"); to review.
- rough.js is still loaded although the charts no longer use it (the build script expects its mark).

Tweet cards, DECIDED: after seeing the current card, a plain five-C card and a five-C card with the identity back, he
chose the CURRENT card («نفس هذا بس عدل الفورماتنق اللي تحت - اعتمد»). The cards keep their hand-drawn look; the only
change was a layout fix in the line card (the lowest point's label ran into the month name: the axis floor now drops
one step when the low sits on it). The earlier note follows for the record.

Tweet cards: he asked to see a version with some of the card's identity back before approving. Shown: the yellow tag,
the logo sticker, the pencil underline, squared paper and the X badge, with one accent for the data. NOT approved yet;
the card renderer is unchanged. The stocks page, the tweets page, the old cards, the study pages and the Pine scripts
are unchanged too (question 6, scope, is still open).
