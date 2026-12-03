#!/usr/bin/env bash
# Builds the body of an agent PR from the agent's text (pr.md, title on line 1) and the issue.
# Usage: agent-pr-body.sh <pr.md> <issue number> <issue body file>
#
# Only this script writes a closing keyword ("Fixes #N"), and only for the issue the run is for:
# the agent's text could otherwise close any other issue on merge. A line of the agent's that
# holds one is dropped. For an issue from the Observe intake it links the error group. Both go
# in a list after the agent's text. Broken markdown there (an open code fence or HTML comment)
# can hide the list on the PR page; that only looks wrong: the issue still closes on merge
# (agent-close-issue.yml), and no other issue can.
set -euo pipefail

pr_md=$1
issue=$2
issue_body=$3

if ! [[ "$issue" =~ ^[0-9]+$ ]]; then
  echo "Not an issue number: $issue" >&2
  exit 2
fi

# The group's page in the Observe dashboard; observe-issue.mjs links the same one.
OBSERVE_ERRORS='https://expo.dev/accounts/leopic/projects/chronicles/observe/errors'

# A closing keyword, maybe in markup and with a colon, before #N, owner/repo#N or an issue URL.
CLOSING='(^|[^[:alnum:]_])(close[sd]?|fix(e[sd])?|resolve[sd]?)[*_~]*:?[*_~]*[[:space:]]*[*_~]*([[:alnum:]_.-]+/[[:alnum:]_.-]+)?(#[0-9]|https?://)'

# The fingerprint of an intake issue, checked as the intake checks it.
fingerprint=$({ tr -d '\r' <"$issue_body" 2>/dev/null || true; } |
  sed -nE 's/^\*\*Observe group:\*\* `([A-Za-z0-9_-]{8,128})`$/\1/p' | head -n 1)

# GitHub shows each line break of a PR body, so a paragraph or list item wrapped at 100
# characters (as the repo's Markdown is) reads broken. Joins each back into one line: a line
# continues the one before unless it is blank, a heading, a rule, a list item, a quote, a table
# row or in a code fence. The closing-keyword filter runs before (a line of its own is dropped
# alone) and after (a keyword wrapped across two lines drops its paragraph).
unwrap() {
  awk '
    function flush() { if (buf != "") print buf; buf = "" }
    /^[[:space:]]*(```|~~~)/ { flush(); print; fence = !fence; next }
    fence { print; next }
    /^[[:space:]]*$/ { flush(); print; next }
    /^[[:space:]]*(#+[[:space:]]|>|\|)/ { flush(); print; next }
    /^[[:space:]]*#+[[:space:]]*$/ { flush(); print; next }
    /^[[:space:]]*(---+|===+|\*\*\*+)[[:space:]]*$/ { flush(); print; next }
    /^[[:space:]]*([-*+]|[0-9]+[.)])[[:space:]]/ { flush(); buf = $0; next }
    { line = $0; sub(/^[[:space:]]+/, "", line); buf = (buf == "") ? line : buf " " line }
    END { flush() }'
}

text=$({ tail -n +2 "$pr_md" 2>/dev/null || true; } | tr -d '\r' | head -c 20000 |
  { grep -viE "$CLOSING" || true; } | unwrap | { grep -viE "$CLOSING" || true; })

printf '%s\n' "$text"

printf '\n### Details\n\n'
printf -- '- **Issue**: fixes #%s\n' "$issue"
if [ -n "$fingerprint" ]; then
  printf -- '- **Observe**: [%s](%s/%s)\n' "$fingerprint" "$OBSERVE_ERRORS" "$fingerprint"
fi
printf '\n---\n\nBots did everything up to here, time to poke the human.\n'
