# A8 (deeper monthly prices): how to finish it

Plan item A8 in `progress/AZIZVALUE-PLAN.md`. Started 2026-12-01. The stock names live only in the scratchpad and in
the stocks database; this file names none (the repository is public).

## What is stored, and how

- The monthly closes are the stocks page's own `px` field of each document `cache/<sym>` in the stocks database
  (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa): `{ t: [bar open, unix seconds], c: [close] }`, oldest first,
  from TradingView `mcp-tv-get-ohlcv` 1M bars, which are split-adjusted only (not for dividends). `compute.cjs` and the
  page read it as it is; nothing in the code changed.
- A8 only PREPENDS the older months TradingView has (back to 2005-12, the depth of the page's own 252-month series,
  so the page's monthly refresh keeps them: it trims to 252) to the saved series. Saved bars are never changed.
- Rule, applied per stock before writing: the months both series hold (the saved last bar excluded, it may have been
  saved while still forming) must agree within 0.5%, and there must be at least one; otherwise the stock is skipped
  and listed. Split check on 2026-12-01 over the whole saved series of the three stocks with recent splits the brief
  named (251, 207 and 71 shared months, the splits inside them): every month exact (0.000%).
- Writes: ArtifactData `batch` of `update` writes (field `px` only), each pinned with `if_version` from a fresh
  `query` of the same documents, at most 50 a batch.

## The work list

`<scratchpad>/a6x/A8-todo.txt`: every stock whose saved series holds exactly 72 or 120 months (638 on 2026-12-01),
favourites first (none needed it), then US stocks by market value, then Saudi stocks by market value.
`<scratchpad>/a6x/A8-remaining.txt`: the ones not yet written, same order. `done.txt`: the ones written.
(`<scratchpad>` = /tmp/claude-0/-home-user-mdt-signal-dashboard/54968d20-8dbc-546c-8282-8a92848f6362/scratchpad.)
If the scratchpad is gone, rebuild the list from a fresh export: stocks with `cache/<sym>.px.t.length` 72 or 120.

## To finish (one TradingView call per stock; keep 25 calls a day for the 05:13 update)

1. `python3 -I <scratchpad>/a6x/next.py 5` prints the next stocks and the `date_to` of each call (the last day of the
   month two months after the saved first bar, so three saved months overlap).
2. For each: `mcp-tv-get-ohlcv` symbol, interval `1M`, `date_from` 2005-12-01, that `date_to`, count 8000, format
   `columns`. Five calls a message.
3. `python3 -I <scratchpad>/a6x/extract.py <this agent's transcript .jsonl>` copies every answer from the session
   transcript (`~/.claude/projects/-home-user-mdt-signal-dashboard/<session>/subagents/agent-<id>.jsonl`) into
   `a6x/raw/` without retyping a number.
4. Every 25 to 50 stocks: ArtifactData `query` on `cache` with `where [["sym","in",[...]]]` and `out_dir`
   `<scratchpad>/a6x/live` (note each version), `python3 -I a6x/merge.py a6x/live a6x/upd/bNN SYM...` (prints OK, SKIP
   with the reason, or SAME when TradingView has nothing older), then one pinned `batch` of the OK files. Add the
   written ones to `done.txt` and the skipped ones to `skipped.txt`, then `python3 -I a6x/remaining.py`.
5. The next export (AZIZVALUE-SITE.md update steps) carries the deeper series into `compute.cjs`; nothing else to run.

Cost to know: each answer is about 180 bars of six columns (roughly 15,000 tokens of the agent's context), so one
agent gets through a few dozen stocks before its context is the limit, not TradingView's allowance. Give each run a
fresh agent with this file, and let it stop and write its progress here.

## Progress

- 2026-12-01: 21 stocks written (the largest US ones by market value; 36 TradingView calls in all, with the split
  check, gold and the 12 sector funds), 0 skipped, every overlap exact; 617 left (457 US, 160 Saudi). Stopped by the
  agent's context, not by TradingView: the next run starts at the first line of A8-remaining.txt.
- 2026-12-01 (second run): 25 more written (the next 25 US stocks of the list by market value; 25 TradingView calls),
  0 skipped, 0 SAME, every overlap exact (0.000%); two listed later than 2005-12 got their whole history. 46 written in
  all, 592 left (432 US, 160 Saudi). Stopped at the round's size, not by a refusal: the next run starts at the first
  line of A8-remaining.txt.
- 2026-12-01 (third run): 19 more written (the next US stocks of the list by market value; 20 TradingView calls), 1
  skipped (its three shared months differ by about 1.05%, all in the same direction: likely an adjustment TradingView
  made after the series was saved; listed in skipped.txt), 0 SAME; every written overlap exact (0.000%), two listed later
  than 2005-12 got their whole history. 65 written in all, 1 skipped, 572 left (412 US, 160 Saudi). Stopped after 20 of
  the planned 25 calls because the agent's context was growing large, not by a refusal: the next run starts at the
  first line of A8-remaining.txt.
- 2026-12-01 (fourth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); three listed later than 2005-12 got their whole history. 80 written in
  all, 1 skipped, 557 left (397 US, 160 Saudi). Stopped after 15 of the planned 20 calls because the agent's context was
  growing large, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-01 (fifth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); three listed later than 2005-12 got their whole history. 95 written in
  all, 1 skipped, 542 left (382 US, 160 Saudi). Stopped after 15 of the planned 20 calls because the agent's context was
  growing large, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-01 (sixth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); two listed later than 2005-12 got their whole history. 110 written in
  all, 1 skipped, 527 left (367 US, 160 Saudi). Stopped after 15 of the planned 20 calls because the agent's context was
  growing large, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-01 (seventh run): 14 more written (the next US stocks of the list by market value; 15 TradingView calls), 1
  skipped (TradingView answered "invalid symbol" for its listing; no bars, so nothing to compare; listed in skipped.txt,
  worth one retry later), 0 SAME, every written overlap exact (0.000%); four listed later than 2005-12 got their whole
  history. 124 written in all, 2 skipped, 512 left (352 US, 160 Saudi). Stopped at the round's size, not by a refusal:
  the next run starts at the first line of A8-remaining.txt.
- 2026-12-01 (eighth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); three listed later than 2005-12 got their whole history. 139 written in
  all, 2 skipped, 497 left (337 US, 160 Saudi). TradingView warned during this run that more than half of the day's
  call quota was used (a notice, not a refusal). Stopped at the round's size: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02: the first skipped stock (third run) written as a WHOLE replacement, POST-HOC to the "saved bars are never
  changed" rule. Cause, from the company's own 8-K (filed 2026-10-21, exhibit 99.1): a stock dividend of 0.0106 shares
  per share, record 3 Nov 2026, paid 19 Nov 2026. TradingView now scales every month before it by 1/1.0106 = 0.98951,
  as for a split; a fresh 1M call (2020-11 to 2026-11, 1 TradingView call) showed every saved month through 2026-09 at
  exactly that ratio, so the saved series was on the old basis, not wrong data. Written: TradingView's series from
  2005-12 to 2026-11 (252 months; the A8 answer and the fresh one agree exactly on their three shared months), the
  saved bar-open times kept, `pxAt` set. It also replaced a saved October bar stored while October was still forming
  (about 18% above the final close). Rule for the next one: a constant ratio over every shared month that equals a
  stock dividend or split in the company's own filing = replace the whole series; anything else stays skipped. 140
  written in all, 1 skipped (it moved exchange).
- 2026-12-02 (ninth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); seven listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 155 written in all, 1 skipped, 482 left (322 US, 160 Saudi). No TradingView
  quota notice. Stopped after 15 of the planned 40 calls because the agent's context was growing large, not by a
  refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-02 (tenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); three listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 170 written in all, 1 skipped, 467 left (307 US, 160 Saudi). No TradingView
  quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-02 (eleventh run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); eight listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 185 written in all, 1 skipped, 452 left (292 US, 160 Saudi). No TradingView
  quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-02 (twelfth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); four listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 200 written in all, 1 skipped, 437 left (277 US, 160 Saudi). No TradingView
  quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of A8-remaining.txt.
- 2026-12-02 (thirteenth run): 14 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 1 SAME (TradingView holds nothing older than its saved first month; added to done.txt so it is not asked
  again), every written overlap exact (0.000%); five listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 214 written in all, 1 skipped, 1 SAME, 422 left (262 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (fourteenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); six listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 229 written in all, 1 skipped, 1 SAME, 407 left (247 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (fifteenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); eight listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 244 written in all, 1 skipped, 1 SAME, 392 left (232 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (sixteenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); five listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 259 written in all, 1 skipped, 1 SAME, 377 left (217 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (seventeenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); six listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 274 written in all, 1 skipped, 1 SAME, 362 left (202 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (eighteenth run): 14 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 1 SAME (TradingView holds nothing older than its saved first month; added to done.txt so it is not asked
  again), every written overlap exact (0.000%); ten listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 288 written in all, 1 skipped, 2 SAME, 347 left (187 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (nineteenth run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); eight listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 303 written in all, 1 skipped, 2 SAME, 332 left (172 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (twentieth run): 14 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 1 SAME (TradingView holds nothing older than its saved first month; added to done.txt so it is not asked
  again), every written overlap exact (0.000%); seven listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 317 written in all, 1 skipped, 3 SAME, 317 left (157 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (twenty-first run): 15 more written (the next US stocks of the list by market value; 15 TradingView calls), 0
  skipped, 0 SAME, every overlap exact (0.000%); nine listed later than 2005-12 got their whole history. No constant-ratio
  case arose, so no filing check was needed. 332 written in all, 1 skipped, 3 SAME, 302 left (142 US, 160 Saudi). No
  TradingView quota notice. Stopped at the round's size, not by a refusal: the next run starts at the first line of
  A8-remaining.txt.
- 2026-12-02 (twenty-second run): 10 more written (the next US stocks of the list by market value; 10 TradingView calls),
  0 skipped, 0 SAME, every overlap exact (0.000%); seven listed later than 2005-12 got their whole history. No
  constant-ratio case arose, so no filing check was needed. 342 written in all, 1 skipped, 3 SAME, 292 left (132 US, 160
  Saudi). Stopped after 10 of the planned 15 calls because TradingView's answer to the seventh call carried "Note: More
  than half of your daily tool-call quota has been used. We recommend making fewer, more targeted calls for the rest of
  the day." (a notice, not a refusal; the round's rule is to stop at the first one). The next run starts at the first
  line of A8-remaining.txt.
