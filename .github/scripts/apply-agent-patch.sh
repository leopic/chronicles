#!/usr/bin/env bash
# Usage: apply-agent-patch.sh PATCH
# Stages the agent's patch in the current git checkout, but only if it changes regular files
# under src/ and app/. Anything else (workflow files, .eas/, any package.json, config,
# dotfiles such as .babelrc.js or .gitattributes, symlinks, executables, submodules) can run code in CI
# or on EAS, or hide changes, before a human looks, so it fails. So does anything GitHub folds
# shut in a PR's diff or that is hard to read there: files other than .ts/.tsx, generated or
# vendored folders, binary content, very long lines, and a new platform file (colors.ios.ts),
# which Metro would pick over the file every reviewer reads.
# Exits 0 when the patch is staged, 1 when it is refused, 3 when it is empty.
set -euo pipefail

patch=$1
max_bytes=1000000
max_line=500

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
  echo "::error::The patch changes files the check refuses (outside src/ and app/, not .ts/.tsx, dotfiles, generated, new platform files):"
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
# characters but tab (a lone CR ends a line for JavaScript, not for git), format characters
# (zero-width, bidi, BOM, soft hyphen, tags), line and paragraph separators (U+2028 ends a //
# comment), combining marks (variation selectors among them), odd spaces and blank-looking
# characters. The repo's own code uses none of them.
if ! problem=$(python3 -I - "$added" "$max_line" <<'PY'
import sys, unicodedata

path, max_line = sys.argv[1], int(sys.argv[2])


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
        for ch in line:
            cp = ord(ch)
            if ch in ('\t', ' '):
                continue
            if unicodedata.category(ch) in REFUSED or cp in BLANKS:
                refuse(f'The patch adds a hidden or control character (U+{cp:04X}).')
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
