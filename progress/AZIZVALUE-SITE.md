# AzizValue: the owner's fair-value site on Firebase

2026-11-29. The owner asked for his stock-valuation page as a real site with its own link, private to him, that does
not load his own computer; then for the hand-drawn paper look of his tweet cards with a live wheel like the dashboard in
https://x.com/RetroValix/status/2126065685079949412; then for English and a smoother wheel. First version: the site's
shell and its home view. «نسوي الموقع مبدئيا، بعدين نفصل في كل سهم».

Preview (claude.ai, private): https://claude.ai/artifact/CiqJM3drJsBnDxyUuWDoKM. It is built from the same template
with the data inlined: `site/azizvalue.template.html` with `/*DATA*/[]` replaced by the snapshot's `stocks`.

## How it is put together

- `site/azizvalue.template.html`: the whole page (paper style, stock wheel, fair-value card, lists). No data in it.
- `scripts/site/build.js` → `site/public/` (not committed): the hosted page. It shows a sign-in gate (Google, Firebase
  Auth), then reads ONE Firestore document, `site/snapshot`, and starts the page with it. The Firebase SDK and its
  configuration come from Hosting's reserved URLs (`/__/firebase/8.10.1/...`, `/__/firebase/init.js`), so no project
  key is in this repository.
- `site/firestore.rules.template`: only the owner's verified Google account reads `site/*`; no browser writes. The
  deploy workflow fills in the address from the secret `OWNER_EMAIL` (this repository is public; the address is not in it).
- `.github/workflows/azizvalue.yml`: on a push that touches `site/` or `scripts/site/` (and by hand): tests, build,
  deploy Hosting and the rules, then upload the snapshot. Without the two secrets it deploys nothing and says so.
- The data: this repository is PUBLIC and the numbers are TradingView's, for the owner's own use. So the snapshot
  passes through it sealed (`scripts/site/crypto.js`: AES-256-GCM, the key wrapped with RSA-OAEP for the service
  account's public key). Only the workflow, which holds the service account key as a secret, can open it
  (`scripts/site/upload.js`) and write it to Firestore. The service account key never passes through a Claude session.

## What the owner does once (all in the browser)

1. console.firebase.google.com → Add project (no Analytics needed; the free Spark plan).
2. In the project: the `</>` icon (add a web app), any nickname, tick "Also set up Firebase Hosting". Register.
3. Build → Authentication → Get started → Sign-in method → Google → Enable.
4. Build → Firestore Database → Create database → Production mode.
5. ⚙ Project settings → Service accounts → Generate new private key (a JSON file downloads). Never paste it in a chat.
6. GitHub → the repository → Settings → Secrets and variables → Actions → New repository secret, twice:
   `FIREBASE_SERVICE_ACCOUNT` = the whole content of that JSON file; `OWNER_EMAIL` = the Google address he signs in with.
   Then delete the JSON file.
7. Tell Claude it is done (or: Actions → "Deploy AzizValue to Firebase" → Run workflow, on the branch
   `claude/tradingview-analysis-indicator-oc7eqv`).

The default `firebase-adminsdk` service account may NOT deploy rules or Hosting (2026-11-29: 403 from
firebaserules.googleapis.com). The owner gave it the role "Firebase Admin" (console.cloud.google.com → IAM → the
`firebase-adminsdk-...` row → Edit → Add another role); the role took about a minute to apply, then the deploy passed.

## Aziz Value, all stocks, a page per stock (2026-11-29)

The owner: all his stocks on the first page and the favourites on a second; «نغير الفير فاليو نخليها العزيز فاليو …
ناخذ الافرج حق كل الموديلات»; a page per stock with its details; «إذا ما في بيانات للسهم تكتب ليش … مو داش ولا
صفر»; the card saved as an image, with or without his X account @AzizzUnited; and the site in English.

- `scripts/site/compute.cjs`: runs the real stocks page (pages/stocks.html) headless over an export of its database,
  TradingView answering "quota spent", and dumps what the page computed for every stock (each model's value, the
  inputs, the quote). No valuation code is re-implemented.
- `scripts/site/aziz.js`: Aziz Value = the plain average of the models with a value. Two guards, each named on the
  stock's page: a model that does not fit the company (a bank's DCF; net cash, a floor) is not counted, and a model
  over 3 times, or under a third of, the models' median is left out (the stocks page's own outlier rule). Every model
  without a value says why (`whyMissing`). 9 models are shown: `pb` has no value for any stock yet.
