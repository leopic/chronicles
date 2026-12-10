import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

// The release version rules (release.yml): iOS or Android fingerprint → major, feat → minor, the
// rest → patch.
const SCRIPT = join(__dirname, '../../.github/scripts/next-version.mjs');

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'next-version-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);

// iOS fingerprints as given; Android ones default to unchanged (C → C).
function next(
  last: string,
  lastIos: string,
  ios: string,
  subjects: string[],
  [lastAndroid, android] = [C, C],
) {
  const file = join(dir, 'subjects.txt');
  writeFileSync(file, subjects.join('\n') + '\n');
  return spawnSync('node', [SCRIPT, last, lastIos, ios, lastAndroid, android, file], {
    encoding: 'utf8',
  });
}

const version = (...args: Parameters<typeof next>) => next(...args).stdout.trim();

it('makes a patch for fixes, docs and everything else', () => {
  expect(version('v1.2.3', A, A, ['fix(venues): x (#1)'])).toBe('1.2.4');
  expect(version('v1.2.3', A, A, ['docs: x', 'ci: y', 'chore(deps): z'])).toBe('1.2.4');
});

it('makes a minor for a feature, and resets the patch', () => {
  expect(version('v1.2.3', A, A, ['fix: x', 'feat(artists): y (#2)'])).toBe('1.3.0');
  expect(version('v1.2.3', A, A, ['feat: y'])).toBe('1.3.0');
});

it('does not take a word that only starts with feat for a feature', () => {
  expect(version('v1.2.3', A, A, ['feature flags: x', 'fix: feat: y'])).toBe('1.2.4');
});

it('makes a major when the iOS native fingerprint changed, whatever the commits', () => {
  expect(version('v1.2.3', A, B, ['fix: x'])).toBe('2.0.0');
  expect(version('v1.2.3', A, B, ['feat: x'])).toBe('2.0.0');
});

it('makes a major when only the Android native fingerprint changed', () => {
  expect(version('v1.2.3', A, A, ['fix: x'], [C, B])).toBe('2.0.0');
  expect(version('v1.2.3', A, A, ['feat: x'], [C, B])).toBe('2.0.0');
});

