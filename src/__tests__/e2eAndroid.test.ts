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

// A cached APK gets this commit's JS (#372). The Expo and Android tools are stand-ins: npx writes
// a bundle and one image, aapt2 lists the APK's images from HAVE, signing copies the file.
describe('swap-android-bundle.sh', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'swap-bundle-'));
    const tool = (name: string, body: string) =>
      writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    tool(
      'npx',
      `while [ $# -gt 0 ]; do case "$1" in --bundle-output) b=$2;; --assets-dest) a=$2;; esac; shift; done
# Long and repetitive, so zip would deflate it unless told to store it.
printf 'new-bundle%.0s' {1..500} > "$b"; mkdir -p "$a/drawable-mdpi"; echo png > "$a/drawable-mdpi/src_assets_logo.png"`,
    );
    tool(
      'node',
      `if [ "$1" = -e ]; then echo /app/index.ts; else echo '{"name":"Chronicles"}' > "$3/app.config"; fi`,
    );
    tool('aapt2', `for r in $HAVE; do echo "    resource 0x7f08 drawable/$r"; done`);
    tool('zipalign', `cp "$4" "$5"`);
    tool('keytool', 'true');
    tool('apksigner', 'while [ "$1" != --out ]; do shift; done; cp "$3" "$2"');
    // The cached APK: an old bundle.
    spawnSync('bash', [
      '-c',
      `mkdir -p "${dir}/old/assets" && echo old-bundle > "${dir}/old/assets/index.android.bundle" && cd "${dir}/old" && zip -q -0 ../cached.apk assets/index.android.bundle`,
    ]);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function swap(have: string) {
    return spawnSync(
      'bash',
      [
        join(root, '.github/scripts/swap-android-bundle.sh'),
        join(dir, 'cached.apk'),
        join(dir, 'out.apk'),
        dir,
      ],
      { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, HAVE: have }, encoding: 'utf8' },
    );
  }

  it('puts the new bundle, stored, and the app config into the APK', () => {
    const result = swap('src_assets_logo other_image');
    expect(result.status).toBe(0);
    const listing = spawnSync('unzip', ['-v', join(dir, 'out.apk')], { encoding: 'utf8' }).stdout;
    expect(listing).toMatch(/Stored .* assets\/index\.android\.bundle/);
    expect(listing).toContain('assets/app.config');
    const bundle = spawnSync('unzip', ['-p', join(dir, 'out.apk'), 'assets/index.android.bundle'], {
      encoding: 'utf8',
    }).stdout;
    expect(bundle).toBe('new-bundle'.repeat(500));
  });

  it('exits 3, and writes nothing, when the bundle needs an image the APK lacks', () => {
    const result = swap('other_image');
    expect(result.status).toBe(3);
    expect(result.stderr).toContain('src_assets_logo');
    expect(existsSync(join(dir, 'out.apk'))).toBe(false);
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
  it('builds the APK only on a cache miss, or for a new image', () => {
    const byName = (name: string) => build.find((s) => s.name === name) as Step & { if?: string };
    const restore = build.find((s) => s.uses?.startsWith('actions/cache/restore@'));
    expect(restore?.with?.key).toBe('${{ steps.fingerprint.outputs.key }}');
    expect(byName('Swap in current JS bundle').if).toBe(
      "steps.apk-cache.outputs.cache-hit == 'true'",
    );
    for (const name of ['Prebuild Android project', 'Build release APK']) {
      expect(byName(name).if).toBe(
        "steps.apk-cache.outputs.cache-hit != 'true' || steps.swap.outputs.build == 'true'",
      );
    }
    const upload = build.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.with?.path).toBe('e2e-build/app-release.apk');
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
