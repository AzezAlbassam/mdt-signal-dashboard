# Pring Bottom Fisher and the Nasdaq Record High Percent, every trading day (versioned prompts)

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

---

## A. The prompt for the Mac (copy everything between the lines)

----------------------------------------------------------------------------------------------------------------------
Read StockCharts' Pring Bottom Fisher (!PRBFISH) and Nasdaq Record High Percent ($RHCOMPQ) for the AzizValue site. Use Claude in Chrome, in the owner's own
Chrome. Never use any other way to reach StockCharts. If Chrome or Claude in Chrome is not available or signed out,
stop and say so in one line: the cloud check will warn the owner.

1. The last NYSE trading day before now (US Eastern time) is D. If the stocks database
   https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa (ArtifactData) already has collection `azpringin`, document D,
   with no `error` and with `rhcompq`, stop: today is done.
2. Open https://stockcharts.com/c-sc/sc?s=%21PRBFISH&p=D&yr=1&mn=0&dy=0&i=t in a new Chrome tab. It is one image
   (700×530). Its header must show date D; if it shows an older date, StockCharts has not updated yet: stop and say so
   (the next run tries again). Save the image to this folder as prbfish-D.png. Read from the image's header and panels,
   exactly as printed: close (the last value), MA(50), MA(200), MACD(12,26,9) as three numbers (macd, signal, hist), and
   RSI(14).
3. Open https://stockcharts.com/sc3/ui/?s=%21PRBFISH in a new tab, period Daily, range 1 Year. Its header's date must
   be D and its "Last" must equal the close from step 2. If not, stop and report both.
4. Read the database's collection `azpring`, document y<year of D> (and the year before when D is in January). For
   every NYSE trading day in the 30 trading days before D whose row is missing or whose `s` is not `h` or `hv`: point
   at that day on the SC3 chart and read the value it shows for that day. Write it only if the date the chart shows is
   exactly that day.
4b. The Nasdaq Record High Percent ($RHCOMPQ), the same way: open
   https://stockcharts.com/c-sc/sc?s=%24RHCOMPQ&p=D&yr=1&mn=0&dy=0&i=t (save it as rhcompq-D.png), then
   https://stockcharts.com/sc3/ui/?s=%24RHCOMPQ (Daily, 1 Year). Its date must be D. Read: close ("Last"), the previous
   close, and EMA(20) if the chart shows it (add EMA(20) to the chart if it is missing). For every trading day of the 30
   before D whose `azrhcompq` row (document y<year>) is missing or not `h`/`hv`, point at that day and read its value.
5. Write the database document `azpringin`/D with: date D, close, ma50, ma200, macd, signal, hist, rsi, sc3Last,
   missed (a list of {date, close} from step 4), png (the saved image as base64: `base64 -i prbfish-D.png`), readAt
   (now, UTC), and rhcompq: {close, prev, ema20, missed: [{date, close}], png (base64 of rhcompq-D.png)}. Pin the write with the version if the document exists.
6. Answer in one line, in Saudi Arabic: D, the Pring close, the $RHCOMPQ close, and how many missed days were read.
----------------------------------------------------------------------------------------------------------------------

## B. The cloud check (the AzizValue session's scheduled task)

1. List the database collection `azpringin` (ArtifactData, out_dir `<scratchpad>/pringin`). Take the documents with no
   `ingested`, oldest first.
2. For each: decode `png` into `<scratchpad>/pringin/prbfish-<date>.png`; export `azpring` into `<scratchpad>/sdb`
   (ArtifactData list, out_dir); then
   `node scripts/site/pring.js add <png> <scratchpad>/sdb <scratchpad>/pring-out date=… close=… ma50=… ma200=… macd=… signal=… hist=… rsi=…`
   and, for each missed day, `node scripts/site/pring.js backfill <scratchpad>/sdb <scratchpad>/pring-out date=… close=…`
   (copy each changed year file back into `<scratchpad>/sdb/azpring` before the next command). A REFUSED reading is
   not saved; it is reported with its reasons.
3. Write the changed `azpring` year documents (ArtifactData set, pinned), then update `azpringin`/<date> with
   `ingested: <now>`.
4. Warn the owner with a push notification (PushNotification) when:
   - at 10:17 Riyadh the last NYSE trading day has no reading saved: «قراءة Pring لـ<date> ما وصلت: تأكد إن الجهاز
     شغال و Claude in Chrome مسجّل دخول، وراح أقرأها تلقائياً بأول تشغيل»;
   - a new close crosses under −10 («Pring نزل تحت −10: بداية منطقة قاع») or under −30 («Pring نزل تحت −30: قاع
     قوي»), comparing with the day before.
5. The site picks the new rows up at the next snapshot build (progress/AZIZVALUE-SITE.md); when a crossing was warned
   about, run that build now.

$RHCOMPQ (2026-12-01, the owner: «مع حق قمم الناسداق او قيعانه»): his post read StockCharts' Nasdaq Record High Percent;
our rebuild from TradingView's counts (scripts/site/breadth.js) does not match it (20 Nov: 2.88 against 1.29). From now
on part A also reads it in his browser, and part B saves it to the collection `azrhcompq` (StockCharts' data: never in
this repository) once its checks are built; until then its readings wait in `azpringin`.
