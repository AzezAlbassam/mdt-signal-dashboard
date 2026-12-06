#!/usr/bin/env bash
# Weekly health check of the options page and its data. Read-only: prints a report and changes nothing.
#   VAULT_PASS=... bash options/weekly-check.sh
# Exit 0 when every check passed, 1 when one failed (the report says which).
set -u
: "${VAULT_PASS:?VAULT_PASS is not set}"
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failed=()

echo "== unit tests"
node --test options/*.test.js > "$work/tests.txt" 2>&1 || failed+=("unit tests")
grep -E '^# (pass|fail)' "$work/tests.txt"
grep -E '^not ok|^    not ok' "$work/tests.txt" | head -20

echo "== data on the options-data branch"
git fetch -q --depth=8 origin +refs/heads/options-data:refs/remotes/origin/options-data || { echo "could not fetch options-data"; exit 1; }
git log -8 --format='%ci  %s' origin/options-data
mkdir -p "$work/plain" "$work/site/data" "$work/site/options"
git archive origin/options-data | tar -x -C "$work/plain"
cp -r "$work/plain" "$work/site/data/options" && rm -rf "$work/site/data/options/history" # sealed, as the sites serve it
node options/vault.js open "$work/plain" > /dev/null || { echo "the data does not open with VAULT_PASS"; exit 1; }
node options/validate.js "$work/plain" > "$work/validate.txt" 2>&1 || failed+=("data validation")
tail -n 25 "$work/validate.txt"
node -e '
  const i = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), by = {}
  for (const t of Object.values(i.tickers)) by[t.session ?? "none"] = (by[t.session ?? "none"] ?? 0) + 1
  console.log("updatedAt", i.updatedAt, "| tickers by session:", Object.entries(by).sort().reverse().map(([s, n]) => `${s}: ${n}`).join(", "))
' "$work/plain/index.json"

echo "== the page in a browser, on this data"
cp options.html "$work/site/" && cp options/engine.js "$work/site/options/"
ROOT="$work/site" PASS="$VAULT_PASS" node options/check-page.mjs SPY QQQ SPX NDX AAPL NVDA TSLA KO SLV IWM > "$work/page.txt" 2>&1 || failed+=("browser check")
grep -E '^FAIL' "$work/page.txt" | head -30
tail -n 1 "$work/page.txt"

echo "== AzizValue still serves the page"
# its deploy lives on the AzizValue branch, which another session edits: the step that adds the page must still be there
git fetch -q --depth=1 origin +refs/heads/claude/tradingview-analysis-indicator-oc7eqv:refs/remotes/origin/azizvalue \
  && git show origin/azizvalue:.github/workflows/azizvalue.yml | grep -q 'Add the options liquidity page' \
  && echo "the options step is in azizvalue.yml" || { echo "the options step is MISSING from azizvalue.yml"; failed+=("AzizValue deploy step"); }

echo "== deploys (newest first)"
for wf in pages.yml azizvalue.yml; do
  echo "-- $wf"
  gh api "repos/AzezAlbassam/mdt-signal-dashboard/actions/workflows/$wf/runs?per_page=10" \
    --jq '.workflow_runs[] | "\(.created_at) \(.event) \(.head_branch) \(.conclusion // .status)"' || failed+=("reading $wf runs")
done

echo "== result"
if [ ${#failed[@]} -eq 0 ]; then echo "all checks passed"; else printf 'FAILED: %s\n' "${failed[@]}"; exit 1; fi
