#!/usr/bin/env bash
# Puts this commit's JS bundle and app config into a cached release APK, so a cached native build
# runs current JS, as e2e.yml does for the iOS app.
#   swap-android-bundle.sh <cached.apk> <js dir> <out.apk> <build-tools dir>
# <js dir> holds assets/index.android.bundle and assets/app.config. Images are compiled into the
# APK's resources and can't be swapped: the workflow keys the cache on them instead.
set -euo pipefail

usage="usage: swap-android-bundle.sh <cached.apk> <js dir> <out.apk> <build-tools dir>"
APK="${1:?$usage}"
JS="${2:?$usage}"
OUT="${3:?$usage}"
BUILD_TOOLS="${4:?$usage}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/assets"
cp "$JS/assets/index.android.bundle" "$JS/assets/app.config" "$work/assets/"

cp "$APK" "$work/swapped.apk"
# Stored, not deflated, as the build stores it: React Native maps the bundle straight from the APK.
(cd "$work" && zip -q -0 swapped.apk assets/index.android.bundle && zip -q swapped.apk assets/app.config)
"$BUILD_TOOLS/zipalign" -p -f 4 "$work/swapped.apk" "$work/aligned.apk"
# A fresh key each run: the emulator installs the APK new, so no key has to match an older one.
keytool -genkeypair -keystore "$work/e2e.keystore" -storepass e2e-only -keypass e2e-only \
  -alias e2e -keyalg RSA -keysize 2048 -validity 1 -dname CN=e2e -noprompt
"$BUILD_TOOLS/apksigner" sign --ks "$work/e2e.keystore" --ks-pass pass:e2e-only \
  --out "$OUT" "$work/aligned.apk"
echo "Swapped this commit's bundle into the cached APK."
