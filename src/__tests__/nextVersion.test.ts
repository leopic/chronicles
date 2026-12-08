import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

// The release version rules (release.yml): fingerprint → major, feat → minor, the rest → patch.
const SCRIPT = join(__dirname, '../../.github/scripts/next-version.mjs');

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'next-version-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function next(last: string, lastFingerprint: string, fingerprint: string, subjects: string[]) {
  const file = join(dir, 'subjects.txt');
  writeFileSync(file, subjects.join('\n') + '\n');
  return spawnSync('node', [SCRIPT, last, lastFingerprint, fingerprint, file], {
    encoding: 'utf8',
  });
}

const version = (...args: Parameters<typeof next>) => next(...args).stdout.trim();
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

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

it('makes a major when the native fingerprint changed, whatever the commits', () => {
  expect(version('v1.2.3', A, B, ['fix: x'])).toBe('2.0.0');
  expect(version('v1.2.3', A, B, ['feat: x'])).toBe('2.0.0');
});

it('fails without a fingerprint, rather than guess', () => {
  const noLast = next('v1.2.3', '', B, ['fix: x']);
  expect(noLast.status).toBe(1);
  expect(noLast.stderr).toContain('Not a fingerprint (last release)');
  const noCurrent = next('v1.2.3', A, '', ['fix: x']);
  expect(noCurrent.status).toBe(1);
  expect(noCurrent.stderr).toContain('Not a fingerprint: ');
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
    expect(run.slice(run.lastIndexOf('if [', skip), skip)).toContain(
      '[ "$FINGERPRINT" = "$last_fingerprint" ]',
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

    it('ships only a new release with no native change', () => {
      expect(ota.needs).toBe('release');
      expect(ota.if).toBe(
        "needs.release.outputs.version != '' && needs.release.outputs.native == 'false'",
      );
      expect(workflow.jobs.release.outputs).toEqual({
        version: '${{ steps.create.outputs.version }}',
        native: '${{ steps.create.outputs.native }}',
      });
      const create = workflow.jobs.release.steps.find((s) => s.run?.includes('gh release create'));
      expect(create?.run).toMatch(
        /native=false\n\s*\[ "\$FINGERPRINT" = "\$last_fingerprint" \] \|\| native=true/,
      );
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
      for (const flag of ['--channel preview', '--environment preview', '--platform ios'])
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
