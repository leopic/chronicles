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
    steps: { uses?: string; run?: string; with?: object }[];
  };
  const workflow = parse(
    readFileSync(join(__dirname, '../../.github/workflows/release.yml'), 'utf8'),
  ) as { permissions: unknown; on: object; jobs: Record<string, Job> };

  it('runs after CI on main, with no default permissions', () => {
    expect(workflow.on).toEqual({
      workflow_run: { workflows: ['CI'], types: ['completed'], branches: ['main'] },
    });
    expect(workflow.permissions).toEqual({});
  });

  // A fork's PR from a branch named main also matches `branches: [main]`.
  it('releases only after a green CI run of a push to this repo, at the commit CI tested', () => {
    const gate = workflow.jobs.fingerprint.if ?? '';
    expect(gate).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(gate).toContain("github.event.workflow_run.event == 'push'");
    expect(gate).toContain(
      'github.event.workflow_run.head_repository.full_name == github.repository',
    );
    expect(workflow.jobs.release.needs).toBe('fingerprint');
    const checkouts = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/checkout@')),
    );
    for (const step of checkouts)
      expect(step.with).toMatchObject({ ref: '${{ github.event.workflow_run.head_sha }}' });
    // main's newest commit, not the one CI tested.
    expect(JSON.stringify(workflow)).not.toMatch(/GITHUB_SHA|github\.sha/);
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
  });

  it('keeps git credentials out of every checkout', () => {
    const checkouts = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/checkout@')),
    );
    expect(checkouts).toHaveLength(2);
    for (const step of checkouts) expect(step.with).toMatchObject({ 'persist-credentials': false });
  });
});
