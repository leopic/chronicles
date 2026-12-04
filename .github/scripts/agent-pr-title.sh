#!/usr/bin/env bash
# Prints the title of an agent PR: line 1 of the agent's pr.md, if it is a one-line conventional
# commit in plain characters with no closing keyword; else a fixed title for the issue. The title
# becomes the squash commit's subject, and a closing keyword there closes an issue on merge.
# Usage: agent-pr-title.sh <pr.md> <issue number>
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/closing-keyword.sh"

pr_md=$1
issue=$2
if ! [[ "$issue" =~ ^[0-9]+$ ]]; then
  echo "Not an issue number: $issue" >&2
  exit 2
fi

title=$({ head -n 1 "$pr_md" 2>/dev/null || true; } | tr -d '\r' | cut -c 1-120)
# No '#', '@' or ':' after the type: nothing that links, mentions or closes.
if printf '%s' "$title" | grep -qE "^(fix|test|refactor|perf)(\([a-z0-9-]+\))?: [][A-Za-z0-9 ,.'\"()/_\`=?!<>+*&%-]+$" &&
  ! printf '%s' "$title" | grep -qiE "$CLOSING"; then
  printf '%s\n' "$title"
else
  printf 'fix: agent fix for #%s\n' "$issue"
fi
