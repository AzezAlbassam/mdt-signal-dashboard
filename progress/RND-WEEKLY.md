# AzizValue weekly R&D (versioned prompt)

The scheduled task "AzizValue R&D الأسبوعي" (every Sunday 04:05 Riyadh, first run 2026-12-13) sends a pointer to this
file. Change the steps here, not in the scheduled task.

2026-12-07, the owner, later the same day: a monthly report with charts on how R&D did (first Sunday of each month).
2026-12-07, the owner: a research-and-development routine for the AzizValue site (https://azizvalue.web.app), as a
company's R&D team works: it checks nearly everything every week, improves the site in baby steps, brings good ideas
without being asked, and after a while proposes changes to this plan itself. «بعد شهر شهرين بنشوف الفرق».

The idea in one line: every Sunday the same measurements are taken (so the difference after two months is a number,
not an impression), one area is examined in depth, ONE small improvement is shipped, and the best ideas found are
ranked for the next weeks.

## Rules

1. `CLAUDE.md`, `progress/AZIZVALUE-HANDOFF.md` and section 0 of `progress/REMAINING-PLAN.md` apply in full (public
   repository, privacy of the owner's lists, numbers only from a source read that day, tests first, POST-HOC,
   five-c-charts, the deploy gate of its rule 11, one heavy job at a time, the disk check, TradingView's allowance).
2. Nobody is watching: do not ask questions during the run. Questions go in the reply, two at most, each answerable
   with one word.
3. The Saudi market stays out of the deep examinations and the improvements until the owner says otherwise
   (`progress/REMAINING-PLAN.md` section 11). The measurements may count Saudi rows as they are.
4. Baby steps: ONE improvement a week. A second good one goes to the backlog, not into the same Sunday. A run uses at
   most 20 TradingView calls and, as a guide, three hours.
5. What may be shipped without asking, and what may not:
   - **Class A, ship it:** a wrong number or a reader fault (POST-HOC, test first); wording that can be misread; a
     phone layout fault; speed and weight; accessibility; a missing test or check; tooling and monitoring; a small
     addition inside an existing panel that draws no new chart (a figure, a sort, a filter, a sentence).
   - **Class B, build a preview and show him, deploy after his yes:** a new panel, page or chart (five-c-charts);
     any change to the look of something he has seen and approved; a rebuild of an existing chart.
   - **Class C, his decision only, with the evidence and a recommendation:** a Shariah rule or ruling; a change to
     how AzizValue is computed (it moves every stock's value: it needs a backtest written before the change); privacy;
     anything that costs money; anything Saudi while it is postponed.
6. An idea enters the backlog only with all four: who gains (the owner as an investor, or his readers on X); the
   evidence (a measurement, or a concrete case seen that week: never "it would be nice"); the smallest version that
   fits one Sunday; and the scorecard line that will show it worked. An idea without evidence is not written down.
7. Any failed check: do not commit, do not deploy; `git checkout -- <the changed paths>`; report it. The site that is
   live stays as it was.
8. The public log below carries no ticker of the owner's own list, no count that reveals its size and no figure of
   his stocks. The full scorecard is the database document `azrnd/<date>` (stocks database,
   https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa; ArtifactData `set`) and the scratchpad.

## The Sunday run

1. **Ready.** Fetch and merge the branch; the tree must be clean and nothing waiting to be pushed, else stop and
   report. No heavy job running (the `pgrep` of REMAINING-PLAN rule 7; if one is, wait for it up to 30 minutes, then
   stop and report). `df -h /`. Read this file's backlog and the last three log entries.
2. **Scorecard** (the same lines every week; a line that cannot be measured is written "not measured: <why>", never
   guessed). From week 0 on, `scripts/site/rnd-scorecard.cjs` prints it.
   Public lines (they go in the log):
   - S1 `npm test`: tests, pass, fail.
   - S2 the site check: `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs`, passed of total.
   - S3 the public stocks' verdicts: the first line of `node scripts/shariah/unjudged.mjs`.
   - S4 the funds' states, counted from `data/shariah/funds.json`.
   - S5 weight: bytes of `site/data/snapshot.enc.json`; the snapshot's largest `details` document against its
     limit; bytes of `pages/stocks.html`; `du -sh .git`.
   - S6 speed: the local build of the site on the real snapshot, at 1280px and 390px: milliseconds until the first
     stock row is visible (median of five loads) and the number of console errors.
   - S7 freshness: the age of the live snapshot (`builtAt`) at the time of the run.
   - S8 the routines: for each row of the table in REMAINING-PLAN section 2, runs due this week and runs that
     succeeded (`list_triggers` `last_run`, and the session's own replies).
   - S9 the accuracy trace of step 3: figures compared, figures that differed.
   Private lines (database document only):
   - P1 US stocks on the site: how many, how many with a value, the rest grouped by the reason the page gives.
   - P2 verdicts over the whole list: `node scripts/shariah/unjudged.mjs <export>/secx`.
   - P3 foreign filers on the site of those listed; stocks with a logo.
   - P4 stocks whose net debt is hidden; stocks flagged suspect.
   - P5 readings in the forward log `azfwd`.
3. **Accuracy trace, every week.** Five US stocks no trace has taken in the last eight weeks: two of the fifty
   largest by market value, two of the rest, one foreign filer. For each, an independent reader opens the company's
   latest 10-K and latest 10-Q (or 20-F and 6-K) on sec.gov and reads: revenue, net income, diluted EPS, operating
   cash flow, capital expenditure, share count, total debt, cash. Compare with the site's figures for the same
   periods. A difference above 0.5% is a finding: find the cause (reader, tag, period, currency, share basis) before
   anything else in the run. The cause fixed for every stock it touches is that week's improvement.
4. **This week's area, in depth** (the rotation below). Look at the real pages on real data at both widths, as a
   reader who does not know the code. Write down every fault and every idea that passes rule 6.
5. **Choose and ship one improvement.** Order of choice: a wrong number (step 3) → a fault a visitor meets → the
   top Class A idea of the backlog. Tests first; the deploy gate; deploy; the three checks after it. A Class B idea
   is built as a preview (a local build and screenshots, or an artifact) and shown, not deployed.
6. **Record.** One log entry below (public lines only); the full scorecard to `azrnd/<date>`; the backlog re-ranked;
   commit this file by path and push.
7. **Reply to the owner**, Saudi dialect, short: the scorecard lines that moved since last week and since the
   baseline; what was shipped and how he can see it; what the examination found; one to three ideas with a
   recommendation each; the questions, if any. If nothing moved, one line.
8. **The first Sunday of every month: the monthly report and the retrospective** (2027-01-03, 2027-02-07, …; a
   Sunday whose day of the month is 1 to 7). That run does steps 1 to 3, then the section "The monthly report" below
   in place of steps 4 and 5, then steps 6 and 7.

9. **Then resume what a usage limit stopped** (the owner, 2026-12-07: «في اي وقت تخلص حدود الاستخدام تجدولها كلها تبدا
   بعد جدوله البحث والتطوير»): after the reply, any task scheduled for this Sunday after the R&D run (it waits for this
   turn to end), then `progress/REMAINING-PLAN.md` from its first unticked step, and every one-shot task whose run the
   limit cut is done or re-armed (`list_triggers`: a one-shot that fired while the limit held). Rule 14 of that file.

## Rotation (first cycle)

| Sunday | Area | What "in depth" means |
|---|---|---|
| 2026-12-13 | Week 0: baseline | Write `scripts/site/rnd-scorecard.cjs` (one test) and take the first scorecard. No other improvement. Set a two-month target for each line from the baseline and tell him. |
| 2026-12-20 | Weight and speed | The details document against its limit (reported at 853 KB of 900 KB on 2026-12-06: measure it), what a first visit downloads, what blocks the first row, the repository's growth with each deploy. |
| 2026-12-27 | Valuation | The twenty largest gaps between price and AzizValue, both ways: is each a real opinion or a data fault? Stocks with a single model. Stocks with no value, by reason. |
| 2027-01-03 | Monthly report 1 and retrospective | The section "The monthly report": December's four scorecards. Its generator is written this Sunday (one test). |
| 2027-01-10 | Phone | Every panel at 390px: overflow, tap targets, text size, what needs sideways scrolling, how many taps to the verdict and to the value. |
| 2027-01-17 | Shariah | A sample of verdicts against the two published Shariah funds' holdings, every unjudged stock's reason, the wording of each reason, the purification figures. |
| 2027-01-24 | Wording | Every Arabic sentence on the stock page and the list: can it be misread, is a term used two ways, is a number without its unit or date. |
| 2027-01-31 | Routines and freshness | Each routine's runs, failures and duration over the month; the oldest figure a visitor can see and why; what would have gone unnoticed if a routine had stopped. |
| 2027-02-07 | Monthly report 2 and retrospective | The two-month comparison the owner asked for: every line against the baseline of 2026-12-13 and its target. |
| 2027-02-14 | Research | What a value investor expects that the site does not answer; read three public sources on method (annual letters, index methodology papers); three proposals with the evidence of rule 6. |

## The monthly report (the owner, 2026-12-07: «تقرير شهري مع شارتات كيف ادينا في قسم R&D»)

One page, in Arabic, that answers "how did R&D do this month?" with charts, built from the weekly scorecards and
published as a private artifact (the same link every month, each publish labelled with its month; the earlier months
stay on the page as the history in its charts). The page's data includes the private lines, so the built page lives
in the scratchpad and the artifact only: never in the repository. Its generator, `scripts/site/rnd-report.cjs`, is
code and is committed, with one test on made-up scorecards.

Every chart is built with the `five-c-charts` skill, loaded before any chart code (CLAUDE.md); this is material for
a decision, so all five Cs and the story panel apply. What that means here:

- **One message for the page**, computed from the data, as the title: the line that moved most against the baseline,
  with its two values (for example "the first row now appears in X ms, down from Y on 13 December"). If nothing moved
  more than its week-to-week noise, the title says so. The claim must hold on every scorecard, not only the best one.
- **Charts, one message each:**
  1. The line that moved most: its weekly values, the baseline and the target as a dashed line, a marker with a short
     note at the Sunday whose shipped step moved it (timing is stated as timing unless the step's own check proves the
     cause).
  2. Accuracy: figures compared and figures that differed in each week's trace (bars from zero; the accent on the
     differing ones).
  3. Coverage: stocks with a value and stocks with a verdict, each against its total, week by week.
  4. A table, "what we shipped": each Sunday's step, the line it was meant to move, the line before and after, and
     whether it moved. Steps that moved nothing are listed as plainly as the others.
- **Tiles** for the questions he will ask: how many Sundays ran of those due; how many steps shipped; how many wrong
  figures were found and how many are fixed; how many lines are better, the same and worse than the baseline.
- **A line that got worse is shown** with the same weight as one that improved, and explained if the cause is known.
- **The story panel:** what happened, why, what it cost (hours, TradingView calls), and next month's plan as a
  recommendation labelled as R&D's proposal.
- Every number is computed by the generator from the `azrnd` documents; none is typed by hand. Source line: the dates
  of the scorecards used.

The retrospective, in the same run, is what the report is read for: which shipped steps moved a line and which did
not; which lines never move and should be replaced; whether the rotation still fits; what the owner asked for during
the month. Then the rotation and the backlog here are rewritten, dated, and the reply tells him what changed in the
plan and why, with the report's link. This is where the plan improves itself.

## Backlog (ranked; re-ranked every Sunday)

Seeded on 2026-12-07 from what the work on the site has already shown. Each needs its evidence measured in its week
before it is worked; an idea that fails rule 6 then is struck out with the reason.

| # | Idea | Class | Smallest version | Scorecard line |
|---|---|---|---|---|
| 1 | The details document is near its size limit: a build over it cannot be sealed | A | Split it by stock group, or drop fields no panel reads | S5 |
| 2 | A weekly "what changed" list: stocks whose value, verdict or zone moved since last Sunday | B | A plain list at the top of the stocks list, from two snapshots | new line: changes shown |
| 3 | A confidence mark beside each value: how many models agree, how old the statements are, whether a figure is estimated | B | Three grades from data the snapshot already holds | S9, P1 |
| 4 | "Did our value hold?": the forward log turned into a scoreboard once it has enough readings | B | A table: value then, price then, price now | P5 |
| 5 | The trace of step 3 as a script, so twenty stocks cost what five cost by hand | A | Compare the site's figures with SEC companyfacts for one fiscal year | S9 |
| 6 | The value's sensitivity: what it becomes with the discount rate one point higher and lower | B | Two extra figures under the DCF | P1 |
| 7 | Free cash flow after stock-based pay, shown beside the plain one | B | One figure where the statements carry the line | S9 |
| 8 | A purification total for several holdings at once | B | The existing per-share calculator over a short list typed by the visitor | S3 |
| 9 | Each deploy adds about 1 MB to the repository's history | A | Measure four weeks first; then a data branch without history | S5 |
| 10 | Plain-language tips on the terms a new reader meets | A | A sentence under the five most technical labels | wording faults found |
| 11 | A check that warns when a routine has not run | A | The S8 line compared with the schedule, in the Sunday reply | S8 |
| 12 | Peers: the same five figures for the nearest companies of the sector | B | A table of five rows from the sector data already built | P1 |

## Log

(One entry a Sunday: date, the public scorecard lines, what shipped with its commit, what was found, what was
proposed. Newest last.)
