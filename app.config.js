// iOS wants up to three numbers in CFBundleShortVersionString; a bad value would only fail
// deep inside the build.
function appVersion(value) {
  if (!value) return "0.0.0";
  if (!/^\d+\.\d+\.\d+$/.test(value)) {
    throw new Error(`APP_VERSION must look like 2.0.2, got "${value}"`);
  }
  return value;
}

module.exports = {
  expo: {
    name: "Chronicles",
    slug: "chronicles",
    owner: "leopic",
    // The release tag of the shipped commit (`v2.0.2` → APP_VERSION=2.0.2), set by the ship
    // commands; main takes no bot commits, so the file can't hold it. 0.0.0 marks a build
    // made without it. fingerprint.config.js skips it, so a new number isn't a native change.
    version: appVersion(process.env.APP_VERSION),
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    scheme: "chronicles",
    platforms: [
      "ios",
      "android"
    ],
    // EAS Update: a build gets the newest update on its channel (eas.json) only when the
    // runtime version matches, and the fingerprint changes with any native change.
    updates: {
      url: "https://u.expo.dev/9906e5cd-8403-4484-8864-346fd65d2475"
    },
    runtimeVersion: {
      policy: "fingerprint"
    },
    experiments: {
      reactCompiler: true,
    },
    splash: {
      image: "./assets/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#0D0D1A"
    },
    ios: {
      // Icon Composer document: light, dark, tinted and clear looks. Made by
      // scripts/app-icon.mjs; the top-level PNG stays for Android.
      icon: "./assets/AppIcon.icon",
      supportsTablet: true,
      bundleIdentifier: "com.leopicado.chronicles"
    },
    android: {
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#0D0D1A"
      },
      package: "com.leopicado.chronicles",
      config: {
        googleMaps: {
          apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY
        }
      }
    },
    plugins: [
      "expo-router",
      "expo-sqlite",
      "expo-image",
      "expo-localization",
      "expo-status-bar",
      "expo-font",
      ["expo-build-properties", { ios: { useHermesV1: true }, android: { useHermesV1: true } }],
      // Android redraws the widgets every hour (they have no timeline). Must come before
      // expo-widgets: mods run last-added first, and it edits the files expo-widgets writes.
      ["./plugins/withWidgetRefresh", { widgets: ["on_this_day", "concert_count"] }],
      // The "On this day" and concert count home screen widgets. On iOS the app and the widget
      // share the app group; on Android they're Glance widgets, one layout for every size
      // (src/widgets/*.android.tsx).
      [
        "expo-widgets",
        {
          groupIdentifier: "group.com.leopicado.chronicles",
          enableAndroid: true,
          widgets: [
            {
              name: "OnThisDay",
              displayName: "On This Day",
              description: "The concert you saw on this day in an earlier year.",
              ios: {
                supportedFamilies: ["systemSmall", "systemMedium"],
                // The artist photo reaches the widget's edges; the layout pads its text.
                contentMarginsDisabled: true,
                initialLayout: "./src/widgets/OnThisDayWidget.tsx"
              },
              // 2×2 at first; any size from there.
              android: {
                minWidth: 110,
                minHeight: 110,
                targetCellWidth: 2,
                targetCellHeight: 2,
                resizeMode: "both",
                initialLayout: "./src/widgets/OnThisDayWidget.android.tsx"
              }
            },
            {
              name: "ConcertCount",
              displayName: "Concert Count",
              description: "How many concerts you've seen, all time and this year.",
              ios: {
                supportedFamilies: ["systemSmall", "systemMedium", "systemLarge"],
                initialLayout: "./src/widgets/ConcertCountWidget.tsx"
              },
              android: {
                minWidth: 110,
                minHeight: 110,
                targetCellWidth: 2,
                targetCellHeight: 2,
                resizeMode: "both",
                initialLayout: "./src/widgets/ConcertCountWidget.android.tsx"
              }
            }
          ]
        }
      ]
    ],
    extra: {
      setlistfmApiKey: process.env.SETLISTFM_API_KEY,
      googleMapsAndroidApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
      eas: {
        projectId: "9906e5cd-8403-4484-8864-346fd65d2475"
      }
    }
  }
};
