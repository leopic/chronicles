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
# file, not a pipe: see refused_paths.
refuse_staged() {
  echo "::error::$1"
  git reset -q --hard HEAD
  exit 1
}
added=$(mktemp)
git diff --cached -U0 --no-color --no-renames --no-ext-diff --no-textconv |
  awk '/^diff --git /{ header = 1; next } /^@@/{ header = 0; next } !header && /^\+/' >"$added"
# Binary to git (a NUL in a file's first 8000 bytes): numstat prints - for its line counts.
if [ -n "$(git diff --cached --numstat --no-renames | awk -F'\t' '$1 == "-"')" ]; then
  refuse_staged "The patch has binary content."
fi
# Later NULs: awk drops them, so count them in the whole staged diff as text (-a). No .ts file
# holds one, so a NUL there came with the patch.
if [ "$(git diff --cached -a -U0 --no-color --no-renames --no-ext-diff --no-textconv | tr -dc '\000' | wc -c)" -ne 0 ]; then
  refuse_staged "The patch adds a NUL byte."
fi
# A long line is minified or hides code off screen ('+' plus the line).
if [ -n "$(awk -v max="$max_line" 'length($0) > max + 1' "$added")" ]; then
  refuse_staged "The patch adds a line longer than $max_line characters."
fi
# Zero-width and bidi control characters: text that reads differently than it runs.
if [ -n "$(LC_ALL=C grep -E $'\xe2\x80[\x8b-\x8f\xaa-\xae]|\xe2\x81[\xa6-\xa9]' "$added" || true)" ]; then
  refuse_staged "The patch adds hidden or bidi Unicode characters."
fi

# :old_mode new_mode ... Only regular, non-executable files (or a deletion) are allowed.
modes=$(git diff --cached --raw --no-renames | awk '{print $2}' | sort -u)
if [ -n "$(grep -vE '^(100644|000000)$' <<<"$modes" || true)" ]; then
  echo "::error::The patch adds a symlink, an executable or a submodule."
  exit 1
fi
