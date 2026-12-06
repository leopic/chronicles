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

it('makes a patch for fixes, docs and everything else', () => {
  expect(version('v1.2.3', 'a', 'a', ['fix(venues): x (#1)'])).toBe('1.2.4');
  expect(version('v1.2.3', 'a', 'a', ['docs: x', 'ci: y', 'chore(deps): z'])).toBe('1.2.4');
});

it('makes a minor for a feature, and resets the patch', () => {
  expect(version('v1.2.3', 'a', 'a', ['fix: x', 'feat(artists): y (#2)'])).toBe('1.3.0');
  expect(version('v1.2.3', 'a', 'a', ['feat: y'])).toBe('1.3.0');
});

it('does not take a word that only starts with feat for a feature', () => {
  expect(version('v1.2.3', 'a', 'a', ['feature flags: x', 'fix: feat: y'])).toBe('1.2.4');
});

it('makes a major when the native fingerprint changed, whatever the commits', () => {
  expect(version('v1.2.3', 'a', 'b', ['fix: x'])).toBe('2.0.0');
  expect(version('v1.2.3', 'a', 'b', ['feat: x'])).toBe('2.0.0');
});

it('fails without a fingerprint, rather than guess', () => {
  expect(next('v1.2.3', '', 'b', ['fix: x']).status).not.toBe(0);
  expect(next('v1.2.3', 'a', '', ['fix: x']).status).not.toBe(0);
});

it('fails on a last version it can not read', () => {
  expect(next('latest', 'a', 'a', ['fix: x']).status).not.toBe(0);
});

// The release workflow's write token must never sit next to project code (an install runs
// every dependency's scripts).
describe('release.yml', () => {
  type Job = {
    permissions?: Record<string, string>;
    steps: { uses?: string; run?: string; with?: object }[];
  };
  const workflow = parse(
    readFileSync(join(__dirname, '../../.github/workflows/release.yml'), 'utf8'),
  ) as { permissions: unknown; on: object; jobs: Record<string, Job> };

  it('runs on pushes to main only, with no default permissions', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] } });
    expect(workflow.permissions).toEqual({});
  });

  it('installs only in the read-only job', () => {
    for (const job of Object.values(workflow.jobs)) {
      const runs = job.steps.map((s) => s.run ?? '').join('\n');
      if (job.permissions?.contents === 'write') {
        expect(runs).not.toMatch(/\b(yarn|npm|npx|pnpm)\b/);
      } else {
        expect(job.permissions).toEqual({ contents: 'read' });
      }
    }
  });

  it('keeps git credentials out of every checkout', () => {
    const checkouts = Object.values(workflow.jobs).flatMap((job) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/checkout@')),
    );
    expect(checkouts).toHaveLength(2);
    for (const step of checkouts) expect(step.with).toMatchObject({ 'persist-credentials': false });
  });
});
