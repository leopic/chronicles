#!/usr/bin/env bash
# Which platforms can take this release as an OTA update? release.yml asks after it compares the
# native fingerprints with the last release's. An update only reaches a build with the same
# fingerprint, so a platform whose fingerprint changed needs a new build and gets no update.
#
# Prints the eas update --platform value: "all", "ios" or "android", or "none" when both
# changed. A missing or different last fingerprint counts as changed: a release that skips an
# update is safe, one that ships to a build it can't run is not.
# Usage: ota-platform.sh <last ios> <ios> <last android> <android>
set -uo pipefail
[ $# -eq 4 ] || { echo "Usage: ota-platform.sh <last ios> <ios> <last android> <android>" >&2; exit 1; }

same() { [ -n "$1" ] && [ "$1" = "$2" ]; }

if same "$1" "$2" && same "$3" "$4"; then echo all
elif same "$1" "$2"; then echo ios
elif same "$3" "$4"; then echo android
else echo none
fi
