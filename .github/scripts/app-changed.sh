#!/usr/bin/env bash
# Does <from>..<to> change anything that goes into the app? release.yml asks before it makes a
# release, so a change to CI, docs, tests or scripts alone makes no version and no OTA (the same
# app again). Its commits show up in the next real release's notes.
#
# Prints "none" when every changed file is on the list below, else "app". Anything not on the
# list counts as app, and so does a git error: an extra release is cheap, a missed one is not.
# A native change makes a release anyway (release.yml checks the fingerprint first).
# Usage: app-changed.sh <from> <to>
set -uo pipefail
[ $# -eq 2 ] || { echo app; exit 0; }

# --no-renames: a file moved out of src/ lists its old path too.
changed=$(git diff --name-only --no-renames "$1" "$2") || { echo app; exit 0; }

while IFS= read -r file; do
  case $file in
    '') ;;
    .github/* | .eas/* | .maestro/* | scripts/* | src/__tests__/* | test/* | *.md) ;;
    *) echo app; exit 0 ;;
  esac
done <<< "$changed"
echo none
