#!/usr/bin/env bash
# Usage: agent-note.sh NOTE_FILE
# Prints the agent's note (comment.md) for an issue comment that Soundcheck posts. The note is
# the agent's own text, so it must not read like a review or a message from Soundcheck: it goes
# in a code block under a fixed label, where markdown, mentions and links don't render. The
# fence is longer than any run of backticks in the note, so the note can't close it.
# Cut to 4000 bytes, and to whole UTF-8 characters.
set -euo pipefail

# Python, not iconv: macOS iconv prints nothing when the cut lands inside a character. Control
# and format characters go (bidi controls reorder text on screen), and the line and paragraph
# separators, but tab and line breaks.
note=$(python3 -I -c '
import sys, unicodedata
text = open(sys.argv[1], "rb").read(4000).decode("utf-8", "ignore")
print("".join(c for c in text if c in "\t\n" or unicodedata.category(c) not in ("Cc", "Cf", "Zl", "Zp")))
' "$1")
longest=$(grep -o '`*' <<<"$note" | awk '{ if (length($0) > n) n = length($0) } END { print n + 0 }')
fence=$(printf '`%.0s' $(seq 1 $((longest < 3 ? 3 : longest + 1))))

echo "The agent's own note, not a review:"
echo
echo "$fence"
printf '%s\n' "$note"
echo "$fence"
