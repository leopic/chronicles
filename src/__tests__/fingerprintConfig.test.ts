import { join } from 'node:path';

// The Android Maps key is in the EAS preview environment for the APK. The config is hashed for
// every platform, so with the key in it iOS updates would get a runtime version no iPhone has.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { fileHookTransform } = require('../../fingerprint.config.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createFingerprintAsync } = require('@expo/fingerprint');

const expoConfig = { type: 'contents', id: 'expoConfig' };
const config = (apiKey?: string) =>
  JSON.stringify({
    android: { config: { googleMaps: { apiKey } }, package: 'com.leopicado.chronicles' },
    name: 'Chronicles',
  });

it('hashes the config the same with or without the Maps key', () => {
  expect(fileHookTransform(expoConfig, config('test-key'), true, 'utf8')).toBe(config());
  expect(fileHookTransform(expoConfig, config(), true, 'utf8')).toBe(config());
});

it('leaves every other source as it is', () => {
  const other = config('test-key');
  expect(fileHookTransform({ type: 'contents', id: 'packageJson:scripts' }, other, true)).toBe(
    other,
  );
  expect(fileHookTransform({ type: 'file', filePath: 'app.json' }, other, true)).toBe(other);
  expect(fileHookTransform(expoConfig, null, true)).toBeNull();
});

// The real config, not a stand-in: if the key moves in app.config.js, this catches it.
it('gives both platforms the same runtime version with or without a Maps key', async () => {
  const root = join(__dirname, '../..');
  const hash = async (platform: 'ios' | 'android', key: string | undefined) => {
    const before = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
    if (key === undefined) delete process.env.GOOGLE_MAPS_ANDROID_API_KEY;
    else process.env.GOOGLE_MAPS_ANDROID_API_KEY = key;
    try {
      return (await createFingerprintAsync(root, { platforms: [platform] })).hash;
    } finally {
      if (before === undefined) delete process.env.GOOGLE_MAPS_ANDROID_API_KEY;
      else process.env.GOOGLE_MAPS_ANDROID_API_KEY = before;
    }
  };
  for (const platform of ['ios', 'android'] as const)
    expect(await hash(platform, 'test-key-one')).toBe(await hash(platform, 'test-key-two'));
}, 120_000);
