# One table of everything the owner asked for (versioned prompt)

2026-12-08, the owner: «يوم الاحد ابيك تجمع كل المتطلبات اللي طلبتها منك وتحطها في جدول … الاشياء اللي فعلا بتفرق
تخليها على فيبل والاشياء اللي عادي جدا ومب غلطان فيها اوبس تخليها على اوبس ٥.٥ … واللي يخلص تحط قدامه علامه صح
ونكمل اللي بعده بدون توقف ابدا».

A one-shot scheduled task fires on Sunday 2026-12-13 after the R&D run, the options page and the thesis run, and
points here. Change the steps here, not in the scheduled task.

2026-12-08, later, the owner: «غالباً بيخلص الاستخدام الاسبوع هذا اليوم الاحد القادم سو اي شي اذا تعلقت اي مهمة مع
المهام الباقية». So the table's first rows are whatever stopped half-way when the week's usage ran out: every one-shot
scheduled task that fired while the limit held (list_triggers, include_completed: its last run), every plan step with a
"State when the usage ran out" note, and every uncommitted change in the working tree (`git status`: read the diff, finish
its checks, commit it or say why not). Each is finished from where it stopped, not started again.

2026-12-08, the owner, with a screenshot: «ابيك تضيف الصناديق والاسهم هذي يوم الاحد». One row on Sunday: add 5 funds and
1 stock to his list (private: the names are in `<scratchpad>/master-table-private.md`, with the screenshot beside it;
if the scratchpad was cleared, ask him to send it again). Each goes through the normal add path, the funds with their
holdings and the Shariah fund screen.

## How the model is chosen

This session cannot switch its own model. It works the table as the coordinator and gives each row to a fresh
subagent (Agent tool, `model`) on the row's model:

- **Fable** (only where a mistake would cost the owner money, a wrong verdict, or his trust): Shariah rules and
  verdicts, the valuation engine and its inputs, reading figures from filings by hand, the thesis research and its
  gate, every independent review or verification of those, security and privacy, anything that changes a number the
  site shows for the first time.
- **Opus 5.5** (routine, well-specified, checked by tests): the daily and scheduled runs, fetching bars and quotes, page
  wording and layout fixes after his approval, plan bookkeeping, tweet drafts (their verifiers stay two independent
  readers as the tweets routine says).
- A row whose subagent's model is refused or unavailable runs on Opus 5.5 and is marked so in the table; nothing waits.

## Building the table (first, on Sunday)

1. Collect every request: `progress/REMAINING-PLAN.md` (every unticked step; section 8 rows stay "waiting for his
   yes" and are never worked), `progress/RND-WEEKLY.md` backlog, `progress/THESIS-LAB.md` "Building it",
   `progress/AZIZVALUE-HANDOFF.md`, `progress/FIVE-C-CHARTS.md` open decisions, the scheduled tasks
   (list_triggers: what each one does, that it is still enabled, its last run), and the owner's messages in this
   session's transcript since 2026-11-29. One row per request; a duplicate is merged, citing both places.
2. Columns: #, the request (his words, short, with the date), where it is written (file and step), the model and why
   in five words, status (✅ done with the commit or the date; ⏳ in progress; ⏸ waiting for him, with what he must
   decide; 🔁 recurring, with its schedule and last run).
3. The table lives in this file under "The table" below. The repository is PUBLIC: a row that would name a stock of
   his list, a thesis, or the options data says "(private)" and its detail lives in the scratchpad file
   `<scratchpad>/master-table-private.md`. No ticker of his list, no count of it.
4. Show the owner the table as a page (Artifact, private), with its link in the reply.

## Working it (then, without stopping)

5. Order: first what is broken or late, then what the plan orders first, then the rest. The Saudi market stays out
   until he says. Section 8 decisions and anything marked "his yes" are never applied: they stay ⏸.
6. One row at a time per heavy job (one heavy job at a time; TradingView's daily allowance first for the daily
   update). Rows that touch different files and no heavy job may run side by side.
7. A row is ✅ only when its own checks passed (tests, page checks, parity, the deploy and its three checks where it
   deploys). Tick it here, commit this file by path, and go to the next row in the same turn.
8. A usage limit or quota stops work: re-arm with send_later for when it resets, and carry on from the first unticked
   row. Scheduled tasks that fire meanwhile run in their turn, then the table resumes.
9. Reply to the owner only when a row needs him, a check failed, or a batch of rows is done: one short Saudi-dialect
   message with the ticks since the last reply and the link.

## The table

(Built on 2026-12-13.)
