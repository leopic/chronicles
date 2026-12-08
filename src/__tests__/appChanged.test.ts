import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

// .github/scripts/app-changed.sh tells release.yml whether a range reaches the app. "none" (no
// release) only when every file is CI, docs, tests or scripts; anything else, and any doubt, is
// "app", because a missed release would keep a fix off the phone.

const script = join(__dirname, '../../.github/scripts/app-changed.sh');

// Inside a hook GIT_DIR points at this repo; a commit or tag here must not be signed by 1Password.
function cleanEnv() {
  const { GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE, ...env } = process.env;
  void [GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE];
  return env;
}

// A repo with a release commit, then one commit with the given edits; returns the answer for
// release..HEAD (or for the given arguments).
function changed(
  edits: Record<string, string>,
  { move, remove, args }: { move?: [string, string]; remove?: string; args?: string[] } = {},
) {
  const repo = mkdtempSync(join(tmpdir(), 'app-changed-'));
  const run = (cmd: string, cmdArgs: string[]) =>
    spawnSync(cmd, cmdArgs, { cwd: repo, encoding: 'utf8', env: cleanEnv() });
  const git = (...gitArgs: string[]) =>
    run('git', [
      '-c',
      'user.email=t@t',
      '-c',
      'user.name=t',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'tag.gpgsign=false',
      ...gitArgs,
    ]);
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  git('init', '-q', '-b', 'main');
  write('src/app.ts', 'export {};');
  write('.github/workflows/ci.yml', 'name: CI');
  git('add', '.');
  git('commit', '-qm', 'release');
  git('tag', 'v1.0.0');
  for (const [path, text] of Object.entries(edits)) write(path, text);
  if (move) {
    mkdirSync(dirname(join(repo, move[1])), { recursive: true });
    git('mv', ...move);
  }
  if (remove) git('rm', '-q', remove);
  git('add', '.');
  git('commit', '-qm', 'change', '--allow-empty');
  const result = run('bash', [script, ...(args ?? ['v1.0.0', 'HEAD'])]);
  rmSync(repo, { recursive: true, force: true });
  expect(result.status).toBe(0);
  return result.stdout.trim();
}

it('makes no release for CI, docs, tests or scripts', () => {
  expect(changed({ '.github/workflows/ci.yml': 'x' })).toBe('none');
  expect(changed({ '.eas/workflows/ship.yml': 'x' })).toBe('none');
  expect(changed({ '.maestro/flow.yaml': 'x' })).toBe('none');
  expect(changed({ 'scripts/verify.sh': 'x' })).toBe('none');
  expect(changed({ 'src/__tests__/a.test.ts': 'x' })).toBe('none');
  expect(changed({ 'test/screen.ts': 'x' })).toBe('none');
  expect(changed({ 'CLAUDE.md': 'x', 'docs/plan.md': 'x' })).toBe('none');
  expect(changed({ '.github/a.yml': 'x', 'README.md': 'x', 'test/b.ts': 'x' })).toBe('none');
});

it('makes a release for anything that reaches the app', () => {
  expect(changed({ 'src/app.ts': 'export const a = 1;' })).toBe('app');
  expect(changed({ 'app/index.tsx': 'x' })).toBe('app');
  expect(changed({ 'package.json': '{}' })).toBe('app');
  expect(changed({ 'yarn.lock': 'x' })).toBe('app');
  expect(changed({ 'app.config.js': 'x' })).toBe('app');
  expect(changed({ 'assets/icon.png': 'x' })).toBe('app');
  // One app file among CI files is enough.
  expect(changed({ '.github/a.yml': 'x', 'src/app.ts': 'x' })).toBe('app');
  // Not on the list, so it counts: better an extra release than a missed one.
  expect(changed({ 'tsconfig.json': '{}' })).toBe('app');
  expect(changed({ '.githubx/a': 'x' })).toBe('app');
});

it('sees a file that leaves the app', () => {
  expect(changed({}, { move: ['src/app.ts', '.github/app.ts'] })).toBe('app');
  expect(changed({}, { remove: 'src/app.ts' })).toBe('app');
});

it('makes a release when in doubt', () => {
  expect(changed({}, { args: ['v9.9.9', 'HEAD'] })).toBe('app');
  expect(changed({}, { args: ['v1.0.0'] })).toBe('app');
});

it('makes no release for an empty range', () => {
  expect(changed({})).toBe('none');
});
