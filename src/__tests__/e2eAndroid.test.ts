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

  // The database file exists before its tables: the install waits for the app's log line.
  // This stand-in adb logs the line from poll READY_AT on (never when unset), then lots of other
  // lines, like a busy emulator.
  describe('install-android.sh', () => {
    beforeEach(() => {
      writeFileSync(
        join(dir, 'adb'),
        `#!/bin/bash
echo "$*" >> "${dir}/calls.txt"
if [ "$1 $2" = "logcat -d" ]; then
  n=$(( $(cat "${dir}/polls" 2>/dev/null || echo 0) + 1 )); echo $n > "${dir}/polls"
  [ -n "\${READY_AT:-}" ] && [ $n -ge "$READY_AT" ] && echo "W ReactNativeJS: Database initialized successfully"
  for i in $(seq 1 5000); do echo "W ReactNativeJS: noise $i"; done
fi
exit 0
`,
        { mode: 0o755 },
      );
      writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    });

    function install(readyAt?: number) {
      const result = spawnSync('bash', [join(maestro, 'scripts/install-android.sh'), 'app.apk'], {
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          ANDROID_SERIAL: 'emulator-5554',
          E2E_WAIT_TRIES: '5',
          ...(readyAt ? { READY_AT: String(readyAt) } : {}),
        },
        encoding: 'utf8',
      });
      const polls = existsSync(join(dir, 'polls')) ? readFileSync(join(dir, 'polls'), 'utf8') : '0';
      return { status: result.status, stderr: result.stderr, polls: Number(polls) };
    }

    it('waits until the app logs that its tables are in', () => {
      expect(install(3)).toMatchObject({ status: 0, polls: 3 });
    });

    it('fails when the app never logs it', () => {
      const { status, stderr, polls } = install();
      expect(status).toBe(1);
      expect(polls).toBe(5);
      expect(stderr).toContain('Database initialized successfully');
    });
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
  type Step = {
    name?: string;
    uses?: string;
    run?: string;
    with?: Record<string, unknown>;
    env?: Record<string, string>;
  };
  const workflow = parse(readFileSync(join(root, '.github/workflows/e2e-android.yml'), 'utf8'));
  const build: Step[] = workflow.jobs.build.steps;
  const steps: Step[] = workflow.jobs.maestro.steps;

  it('runs PR code read-only, with no secrets and no saved token', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(JSON.stringify(workflow)).not.toContain('secrets.');
    for (const job of [build, steps]) {
      const checkout = job.find((s) => s.uses?.startsWith('actions/checkout@'));
      expect(checkout?.with?.['persist-credentials']).toBe(false);
    }
  });

  // A re-run of the test job alone reuses the APK, so a flaky run costs minutes, not a build.
  it('runs the flows on a fresh runner, with the APK the build job made', () => {
    expect(workflow.jobs.maestro.needs).toBe('build');
    const upload = build.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    const download = steps.find((s) => s.uses?.startsWith('actions/download-artifact@'));
    expect(upload?.with?.name).toBe('chronicles-apk');
    expect(download?.with?.name).toBe('chronicles-apk');
    expect(build.some((s) => s.run?.includes('assembleRelease'))).toBe(true);
  });

  it('installs nothing from the project in the test job', () => {
    const runs = steps.map((s) => s.run ?? '').join('\n');
    expect(runs).not.toMatch(/\b(yarn|npm|npx|pnpm|gradlew)\b/);
    const checkout = steps.find((s) => s.uses?.startsWith('actions/checkout@'));
    expect(checkout?.with?.['sparse-checkout']).toBe('.maestro');
  });

  // The seed needs adb root, which a google_apis_playstore image refuses.
  it('runs the flows on a rootable emulator, as an emulator serial', () => {
    const start = steps.find((s) => s.name === 'Start emulator');
    expect(start?.env?.IMAGE).toMatch(/;google_apis;/);
    const flows = steps.find((s) => s.name === 'Run seeded flows');
    expect(flows?.env).toMatchObject({ E2E_PLATFORM: 'android', ANDROID_SERIAL: 'emulator-5554' });
    expect(flows?.run).toContain('.maestro/scripts/run-seeded.sh');
  });

  // The repo allows only GitHub's own actions (and two named ones): any other fails the run
  // before it starts.
  it('uses only GitHub-owned actions', () => {
    for (const step of [...build, ...steps]) {
      if (step.uses) expect(step.uses).toMatch(/^actions\//);
    }
  });
});
