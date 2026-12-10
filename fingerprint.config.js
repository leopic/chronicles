// The native fingerprint is the runtime version (app.config.js), so a build only gets updates
// with the same value. `extra` carries secrets that EAS fills in per environment; the app reads
// it from the update, so it must not change the fingerprint.
// The Android Maps key under android.config is left out too (fileHookTransform below): it's in
// the EAS preview environment for the APK, and the config is hashed for every platform, so it
// would give iOS updates a runtime version no iPhone build has. A new key needs a new APK anyway.
// sourceSkips replaces the default preset's list, so it repeats that list ('balanced') first.
/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: [
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
    'ExpoConfigExtraSection',
  ],
  fileHookTransform: (source, chunk) => {
    if (source.type !== 'contents' || source.id !== 'expoConfig' || typeof chunk !== 'string') {
      return chunk;
    }
    const config = JSON.parse(chunk);
    if (config.android?.config?.googleMaps) delete config.android.config.googleMaps.apiKey;
    return JSON.stringify(config);
  },
};
