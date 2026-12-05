#!/usr/bin/env bash
# Usage: apply-agent-patch.sh PATCH
# Stages the agent's patch in the current git checkout, but only if it changes regular files
# under src/ and app/. Anything else (workflow files, .eas/, any package.json, config,
# dotfiles such as .babelrc.js or .gitattributes, symlinks, executables, submodules) can run code in CI
# or on EAS, or hide changes, before a human looks, so it fails. So does anything GitHub folds
# shut in a PR's diff or that is hard to read there: files other than .ts/.tsx, generated or
# vendored folders, binary content, very long lines, and a new platform file (colors.ios.ts),
# which Metro would pick over the file every reviewer reads. The same goes for any new file that
# takes over an existing module (a new X.ts next to X.tsx or X/index.ts) or that differs from a
# tracked path only in case (on a Mac, where the OTA ships from, one overwrites the other).
# A patch also stays small (GitHub folds a big file diff shut), and added lines stay plain:
# no characters that pass for others (a Cyrillic і reads like an i), no code pushed off screen.
# Exits 0 when the patch is staged, 1 when it is refused, 3 when it is empty.
set -euo pipefail

patch=$1
max_bytes=1000000
max_line=200
# Agent fixes so far: 2 files and under 40 added lines each.
max_files=10
max_added=400
max_added_per_file=200

# Prints the paths that are not allowed. No `grep -q` in a pipe: with pipefail, a long list
# makes the writer die of SIGPIPE once grep stops reading, and the check passes.
refused_paths() {
  grep -vE '^(src|app)/' <<<"$1" || true
  grep -E '(^|/)\.' <<<"$1" || true
  # Babel and other tools read config from a package.json in any folder.
  grep -E '(^|/)package\.json$' <<<"$1" || true
  # The app has only TypeScript under src/ and app/.
  grep -vE '\.tsx?$' <<<"$1" || true
  grep -E '(^|/)(node_modules|__generated__|generated|vendor|dist|build)/' <<<"$1" || true
  # A platform file that main doesn't have yet.
  local path
  while IFS= read -r path; do
    if [[ "$path" =~ \.(ios|android|native|web)\.tsx?$ ]] && ! git cat-file -e "HEAD:$path" 2>/dev/null; then
      echo "$path"
    fi
  done <<<"$1"
  # A new file that Metro would load in place of an existing module, or that matches a tracked
  # path (or another path here) but for case or Unicode normalization.
  # The paths on stdin, not as an argument: Linux caps one argument at 128 KB, and a long list
  # would stop the script with 126 instead of a refusal. HEAD, not the index: this runs again
  # after the patch is staged.
  python3 -I -c '
import os, subprocess, sys, unicodedata

listing = subprocess.run(["git", "ls-tree", "-r", "-z", "--name-only", "HEAD"],
                         check=True, capture_output=True).stdout
tracked = set(listing.decode("utf-8", "replace").split("\0")) - {""}
paths = [p for p in sys.stdin.read().split("\n") if p]


def fold(path):
    return unicodedata.normalize("NFC", path).casefold()


folded_tracked = {fold(p): p for p in tracked}
seen = {}
for path in paths:
    if path in tracked:
        continue
    key = fold(path)
    if key in folded_tracked or key in seen:
        print(path)
        continue
    seen[key] = path
    stem, ext = os.path.splitext(path)
    if ext not in (".ts", ".tsx"):
        continue
    taken = [stem + ".ts", stem + ".tsx", stem + "/index.ts", stem + "/index.tsx"]
    if os.path.basename(stem) == "index":
        folder = os.path.dirname(stem)
        taken += [folder + ".ts", folder + ".tsx"]
    # Folded too: on a Mac, src/Utils/x.ts lands in the same folder as src/utils/x.tsx.
    if any(fold(other) in folded_tracked for other in taken if other != path):
        print(path)
' <<<"$1"
}

if [ ! -s "$patch" ]; then
  echo "The patch is empty."
  exit 3
fi
if [ "$(wc -c < "$patch")" -gt "$max_bytes" ]; then
  echo "::error::The patch is larger than $max_bytes bytes."
  exit 1
fi

# Check the paths in the patch before anything is written.
paths=$(git apply --numstat -z "$patch" | tr '\0' '\n' | awk -F'\t' '(NF==3 || NF==1) && $NF!="" {print $NF}')
refused=$(refused_paths "$paths")
if [ -z "$paths" ] || [ -n "$refused" ]; then
  echo "::error::The patch changes files the check refuses (outside src/ and app/, not .ts/.tsx, dotfiles, generated, new platform files, a new file that takes over a module or matches a path but for case):"
  head -20 <<<"$refused" | sed 's/^/  /'
  exit 1
fi

git apply --index --whitespace=nowarn "$patch"

# Check again what git staged: names (old and new side of every change) and file modes.
staged=$(git diff --cached --name-only --no-renames)
if [ -z "$staged" ] || [ -n "$(refused_paths "$staged")" ]; then
  echo "::error::The staged change touches files the check refuses."
  exit 1
