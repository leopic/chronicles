# Sourced by agent-pr-body.sh and agent-pr-title.sh. Use with grep -iE.
# A closing keyword, maybe in markup and with a colon, before #N, GH-N, owner/repo#N or an issue
# URL. A merged PR or a commit on main that holds one closes that issue.
# shellcheck disable=SC2034
CLOSING='(^|[^[:alnum:]_])(close[sd]?|fix(e[sd])?|resolve[sd]?)[*_~]*:?[*_~]*[[:space:]]*[*_~]*([[:alnum:]_.-]+/[[:alnum:]_.-]+)?(#[0-9]|gh-[0-9]|https?://)'
