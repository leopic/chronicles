#!/bin/bash
# Seeds the app's SQLite database on the iOS simulator with test data.
# Usage: ./seed-db.sh [--clear]
# Set SIMULATOR_UDID to choose the simulator when several are booted.
# With E2E_PLATFORM=android it seeds the Android emulator in ANDROID_SERIAL instead.
#
# --clear: Remove all data (for empty-state tests)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SEED_SQL="$SCRIPT_DIR/../fixtures/seed.sql"
SCHEMA_SQL="$SCRIPT_DIR/../../src/database/schema.ts"
APP_ID="com.leopicado.chronicles"
DB_NAME="setlistfm.db"

CLEAR_SQL='
DELETE FROM songs;
DELETE FROM sets;
DELETE FROM setlists;
DELETE FROM tours;
DELETE FROM venues;
DELETE FROM cities;
DELETE FROM countries;
DELETE FROM artists;
DELETE FROM metadata;
'

# Clears the database file in $1, then seeds it unless --clear was given.
seed_file() {
  if [ "${CLEAR:-}" = 1 ]; then
    echo "Clearing all data..."
    sqlite3 "$1" <<<"$CLEAR_SQL"
    echo "Database cleared."
  else
    echo "Seeding database..."
    # Clear existing data first to ensure clean state
    sqlite3 "$1" <<<"$CLEAR_SQL"
    # Load seed data
    sqlite3 "$1" <"$SEED_SQL"
    echo "Database seeded with test data."
  fi
}

[ "${1:-}" = "--clear" ] && CLEAR=1

if [ "${E2E_PLATFORM:-ios}" = android ]; then
  # Only an emulator: the seed replaces the app's data, and a real phone's is real.
  if [[ "${ANDROID_SERIAL:-}" != emulator-* ]]; then
    echo "Error: set ANDROID_SERIAL to the emulator to seed (see adb devices), e.g. emulator-5554." >&2
    exit 1
  fi
  export ANDROID_SERIAL
  # The app's files are private; root reads them. A google_apis image allows root, a
  # google_apis_playstore one doesn't.
  adb root >/dev/null
  # adbd restarts as root: wait-for-device can still see the old one, so wait for root itself.
  ROOT=""
  for _ in $(seq 1 30); do
    [ "$(adb shell id -u 2>/dev/null | tr -d '\r')" = 0 ] && ROOT=1 && break
    sleep 1
  done
  if [ -z "$ROOT" ]; then
    echo "Error: adbd never ran as root. Is the emulator a google_apis image (not google_apis_playstore)?" >&2
    exit 1
  fi
  adb shell am force-stop "$APP_ID"
  DIR="/data/data/$APP_ID/files/SQLite"
  if ! adb shell test -f "$DIR/$DB_NAME"; then
    echo "Error: Database not found. Is the app installed and has been launched at least once?" >&2
    exit 1
  fi
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  adb pull "$DIR/$DB_NAME" "$WORK/" >/dev/null
  # Recent writes can still be in the -wal file: sqlite3 reads them in when it opens the copy.
  adb pull "$DIR/$DB_NAME-wal" "$WORK/" >/dev/null 2>&1 || true
  seed_file "$WORK/$DB_NAME"
  # sqlite3 wrote the -wal into the file. An old -wal left next to the new file would undo the seed.
  adb shell rm -f "$DIR/$DB_NAME-wal" "$DIR/$DB_NAME-shm"
  adb push "$WORK/$DB_NAME" "$DIR/$DB_NAME" >/dev/null
  # A file pushed as root belongs to root: give it back to the app, with the app's SELinux label.
  adb shell "chown \$(stat -c %u:%g $DIR) $DIR/$DB_NAME && restorecon $DIR/$DB_NAME"
  echo "App stopped. Ready for tests."
  exit 0
fi

# The simulator: $SIMULATOR_UDID, or the one booted simulator with the app.
DEVICE_ID=$("$SCRIPT_DIR/pick-simulator.sh")

# Find the app's SQLite database
DB_PATH=$(find ~/Library/Developer/CoreSimulator/Devices/"$DEVICE_ID" \
  -path "*/SQLite/$DB_NAME" -not -path "*/ExponentExperienceData/*" 2>/dev/null | head -1)

if [ -z "$DB_PATH" ]; then
  echo "Error: Database not found. Is the app installed and has been launched at least once?" >&2
  exit 1
fi

echo "Found database: $DB_PATH"

seed_file "$DB_PATH"

# Force-quit the app so it picks up the new data on next launch
xcrun simctl terminate "$DEVICE_ID" "$APP_ID" 2>/dev/null || true
echo "App terminated. Ready for tests."
