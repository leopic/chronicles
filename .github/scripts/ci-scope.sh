#!/usr/bin/env bash
# How much of the app pipeline a change needs (#356). ci.yml runs it on PRs, scripts/verify.sh
# before a push; both act on the same answer. It compares the working tree (untracked files
# too) with where the branch left origin/main, and prints:
#
#   scope=ci     every changed file is under .github/ or .eas/: no app code can change, so CI
#                runs only the tests that read those folders, and no bundle
#   tests=...    with scope=ci: those test files, space-separated
#   scope=app    anything else, or nothing to compare: every check
#
# Any doubt (no origin/main, no changes, a git error) gives scope=app.
set -uo pipefail

app() {
  echo "scope=app"
  exit 0
}

base=$(git merge-base origin/main HEAD 2>/dev/null) || app
changed=$({
  # --no-renames: a file moved from src/ into .github/ lists its old path too.
  git diff --name-only --no-renames "$base" || exit 1
  git ls-files --others --exclude-standard || exit 1
} | sort -u) || app
[ -n "$changed" ] || app

while IFS= read -r file; do
  case $file in
    .github/* | .eas/*) ;;
    *) app ;;
  esac
done <<< "$changed"

# The tests that read the CI folders. Their names come from this checkout's src/ and test/,
# which this change didn't touch.
tests=$(git grep -l -E '\.github|\.eas' -- src/__tests__ test | sort | tr '\n' ' ') || app
tests=${tests% }
[ -n "$tests" ] || app

echo "scope=ci"
echo "tests=$tests"
