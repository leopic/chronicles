#!/bin/bash
# Installs an APK on the Android emulator in ANDROID_SERIAL and launches it once, so the app's
# database exists for seed-db.sh.
# Usage: ANDROID_SERIAL=emulator-5554 ./install-android.sh <apk>

set -euo pipefail

APP_ID="com.leopicado.chronicles"

if [[ "${ANDROID_SERIAL:-}" != emulator-* ]]; then
  echo "Error: set ANDROID_SERIAL to the emulator (see adb devices), e.g. emulator-5554." >&2
  exit 1
fi
export ANDROID_SERIAL

adb install -r "$1"
# am start, not monkey: monkey can fail right after an install.
adb shell am start -W -n "$APP_ID/.MainActivity" >/dev/null
adb root >/dev/null
adb wait-for-device
for _ in $(seq 1 60); do
  adb shell test -f "/data/data/$APP_ID/files/SQLite/setlistfm.db" && exit 0
  sleep 2
done
echo "App database never appeared" >&2
exit 1
