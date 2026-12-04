module.exports = {
  expo: {
    name: "Chronicles",
    slug: "chronicles",
    owner: "leopic",
    version: "1.0.0",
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
      // The "On this day" and concert count home screen widgets (iOS). The app and the widget share the app group.
      [
        "expo-widgets",
        {
          groupIdentifier: "group.com.leopicado.chronicles",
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
              android: null
            },
            {
              name: "ConcertCount",
              displayName: "Concert Count",
              description: "How many concerts you've seen, all time and this year.",
              ios: {
                supportedFamilies: ["systemSmall", "systemMedium", "systemLarge"],
                initialLayout: "./src/widgets/ConcertCountWidget.tsx"
              },
              android: null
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
