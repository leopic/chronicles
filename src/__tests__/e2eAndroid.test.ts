import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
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

// A cached APK gets this commit's JS (#372). zipalign, keytool and apksigner are stand-ins.
describe('swap-android-bundle.sh', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'swap-bundle-'));
    const tool = (name: string, body: string) =>
      writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    tool('zipalign', `cp "$4" "$5"`);
    tool('keytool', 'true');
    tool('apksigner', 'while [ "$1" != --out ]; do shift; done; cp "$3" "$2"');
    // The cached APK holds an old bundle; the JS dir this commit's bundle and config. Long and
    // repetitive, so zip would deflate the bundle unless told to store it.
    spawnSync('bash', [
      '-c',
      `set -e; cd "${dir}"; mkdir -p old/assets js/assets
       echo old-bundle > old/assets/index.android.bundle
       (cd old && zip -q -0 ../cached.apk assets/index.android.bundle)
       printf 'new-bundle%.0s' {1..500} > js/assets/index.android.bundle
       echo '{"name":"Chronicles"}' > js/assets/app.config`,
    ]);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('puts the new bundle, stored, and the app config into the APK', () => {
    const result = spawnSync(
      'bash',
      [
        join(root, '.github/scripts/swap-android-bundle.sh'),
        join(dir, 'cached.apk'),
        join(dir, 'js'),
        join(dir, 'out.apk'),
        dir,
      ],
      { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' },
    );
    expect(result.status).toBe(0);
    const out = join(dir, 'out.apk');
    const listing = spawnSync('unzip', ['-v', out], { encoding: 'utf8' }).stdout;
    expect(listing).toMatch(/Stored .* assets\/index\.android\.bundle/);
    const file = (name: string) =>
      spawnSync('unzip', ['-p', out, name], { encoding: 'utf8' }).stdout;
    expect(file('assets/index.android.bundle')).toBe('new-bundle'.repeat(500));
    expect(file('assets/app.config')).toBe('{"name":"Chronicles"}\n');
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

  // Like e2e.yml: by hand or from another workflow, never on every PR (a cold run is ~19 min).
  it('runs only on demand', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['workflow_call', 'workflow_dispatch']);
  });

  // Like e2e.yml: the native build is reused by fingerprint, with this commit's JS swapped in.
  describe('native build cache', () => {
    type CacheStep = Step & { if?: string };
    const byName = (name: string) => build.find((s) => s.name === name) as CacheStep;
    const restore = byName('Restore native build');
    const save = byName('Save native build');
    const miss = "steps.apk-cache.outputs.cache-hit != 'true'";

    it('saves and restores the same file under the same key', () => {
      expect(restore.uses).toMatch(/^actions\/cache\/restore@/);
      expect(save.uses).toMatch(/^actions\/cache\/save@/);
      expect(restore.with?.key).toBe('${{ steps.fingerprint.outputs.key }}');
      expect(save.with).toEqual(restore.with);
    });

    // A changed image keeps its name, so only the key can tell the cached APK is out of date.
    it('keys the cache on the native fingerprint and the bundled images', () => {
      const run = byName('Fingerprint native build').run ?? '';
      expect(run).toContain('@expo/fingerprint fingerprint:generate --platform android');
      expect(run).toContain('$RUNNER_TEMP/js/res');
      expect(run).toMatch(/key=.*\$HASH-\$IMAGES/);
      expect(build.indexOf(byName('Bundle JS'))).toBeLessThan(
        build.indexOf(byName('Fingerprint native build')),
      );
    });

    // A hit must run the same JS a miss would: Gradle bundles unminified, then compiles to bytecode.
    it('bundles the JS as Gradle does, into the folder the key and the swap read', () => {
      const bundle = byName('Bundle JS');
      expect(bundle.env?.JS).toBe('${{ runner.temp }}/js');
      expect(bundle.run).toContain('--minify false');
      expect(bundle.run).toContain('--bytecode');
      expect(bundle.run).toContain('--assets-dest "$JS/res"');
      expect(byName('Swap in current JS bundle').run).toContain('"$RUNNER_TEMP/js"');
    });

    it('builds and saves only on a miss, and swaps the JS only on a hit', () => {
      expect(byName('Swap in current JS bundle').if).toBe(
        "steps.apk-cache.outputs.cache-hit == 'true'",
      );
      for (const name of ['Prebuild Android project', 'Build release APK', 'Save native build']) {
        expect(byName(name).if).toBe(miss);
      }
      const java = build.find((s) => s.uses?.startsWith('actions/setup-java@')) as CacheStep;
      expect(java.if).toBeUndefined();
      const upload = build.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
      expect(upload?.with?.path).toBe('e2e-build/app-release.apk');
    });
  });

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
