#!/usr/bin/env bash
# Runs the checks CI runs on a PR, so a push fails here in under a minute instead of on CI.
# The pre-push hook calls it; run it by hand as `scripts/verify.sh`. Like CI, every check
# runs even after one fails, then a summary lists the failures. workflowPolicy.test.ts keeps
# this list in step with ci.yml and expo-doctor.yml. Not here: Maestro (simulator; see
# CLAUDE.md) and the GitHub-side checks (CodeQL, native fingerprint).
set -u

# Git runs hooks with GIT_DIR and friends set (in a worktree, always). Tests that make their
# own temp repos (agentPatch.test.ts) would then commit to and re-init this one, so clear them;
# git finds the repo from the current folder.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

# CI uses the Node version in .nvmrc. Git hooks start without nvm, so load it here.
nvm_sh="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
if [ -s "$nvm_sh" ]; then
  # shellcheck source=/dev/null
  . "$nvm_sh" && nvm use --silent >/dev/null || echo "verify: nvm could not switch to the .nvmrc Node version" >&2
elif [ "$(node -p 'process.versions.node.split(".")[0]')" != "$(cat .nvmrc)" ]; then
  echo "verify: Node $(node -v) is not the .nvmrc version ($(cat .nvmrc)) that CI uses" >&2
fi

# The checks read the working tree; uncommitted edits are checked but not pushed.
git diff --quiet HEAD || echo "verify: uncommitted changes are checked too, but they are not in the push" >&2

# React Doctor and the Expo Doctor rule diff against origin/main; a stale copy would scan too
# much or too little. Offline, the local copy still works.
git fetch --quiet origin main || echo "verify: could not fetch origin/main, using the local copy" >&2

failed=()
check() {
  local name=$1
  shift
  echo "▶ $name"
  if "$@"; then echo "✔ $name"; else echo "✘ $name"; failed+=("$name"); fi
}

# The same scope as CI on a PR (#356): only .github/ or .eas/ changed → only the tests that read
# them, and no bundle. Anything else runs every check.
scope=app
TESTS=
while IFS='=' read -r key value; do
  case $key in
    scope) scope=$value ;;
    tests) TESTS=$value ;;
  esac
done < <(bash .github/scripts/ci-scope.sh)
[ "$scope" = ci ] && echo "verify: only .github/ or .eas/ changed: the CI tests only, no bundle"

bundle_dir=$(mktemp -d)
report_dir=$(mktemp -d)
trap 'rm -rf "$bundle_dir" "$report_dir"' EXIT

# A push shows only the end of this output, so the test run also goes to a log that stays, one
# per worktree. The Jest report is per run: two pushes at once must not read each other's.
test_log_dir="${TMPDIR:-/tmp}/chronicles-verify/$(basename "$PWD")"
mkdir -p "$test_log_dir"

# retry_crashed yarn test [files]: runs the tests; if Node crashed a Jest worker and nothing else
# failed, runs those files once more with the first two words (scripts/crashed-test-files.mjs
# says why). A failed test still fails the check.
retry_crashed() {
  local report="$report_dir/test.json" log="$test_log_dir/test.log"
  rm -f "$report"
  "$@" --json --outputFile="$report" 2>&1 | tee "$log"
  [ "${PIPESTATUS[0]}" -eq 0 ] && return 0
  local crashed
  if ! crashed=$(node scripts/crashed-test-files.mjs "$report"); then
    echo "verify: full test output in $log" >&2
    return 1
  fi
  echo "verify: Node crashed a Jest worker, not a test; running these files again:" >&2
  echo "$crashed" >&2
  local files=() file
  while IFS= read -r file; do files+=("$file"); done <<<"$crashed"
  "$1" "$2" --runTestsByPath "${files[@]}" 2>&1 | tee -a "$log"
  [ "${PIPESTATUS[0]}" -eq 0 ] || { echo "verify: full test output in $log" >&2; return 1; }
}

check Install yarn install --immutable
check Lint yarn lint
check "Markdown format" npx prettier --check '**/*.md'
if [ "$scope" = ci ]; then
  # shellcheck disable=SC2086 # TESTS is a list of test files.
  check "Test (CI files only)" retry_crashed yarn test $TESTS
else
  check Test retry_crashed yarn test
fi
check Typecheck npx tsc --noEmit
check "React Doctor" yarn react-doctor --scope changed --base origin/main --blocking warning --no-score --no-supply-chain
if [ "$scope" != ci ]; then
  check Bundle npx expo export --platform all --output-dir "$bundle_dir"
fi

# Same paths as expo-doctor.yml: it calls the Expo API, so it runs only for dependency changes.
if ! git diff --quiet origin/main... -- package.json yarn.lock app.config.js; then
  check "Expo Doctor" npx expo-doctor
fi

if [ ${#failed[@]} -gt 0 ]; then
  echo "verify: failed: ${failed[*]}" >&2
  exit 1
fi
echo "verify: all checks passed"
