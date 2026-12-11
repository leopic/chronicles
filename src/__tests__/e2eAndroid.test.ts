import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

// The Maestro flows run on iOS and Android (#372). On Android the scripts seed the app's data
// through adb root, so they must never touch a device that isn't an emulator: a TV can be on the
// same adb.

const root = join(__dirname, '../..');
const maestro = join(root, '.maestro');

describe('Android scripts', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'e2e-android-'));
    // A stand-in adb that only records its calls.
    writeFileSync(join(dir, 'adb'), `#!/bin/sh\necho "$*" >> "${dir}/calls.txt"\n`, {
      mode: 0o755,
    });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(script: string, serial: string | undefined, args: string[] = []) {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      E2E_PLATFORM: 'android',
    };
    delete env.ANDROID_SERIAL;
    if (serial !== undefined) env.ANDROID_SERIAL = serial;
    const result = spawnSync('bash', [join(maestro, 'scripts', script), ...args], {
      env,
      encoding: 'utf8',
    });
    const calls = existsSync(join(dir, 'calls.txt'))
      ? readFileSync(join(dir, 'calls.txt'), 'utf8')
      : '';
    return { status: result.status, stderr: result.stderr, calls };
  }

  it.each([
    ['seed-db.sh', []],
    ['run-seeded.sh', []],
    ['install-android.sh', ['app.apk']],
  ])('%s refuses a device that is not an emulator, before any adb call', (script, args) => {
    for (const serial of ['192.168.0.80:5555', 'R58M123ABC', '', undefined]) {
      const { status, stderr, calls } = run(script, serial, args);
      expect(status).toBe(1);
      expect(stderr).toContain('ANDROID_SERIAL');
      expect(calls).toBe('');
    }
  });
});

describe('Maestro flows', () => {
  const flows = readdirSync(maestro).filter((f) => f.endsWith('.yaml'));

  it('go back through the shared subflow, not the iOS button', () => {
    for (const flow of flows) {
      expect(readFileSync(join(maestro, flow), 'utf8')).not.toContain('BackButton');
    }
  });

  it('run only subflows that exist', () => {
    for (const flow of flows) {
      const targets = readFileSync(join(maestro, flow), 'utf8').match(/runFlow: (\S+\.yaml)/g);
      for (const target of targets ?? []) {
        expect(existsSync(join(maestro, target.replace('runFlow: ', '')))).toBe(true);
      }
    }
  });

  it('go back with the bar button on iOS and the system back on Android', () => {
    // A flow file is a header, `---`, then the steps.
    const [, body] = readFileSync(join(maestro, 'subflows/back.yaml'), 'utf8').split(/^---$/m);
    const steps: { runFlow: { when: { platform: string }; commands: unknown[] } }[] = parse(body);
    const byPlatform = Object.fromEntries(
      steps.map((s) => [s.runFlow.when.platform, s.runFlow.commands]),
    );
    expect(byPlatform).toEqual({ iOS: [{ tapOn: { id: 'BackButton' } }], Android: ['back'] });
  });
});

describe('e2e-android.yml', () => {
  const workflow = parse(readFileSync(join(root, '.github/workflows/e2e-android.yml'), 'utf8'));
  const steps: { uses?: string; with?: Record<string, unknown>; env?: Record<string, string> }[] =
    workflow.jobs.maestro.steps;

  it('runs PR code read-only, with no secrets and no saved token', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(JSON.stringify(workflow)).not.toContain('secrets.');
    const checkout = steps.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with?.['persist-credentials']).toBe(false);
  });

  // The seed needs adb root, which a google_apis_playstore image refuses.
  it('runs the flows on a rootable emulator, as an emulator serial', () => {
    const emulator = steps.find((s) =>
      s.uses?.startsWith('reactivecircus/android-emulator-runner@'),
    );
    expect(emulator?.with?.target).toBe('google_apis');
    expect(emulator?.env).toMatchObject({
      E2E_PLATFORM: 'android',
      ANDROID_SERIAL: 'emulator-5554',
    });
    expect(emulator?.with?.script).toContain('.maestro/scripts/run-seeded.sh');
  });
});
