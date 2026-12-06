# Pring Bottom Fisher, the Nasdaq Record High Percent and the market-signal symbols, every trading day (versioned prompts)

2026-12-01, the owner: «ولا يتاخر يوم واحد حتى نبي يصير شي استثنائي في القراءه». StockCharts serves the chart only to a
real browser, and we never get around that, so the reading is taken in the owner's own Chrome, on his iMac, by a
scheduled task of the Claude desktop app in his folder "pring indicator" (Claude in Chrome). The cloud session cannot
hold his computer while its own scheduled tasks are pending, so the work is split in two:

- **A. On his Mac** (the prompt below, pasted once into a Claude desktop task in the folder "pring indicator" and
  scheduled for 02:41, 05:41 and 08:41 Riyadh time, Tuesday to Saturday): it reads the day and leaves it in the
  stocks database, collection `azpringin`, one document per trading day.
- **B. In the cloud** (a scheduled task of the AzizValue session, 04:17 and 10:17 Riyadh, Tuesday to Saturday): it
  checks what A left with `scripts/site/pring.js` (the same rules as ever), saves it to `azpring`, and warns the owner
  when a day is missing or the reading crosses −10 or −30.

A missed day (the Mac off, Chrome signed out) is not lost: the next run of A reads every trading day of the last 30
that has no exact reading, by pointing at that day on the chart, and B saves it as `hv` ("read for that day from
StockCharts' chart"), exact like a header reading. Nothing is ever estimated to fill a gap.


## Why no image (2026-12-06, POST-HOC; the evidence of 30 Nov to 3 Dec)

Until 3 Dec, A sent each day's chart image and B refused a reading unless the image confirmed it. Of the four days:
30 Nov and 1 Dec arrived with broken PNGs (CRC failures: a write in chunks, 47 versions), 2 Dec's were re-encoded to a
64-colour palette, and 3 Dec's two valid images were not 3 Dec's: the Pring image's own header reads "2-Dec-2026" (its
last dash sits on 2 Dec, and dated 2 Dec its gridlines fit within 0.8 px; dated 3 Dec they miss by 3.3 px, which is why
pring.js refused it, rightly: the reader was not wrong), and the $RHCOMPQ image is 1 Dec's chart. Chrome showed its
cached image of the same URL. The header figures were right every day. The real $RHCOMPQ chart is also a log-scale
line, which pring.js cannot scale (27.9 px off), so the image design could never have saved it.

