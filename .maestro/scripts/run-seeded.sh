#!/bin/bash
# Runs Maestro E2E tests with seeded database.
# Usage: ./run-seeded.sh [flow-file]
# With E2E_PLATFORM=android it runs on the Android emulator in ANDROID_SERIAL.
#
# If no flow file given, runs all flows EXCEPT 00-* (empty state flows).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MAESTRO_DIR="$SCRIPT_DIR/.."

if [ "${E2E_PLATFORM:-ios}" = android ]; then
  # seed-db.sh checks that ANDROID_SERIAL names an emulator.
  DEVICE="${ANDROID_SERIAL:-}"
else
  # Seed and test the same simulator ($SIMULATOR_UDID, or the one booted simulator with the app).
  SIMULATOR_UDID=$("$SCRIPT_DIR/pick-simulator.sh")
  export SIMULATOR_UDID
  DEVICE="$SIMULATOR_UDID"
fi

# Seed the database
"$SCRIPT_DIR/seed-db.sh"

# Run flows
if [ $# -gt 0 ]; then
  maestro --device "$DEVICE" test "$@"
else
  maestro --device "$DEVICE" test "$MAESTRO_DIR" --exclude-tags=empty-state
fi