fi
# Small enough to read in full: a large file diff is folded shut ("Load diff") or not shown, and
# a long list of files hides the one that matters. Binary files count as too large ("-").
if ! size_problem=$(git diff --cached --numstat --no-renames | LC_ALL=C awk -F'\t' \
  -v files="$max_files" -v total="$max_added" -v per_file="$max_added_per_file" '
  { n++; if ($1 == "-") { print "a binary file"; bad = 1; exit 1 }
    if ($1 > per_file) { print "over " per_file " added lines in one file"; bad = 1; exit 1 }
    sum += $1 }
  END { if (bad) exit 1
        if (n > files) { print "more than " files " files"; exit 1 }
        if (sum > total) { print "over " total " added lines"; exit 1 } }'); then
  echo "::error::The patch is too large to review: ${size_problem}."
  git reset -q --hard HEAD
  exit 1
fi
# What the staged change adds, read from git's own diff, not the agent's patch text: after each
# file's first @@ line, until the next file, a line that starts with + is added content. Into a
# file, not a pipe: see refused_paths. LC_ALL=C: awk passes every byte through unchanged.
refuse_staged() {
  echo "::error::$1"
  git reset -q --hard HEAD
  exit 1
}
added=$(mktemp)
git diff --cached -U0 --no-color --no-renames --no-ext-diff --no-textconv |
  LC_ALL=C awk '/^diff --git /{ header = 1; next } /^@@/{ header = 0; next } !header && /^\+/' >"$added"
# A NUL anywhere, also past the 8000 bytes git looks at for "binary": awk drops NULs, so count
# them in the whole staged diff as text (-a). No .ts file holds one.
nuls=$(git diff --cached -a -U0 --no-color --no-renames --no-ext-diff --no-textconv | LC_ALL=C tr -dc '\000' | wc -c)
if [ "$nuls" -ne 0 ]; then
  refuse_staged "The patch adds a NUL byte."
fi
# Each added line: valid UTF-8, at most $max_line characters (a longer one is minified or hides
# code off screen), and nothing invisible or that reads differently than it runs: control
# characters, tab among them (a lone CR ends a line for JavaScript, not for git), format characters
# (zero-width, bidi, BOM, soft hyphen, tags), line and paragraph separators (U+2028 ends a //
# comment), combining marks (variation selectors among them), odd spaces and blank-looking
# characters. The repo's own code uses none of them. Also refused: a run of 40 spaces anywhere in
# a line (the repo indents 30 at most), which pushes the rest off screen, and any other character
# above ASCII but punctuation, symbols (emoji among them) and the letters of Latin-1 and Latin
# Extended-A (ü, Ø, ł): a Cyrillic і, a Greek ο, a dotless ı or a Roman numeral Ⅰ reads like an
# ASCII letter. An allow-list, so a script no one thought of is refused too.
if ! problem=$(python3 -I - "$added" "$max_line" <<'PY'
import re, sys, unicodedata

path, max_line = sys.argv[1], int(sys.argv[2])
# Longer than any indent or aligned column in the repo's own code (up to 30).
OFF_SCREEN = re.compile(r' {40,}')
# Latin-1 and Latin Extended-A letters, but the ones that pass for an ASCII letter: dotless ı,
# kra ĸ, long s ſ.
LATIN_LETTERS = {cp for cp in range(0xC0, 0x180) if unicodedata.category(chr(cp)).startswith('L')}
LATIN_LETTERS -= {0x131, 0x138, 0x17F}


def refuse(message):
    print(message)
    sys.exit(1)


# Blank or empty-looking: Hangul fillers, the Braille blank, the object replacement character.
BLANKS = {0x115F, 0x1160, 0x3164, 0xFFA0, 0x2800, 0xFFFC}
# Control, format, separators, private use, surrogates, unassigned, combining marks (they stack
# unseen on the character before) and every space but U+0020.
REFUSED = ('Cc', 'Cf', 'Zl', 'Zp', 'Zs', 'Co', 'Cs', 'Cn', 'Mn', 'Me')
with open(path, 'rb') as f:
    for raw in f:
        try:
            line = raw.rstrip(b'\n').decode('utf-8')[1:]
        except UnicodeDecodeError:
            refuse('The patch adds text that is not UTF-8.')
        if len(line) > max_line:
            refuse(f'The patch adds a line longer than {max_line} characters.')
        if OFF_SCREEN.search(line):
            refuse('The patch adds a long run of spaces.')
        for ch in line:
            cp = ord(ch)
            if ch == ' ':
                continue
            if unicodedata.category(ch) in REFUSED or cp in BLANKS:
                refuse(f'The patch adds a hidden or control character (U+{cp:04X}).')
            if cp > 0x7F and unicodedata.category(ch)[0] not in 'PS' and cp not in LATIN_LETTERS:
                refuse(f'The patch adds a character that can pass for another (U+{cp:04X}).')
            # Some symbols and punctuation are allowed in a name (℮ reads like e, ℘). The middle
            # dot is too, but the app's copy uses it everywhere ("8 shows · 5 artists").
            if cp > 0x7F and cp not in LATIN_LETTERS and cp != 0xB7 and ('_' + ch).isidentifier():
                refuse(f'The patch adds a character that can pass for another (U+{cp:04X}).')
PY
); then
  refuse_staged "${problem:-The check of the added lines failed.}"
fi

# :old_mode new_mode ... Only regular, non-executable files (or a deletion) are allowed.
modes=$(git diff --cached --raw --no-renames | awk '{print $2}' | sort -u)
if [ -n "$(grep -vE '^(100644|000000)$' <<<"$modes" || true)" ]; then
  echo "::error::The patch adds a symlink, an executable or a submodule."
  exit 1
fi
