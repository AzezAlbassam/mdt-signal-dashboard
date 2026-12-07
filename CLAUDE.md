# Notes for Claude

- Long-running work in progress: the US-market indicator study. Before doing anything on
  it, read `progress/US-STUDY.md` and resume from its first unchecked step.
- Every study here is pre-registered: the protocol (`PROTOCOL-*.md`) is committed before
  results exist and is never edited afterwards. Fixes after results are marked post-hoc.
- Tests: `npm test`.
- AzizValue site (https://azizvalue.web.app): the plan to finish it is `progress/AZIZVALUE-PLAN.md`; resume from its
  first unchecked step. How the site is built and updated is in `progress/AZIZVALUE-SITE.md`.
- Charts (the owner's rule, 2026-11-29): every chart, graph, dashboard tile, table with a message and presentation
  visual in this project is built with his `five-c-charts` skill, loaded BEFORE any chart code or colour choice. No
  other chart style, no library defaults. If the skill is not available in the session, tell him before drawing
  anything. The audit of the existing charts and his open decisions are in `progress/FIVE-C-CHARTS.md`; nothing
  existing is rebuilt without his approval.
  His exception, same day, after seeing three versions: the hand-drawn tweet cards (`scripts/cards/sketch/`) keep their
  own look as it is; do not convert them.
- This week's work orders for the AzizValue site, and the rules for doing them safely, are in
  `progress/AZIZVALUE-HANDOFF.md` (written 2026-11-30): read it first.
- What is left, in order, except the Saudi market (the owner, 2026-12-07: postponed until he says): `progress/REMAINING-PLAN.md`.
  Work from its first unticked step; its section 0 holds the rules and section 8 his decisions, which are never applied
  without his yes.
- Weekly R&D for the AzizValue site (the owner, 2026-12-07; every Sunday 04:05 Riyadh): the steps, the rotation, the
  backlog and the log are `progress/RND-WEEKLY.md`. One improvement a week; its rule 5 says what ships without asking.
- The Ideas page (theses; the owner, 2026-12-07; every Sunday after the R&D run): `progress/THESIS-LAB.md`. Slow on
  purpose, every claim from a primary source read by two readers; its content is private (database and sealed
  snapshot), never in this repository.