So A sends numbers only, in one small write, and B ties each day to the saved day before by exact arithmetic
(`checkHeader` in scripts/site/pring.js), not by a picture:
- Pring: the MACD signal is the 9-day EMA of the MACD, so today's signal = yesterday's + 0.2 × (today's MACD −
  yesterday's signal), to 0.01 (30 Nov → 1 Dec → 2 Dec → 3 Dec all hold); and close − Chg = yesterday's saved close.
  Yesterday's reading filed under today fails both.
- $RHCOMPQ: StockCharts revises each day once, at the next day's update (1 Dec printed 32.93, then 36.96 in 2 Dec's
  header; 2 Dec printed 40.98, then 44.36 in 3 Dec's). The EMA(20)s it printed (21.93, 24.09, 25.61) follow only with
  the revised closes, to 0.003, so the change is StockCharts' revision, not the Mac reading the wrong day. A day's own
  header is saved as `hp` (first print); the next day's header (its previous close) replaces it as `h`, keeping the
  first print in `first`, tied by the EMA(20). A settled day (`h`/`hv`) must equal the header's previous close within 0.1.
- When nothing ties a reading (the day before was missed and no Chg is given), it is refused: A reads the missed day
  first, in the same run, and B takes the missed days before the day itself (`backfill … before=<D>`).

---

## A. The prompt for the Mac (copy everything between the lines; version of 2026-12-06, evening: adds the market-signal symbols, plan E7)

----------------------------------------------------------------------------------------------------------------------
Read StockCharts' Pring Bottom Fisher (!PRBFISH), Nasdaq Record High Percent ($RHCOMPQ) and the market-signal symbols
($BPINFO, $BKX, $UST10Y, $UST3M) for the AzizValue site. Use Claude in Chrome, in the owner's own Chrome. Never use any
other way to reach StockCharts (no curl, no scripts). If Chrome or Claude in Chrome is not available or signed out,
stop and say so in one line: the cloud check will warn the owner. Save and send NO images: only numbers, typed exactly
as printed.

1. The last NYSE trading day before now (US Eastern time) is D; the NYSE trading day before D is P. If the stocks
   database https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa (ArtifactData) already has collection `azpringin`,
   document D, with no `error`, with `rhcompq` and with `signals`, stop: today is done. If it has `rhcompq` but no
   `signals`, do step 5b only and add `signals` with one pinned update.
2. Pring header. Open https://stockcharts.com/c-sc/sc?s=%21PRBFISH&p=D&yr=1&mn=0&dy=0&i=t&r=<current Unix time> in a
   new Chrome tab (the r= part keeps Chrome from showing an older cached image, as it did on 3 Dec). The date at the
   image's top left must be D (e.g. 3-Dec-2026). If it is older, open it once more with a new r=; if still older,
   StockCharts has not updated yet: stop and say so (the next run tries again). Read exactly as printed: Close and Chg
   from the top line, MA(50), MA(200), MACD(12,26,9) as its three numbers (macd, signal, hist), and RSI(14). Check that
   hist = macd − signal within 0.01; if not, read them again.
3. Open https://stockcharts.com/sc3/ui/?s=%21PRBFISH in a new tab, period Daily, range 1 Year. Its "Last" is sc3Last
   and must equal the Close of step 2. Point at the last bar: the date shown must be D and its value the Close. Point at
   the bar before it: the date shown must be P and its value must equal Close − Chg within 0.01. If a check fails,
   point again once; then stop and report the numbers.
4. Missed Pring days. Read the database's collection `azpring`, document y<year of D> (and the year before when D is in
   January). For every NYSE trading day in the 30 trading days before D whose row is missing or whose `s` is not `h` or
   `hv`: point at that day on the SC3 chart and read the value it shows for that day. Keep it only if the date the
   chart shows is exactly that day.
5. $RHCOMPQ. Open https://stockcharts.com/c-sc/sc?s=%24RHCOMPQ&p=D&yr=1&mn=0&dy=0&i=t&r=<current Unix time>: its date
   must be D, as in step 2. Read Close and Chg from its top line. Then open https://stockcharts.com/sc3/ui/?s=%24RHCOMPQ
   (Daily, 1 Year; add EMA(20) if it is missing). Point at the last bar: the date shown must be D and its value the
   Close; read EMA(20) for D. Point at the bar before it: the date shown must be P; its value is prev, and prev must
   equal Close − Chg within 0.02. StockCharts revises each $RHCOMPQ day once, at the next day's update, so P's value
   today may differ from what was read for P yesterday: that is expected; write today's. If a check fails, point again
   once; then stop and report the numbers.
   Missed $RHCOMPQ days: collection `azrhcompq`, document y<year>. For every trading day of the 30 before D whose row is
   missing or whose `s` is not `h` or `hv`, except P when its `s` is `hp` (today's prev revises it): point at that day
   and read its value. Keep it only if the date the chart shows is exactly that day.
5b. Market-signal symbols. For each of $BPINFO, $BKX, $UST10Y and $UST3M, open
   https://stockcharts.com/c-sc/sc?s=<symbol, with $ written %24>&p=D&yr=1&mn=0&dy=0&i=t&r=<current Unix time> in a new
   tab. The date at the image's top left must be D (once more with a new r= if older; if still older, write that
   symbol as {error: "not updated"} and go on). Read exactly as printed from its top line: Open, High, Low, Close and
   Chg (the change, not the per cent). Check that Close − Chg is a sensible previous close (for $BPINFO between 0 and
   100; for the yields between 0 and 20); if not, read again.
   $BPINFO only (it has no other source, so it gets the same checks as Pring): open
   https://stockcharts.com/sc3/ui/?s=%24BPINFO (Daily, 1 Year). Point at the last bar: the date shown must be D and its
   value the Close. Point at the bar before it: the date shown must be P; its value is prev, and prev must equal
   Close − Chg within 0.01. Missed $BPINFO days: collection `azbpinfo`, document y<year>. For every trading day of the
   30 before D whose row is missing or whose `s` is not `h` or `hv`: point at that day and read its value; keep it only
   if the date shown is exactly that day.
