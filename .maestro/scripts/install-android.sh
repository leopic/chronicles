#!/bin/bash
# Installs an APK on the Android emulator in ANDROID_SERIAL and launches it once, so the app's
# database exists for seed-db.sh.
# Usage: ANDROID_SERIAL=emulator-5554 ./install-android.sh <apk>

set -euo pipefail

APK="${1:?usage: install-android.sh <apk>}"
APP_ID="com.leopicado.chronicles"

if [[ "${ANDROID_SERIAL:-}" != emulator-* ]]; then
  echo "Error: set ANDROID_SERIAL to the emulator (see adb devices), e.g. emulator-5554." >&2
  exit 1
fi
export ANDROID_SERIAL

adb install -r "$APK"
adb logcat -c
# am start, not monkey: monkey can fail right after an install.
adb shell am start -W -n "$APP_ID/.MainActivity" >/dev/null
# The file exists before its tables do: wait for the line the app logs once the tables and
# migrations are in (src/database/database.ts), or the seed can find no tables.
# Read into a variable, not piped to grep -q: under pipefail, grep quitting early fails the pipe.
for _ in $(seq 1 "${E2E_WAIT_TRIES:-60}"); do
  log=$(adb logcat -d -s ReactNativeJS:W || true)
  [[ $log == *"Database initialized successfully"* ]] && exit 0
  sleep 2
done
echo "The app never logged 'Database initialized successfully'" >&2
exit 1
