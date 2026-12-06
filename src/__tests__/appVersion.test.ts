import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

// Settings shows expo.version. It comes from the release tag through APP_VERSION, because
// main takes no bot commits that could write it into app.config.js.

const root = join(__dirname, '../..');

function versionWith(appVersion: string | undefined): string {
  const saved = process.env.APP_VERSION;
  if (appVersion === undefined) delete process.env.APP_VERSION;
  else process.env.APP_VERSION = appVersion;
  try {
    let version = '';
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      version = require('../../app.config.js').expo.version;
    });
    return version;
  } finally {
    if (saved === undefined) delete process.env.APP_VERSION;
    else process.env.APP_VERSION = saved;
  }
}

it('takes the version from APP_VERSION', () => {
  expect(versionWith('2.0.2')).toBe('2.0.2');
});

it('says 0.0.0 for a build made without a release', () => {
  expect(versionWith(undefined)).toBe('0.0.0');
  expect(versionWith('')).toBe('0.0.0');
});

it('refuses a version iOS would not take', () => {
  expect(() => versionWith('v2.0.2')).toThrow('APP_VERSION must look like 2.0.2');
  expect(() => versionWith('2.0')).toThrow();
});

// Without this skip every release would change the runtime version, and no OTA would reach
// the installed builds.
it('keeps the version out of the native fingerprint', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const config = require('../../fingerprint.config.js') as { sourceSkips: string[] };
  expect(config.sourceSkips).toContain('ExpoConfigVersions');
});

it('ships with the release tag of the commit', () => {
  const shipMain = parse(readFileSync(join(root, '.eas/workflows/ship-main.yml'), 'utf8')) as {
    jobs: { update: { steps: { name?: string; run?: string }[] } };
  };
  const publish = shipMain.jobs.update.steps.find((step) => step.name === 'Publish to preview');
  const run = publish?.run ?? '';
  expect(run).toContain('git describe --tags --exact-match "$COMMIT_SHA"');
  expect(run).toMatch(/APP_VERSION="\$APP_VERSION" EXPO_PUBLIC_COMMIT=\S+ npx -y eas-cli@/);
  // A ship before the release stops instead of publishing 0.0.0.
  expect(run).toMatch(/if \[ -z "\$APP_VERSION" \]; then[\s\S]*?exit 1/);
});