it('fails without a fingerprint, rather than guess', () => {
  const cases: [Parameters<typeof next>, string][] = [
    [['v1.2.3', '', B, ['fix: x']], 'Not an iOS fingerprint (last release)'],
    [['v1.2.3', A, '', ['fix: x']], 'Not an iOS fingerprint: '],
    // A release made before Android counted has no Android line.
    [['v1.2.3', A, A, ['fix: x'], ['', C]], 'Add a "<!-- fingerprint-android: <hash> -->" line'],
    [['v1.2.3', A, A, ['fix: x'], [C, '']], 'Not an Android fingerprint: '],
  ];
  for (const [args, message] of cases) {
    const result = next(...args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
  }
});

it('fails on a last version it can not read', () => {
  for (const last of ['latest', '1.2.3', 'v2.0.0-rc1']) {
    const result = next(last, A, A, ['fix: x']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Not a version');
  }
});

// The release workflow's write token must never sit next to project code (an install runs
// every dependency's scripts).
describe('release.yml', () => {
  type Job = {
    permissions?: Record<string, string>;
    environment?: string;
    if?: string;
    needs?: string;
    outputs?: Record<string, string>;
    'timeout-minutes'?: number;
    steps: {
      name?: string;
      uses?: string;
      run?: string;
      with?: object;
      env?: Record<string, string>;
    }[];
  };
  const workflow = parse(
    readFileSync(join(__dirname, '../../.github/workflows/release.yml'), 'utf8'),
  ) as { permissions: unknown; on: object; jobs: Record<string, Job> };

  it('runs only when main.yml calls it, with no default permissions', () => {
    expect(workflow.on).toEqual({ workflow_call: null });
    expect(workflow.permissions).toEqual({});
  });

  // main.yml calls it after green checks; the gate keeps any other caller from releasing.
  it('releases only on a push to main, at the pushed commit', () => {
    expect(workflow.jobs.fingerprint.if).toBe(
      "github.event_name == 'push' && github.ref == 'refs/heads/main'",
    );
    expect(workflow.jobs.release.needs).toBe('fingerprint');
    const checkouts = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/checkout@')),
    );
    for (const step of checkouts) expect(step.with).toMatchObject({ ref: '${{ github.sha }}' });
    const shas = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.flatMap((s) => (s.env?.HEAD_SHA ? [s.env.HEAD_SHA] : [])),
    );
    expect(shas).toEqual(['${{ github.sha }}', '${{ github.sha }}']);
    // The old trigger's fields would be empty now.
    expect(JSON.stringify(workflow)).not.toContain('workflow_run');
    // Still only commits on main get a tag.
    const create = workflow.jobs.release.steps.find((s) => s.run?.includes('gh release create'));
    expect(create?.run).toContain('git merge-base --is-ancestor "$HEAD_SHA" origin/main');
    // Only a change that reaches the app makes a release: same fingerprint and nothing but CI,
    // docs, tests or scripts stops before the version is worked out and before any output, so
    // the OTA job skips too.
    const run = create?.run ?? '';
    const skip = run.indexOf('bash .github/scripts/app-changed.sh "$last" "$HEAD_SHA"');
    expect(skip).toBeGreaterThan(-1);
    expect(run.slice(run.lastIndexOf('if [', skip), skip)).toContain('[ "$platform" = all ]');
    // all only when both fingerprints match the last release's.
    expect(run).toMatch(
      /platform=\$\(bash \.github\/scripts\/ota-platform\.sh \\\n\s+"\$last_ios" "\$IOS_FINGERPRINT" "\$last_android" "\$ANDROID_FINGERPRINT"\)/,
    );
    const skipBlock = run.slice(skip, run.indexOf('fi', skip));
    // Exactly "= none": a flipped check (!=) would skip the real app changes.
    expect(skipBlock).toContain('"$HEAD_SHA")" = none ]; then');
    expect(skipBlock).not.toContain('!=');
    expect(skipBlock).toMatch(/then[\s\S]*exit 0/);
    expect(skip).toBeLessThan(run.indexOf('next-version.mjs'));
    expect(skip).toBeLessThan(run.indexOf('>> "$GITHUB_OUTPUT"'));
  });

  it('gives no job a write token of its own', () => {
    for (const job of Object.values(workflow.jobs))
      expect(job.permissions).toEqual({ contents: 'read' });
  });

  it('writes only as Chronicles Encore, from the main-only environment, with no install', () => {
    const release = workflow.jobs.release;
    expect(release.environment).toBe('release');
    expect(release.steps[0]).toMatchObject({
      uses: expect.stringMatching(/^actions\/create-github-app-token@[0-9a-f]{40}$/),
      with: {
        'client-id': '${{ vars.RELEASE_APP_CLIENT_ID }}',
        'private-key': '${{ secrets.RELEASE_APP_PRIVATE_KEY }}',
        'permission-contents': 'write',
      },
    });
    expect(JSON.stringify(release)).not.toContain('github.token');
    const runs = release.steps.map((s) => s.run ?? '').join('\n');
    expect(runs).not.toMatch(/\b(yarn|npm|npx|pnpm)\b/);
    // Only checkout and the token action: no third-party code next to the token.
    expect(release.steps.flatMap((s) => (s.uses ? [s.uses.split('@')[0]] : []))).toEqual([
      'actions/create-github-app-token',
      'actions/checkout',
    ]);
    // The key reaches no other job.
    expect(JSON.stringify(workflow.jobs.fingerprint)).not.toContain('RELEASE_APP');
    expect(JSON.stringify(workflow.jobs.ota)).not.toContain('RELEASE_APP');
  });

  // A merge ships by itself, but only what the installed builds can run.
  describe('OTA job', () => {
    const ota = workflow.jobs.ota;
    const publish = ota.steps.find((s) => s.name === 'Publish to preview');
    const run = publish?.run ?? '';

    it('ships a new release only to the platforms with no native change', () => {
      expect(ota.needs).toBe('release');
      expect(ota.if).toBe(
        "needs.release.outputs.version != '' && needs.release.outputs.platform != 'none'",
      );
      expect(workflow.jobs.release.outputs).toEqual({
        version: '${{ steps.create.outputs.version }}',
        platform: '${{ steps.create.outputs.platform }}',
      });
      expect(workflow.jobs.fingerprint.outputs).toEqual({
        ios: '${{ steps.fingerprint.outputs.ios }}',
        android: '${{ steps.fingerprint.outputs.android }}',
      });
      const fingerprint = workflow.jobs.fingerprint.steps.find((s) => s.name === 'Fingerprint');
      expect(fingerprint?.run).toContain('for platform in ios android; do');
      expect(fingerprint?.run).toContain('fingerprint:generate --platform "$platform"');
      const create = workflow.jobs.release.steps.find((s) => s.run?.includes('gh release create'));
      expect(create?.env).toMatchObject({
        IOS_FINGERPRINT: '${{ needs.fingerprint.outputs.ios }}',
        ANDROID_FINGERPRINT: '${{ needs.fingerprint.outputs.android }}',
      });
      expect(create?.run).toContain('echo "platform=$platform"');
      // Both fingerprints go into the notes, for the next release to compare with.
      expect(create?.run).toContain('echo "<!-- fingerprint: $IOS_FINGERPRINT -->"');
      expect(create?.run).toContain('echo "<!-- fingerprint-android: $ANDROID_FINGERPRINT -->"');
      // The header names the platform that needs a new build: ota-platform.sh prints the other.
      const header = (platform: string) =>
        new RegExp(`\\n\\s*${platform}\\) echo "\\*\\*([^*]+):\\*\\*`).exec(create?.run ?? '')?.[1];
      expect(header('ios')).toBe('Android native change');
      expect(header('android')).toBe('iOS native change');
      expect(header('none')).toBe('Native change (iOS and Android)');
      expect(create?.run).toContain('[ "$platform" = all ] || echo');
      expect(create?.run).toContain(
        "sed -n 's/^<!-- fingerprint-android: \\([0-9a-f]\\{40\\}\\) -->$/\\1/p'",
      );
      expect(publish?.env?.PLATFORM).toBe('${{ needs.release.outputs.platform }}');
      expect(run).toContain('--platform "$PLATFORM"');
      expect(run).toContain('[[ "$PLATFORM" =~ ^(all|ios|android)$ ]]');
      // The outputs come after the release, so a failed create ships nothing.
      expect(create?.run?.indexOf('>> "$GITHUB_OUTPUT"')).toBeGreaterThan(
        create?.run?.indexOf('gh release create') ?? Infinity,
      );
    });

    it('holds the Expo token only in the publish step, from the main-only environment', () => {
      expect(ota.environment).toBe('ota');
      expect(publish?.env?.EXPO_TOKEN).toBe('${{ secrets.EXPO_TOKEN }}');
      const elsewhere = { ...ota, steps: ota.steps.filter((s) => s !== publish) };
      expect(JSON.stringify(elsewhere)).not.toContain('EXPO_TOKEN');
      expect(JSON.stringify(workflow.jobs.release)).not.toContain('EXPO_TOKEN');
      expect(JSON.stringify(workflow.jobs.fingerprint)).not.toContain('EXPO_TOKEN');
    });

    it('publishes like ship-main.yml: same eas-cli, key check, version and commit', () => {
      const shipMain = readFileSync(join(__dirname, '../../.eas/workflows/ship-main.yml'), 'utf8');
      const pin = /eas-cli@(\d+\.\d+\.\d+)/.exec(shipMain)?.[1];
      expect(pin).toBeDefined();
      expect(run.match(/eas-cli@[^\s]+/g)).toEqual([`eas-cli@${pin}`, `eas-cli@${pin}`]);
      expect(publish?.env?.VERSION).toBe('${{ needs.release.outputs.version }}');
      expect(run).toContain("grep -qE '^SETLISTFM_API_KEY=.+'");
      const keyCheck = run.indexOf('SETLISTFM_API_KEY=.+');
      const update = run.search(
        /APP_VERSION="\$APP_VERSION" EXPO_PUBLIC_COMMIT=\S+ npx -y eas-cli@\S+ update/,
      );
      expect(update).toBeGreaterThan(keyCheck);
      for (const flag of ['--channel preview', '--environment preview', '--platform "$PLATFORM"'])
        expect(run).toContain(flag);
    });
  });

  it('keeps git credentials out of every checkout', () => {
    const checkouts = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/checkout@')),
    );
    expect(checkouts).toHaveLength(3);
    for (const step of checkouts) expect(step.with).toMatchObject({ 'persist-credentials': false });
  });
});