6. Write the database document `azpringin`/D in ONE write (ArtifactData set; pin it with `if_version` if the document
   exists): date D, close, chg, ma50, ma200, macd, signal, hist, rsi, sc3Last, missed (a list of {date, close} from
   step 4), readAt (now, UTC), rhcompq: {close, chg, prev, ema20, missed: [{date, close}]}, and signals:
   {bpinfo: {open, high, low, close, chg, prev, missed: [{date, close}]}, bkx: {open, high, low, close, chg},
   ust10y: {open, high, low, close, chg}, ust3m: {open, high, low, close, chg}} (a symbol that failed is
   {error: "<reason in one line>"}). No `png` field. Then read the document back and check every number against what
   you read; fix a wrong one with one pinned update.
7. Answer in one line, in Saudi Arabic: D, the Pring close, the $RHCOMPQ close, the $BPINFO close (and «تحت 7» when it
   is 7 or less), and how many missed days were read.
----------------------------------------------------------------------------------------------------------------------

## B. The cloud check (the AzizValue session's scheduled task)

1. List the database collection `azpringin` (ArtifactData, out_dir `<scratchpad>/pring/in`). Take the documents with no
   `ingested`, oldest first. A `png` or `rhcompqPng` field (documents before 2026-12-06) is ignored.
2. Export `azpring` and `azrhcompq` into `<scratchpad>/pring/sdb` (ArtifactData list, out_dir; its own folder, not
   another job's export; note each document's version). For each document, date D:
   - each Pring missed day: `node scripts/site/pring.js backfill <scratchpad>/pring/sdb <scratchpad>/pring/out date=… close=… before=D`;
   - then `node scripts/site/pring.js add <scratchpad>/pring/sdb <scratchpad>/pring/out date=D close=… chg=… sc3Last=… ma50=… ma200=… macd=… signal=… hist=… rsi=…`
     (leave out a figure the document lacks; `checkHeader` then says what is missing);
   - each $RHCOMPQ missed day: the same `backfill` with `series=rhcompq … before=D`;
   - then `node scripts/site/pring.js add <scratchpad>/pring/sdb <scratchpad>/pring/out series=rhcompq date=D close=… chg=… prev=… ema20=…`.
   After each command copy each changed year file from `<scratchpad>/pring/out` into `<scratchpad>/pring/sdb/<collection>`
   before the next one. A REFUSED reading or day is not saved; it is reported with its reasons. A document with no
   `rhcompq` is reported, and its day is read by A's next run as a missed day.