- `scripts/site/snapshot.js`: version 2: `stocks` (a short row per stock) and `details` in 32 buckets (models, key
  numbers each with a value or a reason, yearly sales and profit). An Aziz Value over 3 times the price or under a
  third of it is shown but not ranked (`sus`): nearly always a split the statements have not caught up with.
- `scripts/site/upload.js`: Firestore `site/snapshot` (the list) and `site/d-b00 … d-b31` (details, read on opening
  a stock). The sealed file is gzipped first.
- The page: `#all` (US / Saudi, filters, search, sort), `#favourites`, `#s-<EXCHANGE>-<TICKER>`; the image is drawn
  on a 1080 x 1350 canvas and saved by the browser (the share sheet on a phone).

First run: 974 stocks; 701 US stocks valued from quotes saved to 2026-11-27 (632 with an Aziz Value, 74 of them not
ranked); the 271 Saudi stocks have no saved quote in the page's database, so they say so until a run with fresh quotes.

## First data, and every update

1. (Done once.) The workflow prints the service account's PUBLIC key; it is saved as `site/data/public-key.pem`.
2. Export the stocks page's database (https://claude.ai/artifact/TUkdHCEyfRfBorus6K5MDa) with ArtifactData `list`,
   query {limit: 1000} and every `next_cursor`, `out_dir` <scratchpad>/sdb, for the collections `cache`, `q`, `qsnap`,
   `lists`, `meta`, `fvlog`. Give this to a subagent: the listings are long.
3. `node scripts/build-stocks-page.js`, then `NODE_PATH=$(npm root -g) node scripts/site/compute.cjs <scratchpad>/sdb
   <scratchpad>/computed.json`, then `node scripts/site/snapshot.js <scratchpad>/computed.json > <scratchpad>/snapshot.json`.
   The plain files stay in the scratchpad: never commit them.
4. `node scripts/site/seal.js site/data/public-key.pem <scratchpad>/snapshot.json > site/data/snapshot.enc.json`,
   commit, push. The workflow uploads it; the site shows it on the next visit.

Known limits: quotes are as fresh as the stocks page's last visit (no TradingView call is made here yet), so Saudi
stocks have none; each update adds about 1 MB to this repository's history (a data branch without history would fix
that). Next: fresh quotes in a daily run; the page's other analyses (projection, Shariah verdict) on the stock's page.

## Checks

- `npm test` (test/site.test.js: sealing, the snapshot rules, the build marks, the rules template).
- `NODE_PATH=$(npm root -g) node test/pages/azizvalue-check.cjs`: the hosted page in Chromium with a fake Firebase:
  the owner signs in and sees the notebook (desktop and phone), another account is refused, no data yet.
  2026-11-29: it caught the notebook showing before sign-in (`hidden` lost to `display:flex`); fixed in the build.

## Live since 2026-11-29

https://azizvalue.web.app (project `azizvalue`, Spark plan). Checked from outside after the first deploy: the page,
`/__/firebase/init.json` (full web config), the three SDK files and rough.js are served; Firestore refuses a visitor
who is not signed in (403 PERMISSION_DENIED on reading `site/snapshot`, on listing `site`, and on a write). The first
snapshot (70 favourites; prices to 2026-11-27, fair values logged 2026-11-10) was uploaded by the workflow.
Not checked by Claude: the real Google sign-in in a browser (the owner does that), and a second Google account being
refused in the live site (the rules and the fake-Firebase check cover it).
The environment "Dream Indicator" allows azizvalue.web.app and firestore.googleapis.com for these checks.
