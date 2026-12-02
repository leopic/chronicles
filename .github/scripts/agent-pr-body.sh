#!/usr/bin/env bash
# Builds the body of an agent PR from the agent's text (pr.md, title on line 1) and the issue.
# Usage: agent-pr-body.sh <pr.md> <issue number> <issue body file>
#
# Only this script writes a closing keyword ("Fixes #N"), and only for the issue the run is for:
# the agent's text could otherwise close any other issue on merge. A line of the agent's that
# holds one is dropped. For an issue from the Observe intake it links the error group. Both go
# in a table after the agent's text; an unclosed code fence there is closed first, so it cannot
# swallow the table.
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

text=$({ tail -n +2 "$pr_md" 2>/dev/null || true; } | tr -d '\r' | head -c 20000 |
  { grep -viE "$CLOSING" || true; })

printf '%s\n' "$text"
# An odd number of fence lines leaves a code block open.
fences=$(printf '%s\n' "$text" | { grep -cE '^[[:space:]]*(```|~~~)' || true; })
if [ $((fences % 2)) -eq 1 ]; then printf '```\n'; fi

printf '\n---\n\n'
printf '| **Issue** | Fixes #%s |\n' "$issue"
printf '| --- | --- |\n'
if [ -n "$fingerprint" ]; then
  printf '| **Observe** | [%s](%s/%s) |\n' "$fingerprint" "$OBSERVE_ERRORS" "$fingerprint"
fi
printf '\nAgents did everything up to here. A human reviews before anything ships.\n'