3. Write the changed `azpring` and `azrhcompq` year documents (ArtifactData set with `file_path`, pinned with the
   exported version; a new year's document without), then update `azpringin`/<date> with `ingested: <now>` and an
   `ingestNote` once both are done (a refused reading counts as done: it was reported).
4. Warn the owner with a push notification (PushNotification) when:
   - (the owner, 2026-12-02: «اذا كان فيه عطل ولا شي تنبهني عشان نعدل المشكله على طول») ANY fault, at either run:
     a reading REFUSED by pring.js (one line with its reason), a document with an `error` field, a document without
     `rhcompq`, or a write that failed: «عطل في قراءة Pring لـ<date>: <السبب في سطر>»;
   - at 10:17 Riyadh the last NYSE trading day has no reading saved: «قراءة Pring لـ<date> ما وصلت: تأكد إن الجهاز
     شغال و Claude in Chrome مسجّل دخول، وراح أقرأها تلقائياً بأول تشغيل»;
   - a new close crosses under −10 («Pring نزل تحت −10: بداية منطقة قاع») or under −30 («Pring نزل تحت −30: قاع
     قوي»), comparing with the day before;
   - $RHCOMPQ crosses under 20 («نسبة قمم الناسداق نزلت تحت 20: بيع قوي») or under 5 («نسبة قمم الناسداق نزلت تحت 5»), comparing with the day before. The owner's lines, from scripts/site/breadth.js.
   `pring.js add` and `backfill` print a line `PUSH: <series> went under <line> on <date> (<value>)` for each crossing
   (against the previous trading day's saved value); send one notification per printed line.
5. The site picks the new rows up at the next snapshot build (progress/AZIZVALUE-SITE.md); when a crossing was warned
   about, run that build now.
6. The market-signal symbols (plan E7, 2026-12-06), for each document with `signals`, after its Pring and $RHCOMPQ:
   - export `azbpinfo` with the others in step 2 (its own folder; note versions);
   - $BPINFO: each missed day `node scripts/site/pring.js backfill <sdb> <out> series=bpinfo date=… close=… before=D`, then
     `node scripts/site/pring.js add <sdb> <out> series=bpinfo date=D close=… chg=… prev=…` (refused, saving nothing,
     when the close is outside 0..100, the day is not an NYSE day or not newer, or Close − Chg and prev do not tie to
     the saved day before within 0.02); copy and write the changed `azbpinfo` year documents as in steps 2-3;
   - $BKX, $UST10Y, $UST3M are cross-checks only (the site uses TradingView's NASDAQ:BKX and FRED's DGS10/DGS3MO, step
     2f of AZIZVALUE-SITE.md): after that step, compare D's close with `scripts/site/data/indicators.json` (BKX within
     0.5%; DGS10 and DGS3MO within 0.05 when FRED has D); a mismatch is reported, nothing of it is saved;
   - after the snapshot build, `node scripts/site/indicators.js show <scratchpad>/sdb`: for each `LIVE: <rule> <date>
     pring=<day> spx=<close>` line (a composite of addenda 4-5 fired), write `azlive/<rule>-<date>` ONCE (ArtifactData
     set without if_version only when the document does not exist yet): {rule, date, pring, spx, recordedAt: now}; never
     change it later (it is the live record judged 12 months on). StockCharts-derived, so never in the repository.
   Push notifications (one per line), in addition to step 4: a document without `signals` at the 10:17 run, a symbol
   with an `error`, a REFUSED $BPINFO reading or day, a cross-check mismatch, a `PUSH: $BPINFO went under 7` line
   («‏$BPINFO نزل تحت 7: إشارة المؤشر 3»), each `SIGNAL:` line («إشارة اليوم: <المؤشر>»), each `LIVE:` line («إشارة من
   مؤشرنا المركّب <rule> في <date>»), and each `WARN:` line. A refused or odd value is never saved, so it never reaches the
   snapshot or the site.

$RHCOMPQ (2026-12-01, the owner: «مع حق قمم الناسداق او قيعانه»): his post read StockCharts' Nasdaq Record High Percent;
our rebuild from TradingView's counts (scripts/site/breadth.js) does not match it (20 Nov: 2.88 against 1.29). From now
on part A also reads it in his browser, and part B saves it to the collection `azrhcompq` (StockCharts' data: never in
this repository) with `pring.js series=rhcompq` (built 2026-12-01). Once 30 days are saved, the Market page's Nasdaq
panel draws StockCharts' series alone and says it is StockCharts' own figure; TradingView's rebuild is no longer drawn,
because it counts differently and joining the two would draw a jump the market never made. Since 2026-12-06 no image is used (its chart is a log-scale
line the reader cannot scale: "Why no image" above). Saved on 2026-12-06: 33 days, 19 Oct to 3 Dec (30 `hv` read by
pointing on 2 Dec, 1 and 2 Dec `h` from the next day's header, 3 Dec `hp`), so the panel now draws StockCharts' series.
