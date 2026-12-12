#!/usr/bin/env bash
# Puts this commit's JS bundle and app config into a cached release APK, so a cached native build
# runs current JS, as e2e.yml does for the iOS app. Run from the project root.
#   swap-android-bundle.sh <cached.apk> <out.apk> <build-tools dir>
# Exit 3: the bundle needs an image the APK lacks. Android compiles images into the APK's
# resources, so only a full build adds one.
set -euo pipefail

APK="${1:?usage: swap-android-bundle.sh <cached.apk> <out.apk> <build-tools dir>}"
OUT="${2:?usage: swap-android-bundle.sh <cached.apk> <out.apk> <build-tools dir>}"
BUILD_TOOLS="${3:?usage: swap-android-bundle.sh <cached.apk> <out.apk> <build-tools dir>}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/assets" "$work/res"

ENTRY=$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" android absolute | tail -n 1)
npx expo export:embed \
  --platform android \
  --dev false \
  --entry-file "$ENTRY" \
  --bundle-output "$work/assets/index.android.bundle" \
  --assets-dest "$work/res" \
  --bytecode
# The config expo-constants embeds: its `extra` is not in the fingerprint (fingerprint.config.js).
node node_modules/expo-constants/scripts/getAppConfig.js "$PWD" "$work/assets" android false production

# Each image or font the bundle loads is a drawable or raw resource named after its file.
have=$("$BUILD_TOOLS/aapt2" dump resources "$APK" | sed -nE 's#.* (drawable|raw)/([^ ]+).*#\2#p' | sort -u)
need=$(find "$work/res" -type f | sed -E 's#.*/##; s#\.[^.]+$##' | sort -u)
missing=$(comm -13 <(printf '%s\n' "$have") <(printf '%s\n' "$need"))
if [ -n "$missing" ]; then
  echo "The bundle needs resources the cached APK lacks; a full build is needed:" >&2
  printf '  %s\n' $missing >&2
  exit 3
fi

cp "$APK" "$work/swapped.apk"
# Stored, not deflated, as the build stores it: React Native maps the bundle straight from the APK.
(cd "$work" && zip -q -0 swapped.apk assets/index.android.bundle && zip -q swapped.apk assets/app.config)
"$BUILD_TOOLS/zipalign" -p -f 4 "$work/swapped.apk" "$work/aligned.apk"
# A fresh key each run: the emulator installs the APK new, so no key has to match an older one.
keytool -genkeypair -keystore "$work/e2e.keystore" -storepass e2e-only -keypass e2e-only \
  -alias e2e -keyalg RSA -keysize 2048 -validity 1 -dname CN=e2e -noprompt 2>/dev/null
"$BUILD_TOOLS/apksigner" sign --ks "$work/e2e.keystore" --ks-pass pass:e2e-only \
  --out "$OUT" "$work/aligned.apk"
echo "Swapped this commit's bundle into the cached APK."
