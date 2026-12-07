import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

// .github/scripts/ci-scope.sh decides how much of CI a change needs (#356): "ci" only when every
// changed file is under .github/ or .eas/, and then the tests that read those folders. Any doubt
// must give "app", which runs everything.

const script = join(__dirname, '../../.github/scripts/ci-scope.sh');

// Inside a hook GIT_DIR points at this repo; a commit here must not be signed by 1Password.
function cleanEnv() {
  const { GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE, ...env } = process.env;
  void [GIT_DIR, GIT_INDEX_FILE, GIT_WORK_TREE];
  return env;
}

// A repo whose main has an app file, a workflow and two tests (one reads .github/), then a
// branch with the given edits. withMain: false leaves out origin/main.
function scope(
  edits: Record<string, string>,
  {
    commit = true,
    withMain = true,
    move,
    remove,
  }: { commit?: boolean; withMain?: boolean; move?: [string, string]; remove?: string } = {},
) {
  const repo = mkdtempSync(join(tmpdir(), 'ci-scope-'));
  const run = (cmd: string, args: string[]) =>
    spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', env: cleanEnv() });
  const git = (...args: string[]) =>
    run('git', [
      '-c',
      'user.email=t@t',
      '-c',
      'user.name=t',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ]);
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  git('init', '-q', '-b', 'main');
  write('src/app.ts', 'export {};');
  write('.github/workflows/ci.yml', 'name: CI');
  write('src/__tests__/policy.test.ts', "read('.github/workflows/ci.yml')");
  write('src/__tests__/app.test.ts', "import '../app'");
  git('add', '.');
  git('commit', '-qm', 'main');
  if (withMain) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('switch', '-qc', 'change');
  for (const [path, text] of Object.entries(edits)) write(path, text);
  if (move) {
    mkdirSync(dirname(join(repo, move[1])), { recursive: true });
    git('mv', ...move);
  }
  if (remove) git('rm', '-q', remove);
  if (commit && (Object.keys(edits).length || move || remove)) {
    git('add', '.');
    git('commit', '-qm', 'change');
  }
  const result = run('bash', [script]);
  rmSync(repo, { recursive: true, force: true });
  expect(result.status).toBe(0);
  return result.stdout.trim();
}

it('runs only the CI tests when only .github/ or .eas/ changed', () => {
  const ciOnly = 'scope=ci\ntests=src/__tests__/policy.test.ts';
  expect(scope({ '.github/workflows/ci.yml': 'name: CI 2' })).toBe(ciOnly);
  expect(scope({ '.eas/workflows/ship.yml': 'name: Ship' })).toBe(ciOnly);
  expect(scope({ '.github/scripts/x.sh': 'true', '.eas/a.yml': 'a: 1' })).toBe(ciOnly);
});

it('runs everything when anything else changed', () => {
  expect(scope({ 'src/app.ts': 'export const a = 1;' })).toBe('scope=app');
  expect(scope({ '.github/workflows/ci.yml': 'x', 'src/app.ts': 'x' })).toBe('scope=app');
  // A test that only reads .github/ is still app code.
  expect(scope({ 'src/__tests__/policy.test.ts': 'x' })).toBe('scope=app');
  expect(scope({ 'package.json': '{}' })).toBe('scope=app');
  expect(scope({ 'CLAUDE.md': 'x' })).toBe('scope=app');
  // A path that only starts like the CI folders.
  expect(scope({ '.githubx/a': 'x' })).toBe('scope=app');
});

// git diff reports a rename by its new path only, unless told not to.
it('runs everything when a file moves out of the app into .github/', () => {
  expect(scope({}, { move: ['src/app.ts', '.github/app.ts'] })).toBe('scope=app');
});

it('runs everything when an app file is deleted', () => {
  expect(scope({ '.github/workflows/ci.yml': 'x' }, { remove: 'src/app.ts' })).toBe('scope=app');
});

it('counts uncommitted and untracked files, as verify.sh checks the working tree', () => {
  expect(scope({ 'src/new.ts': 'x' }, { commit: false })).toBe('scope=app');
  expect(scope({ '.github/new.yml': 'x' }, { commit: false })).toBe(
    'scope=ci\ntests=src/__tests__/policy.test.ts',
  );
});

it('runs everything when in doubt', () => {
  expect(scope({})).toBe('scope=app');
  expect(scope({ '.github/workflows/ci.yml': 'x' }, { withMain: false })).toBe('scope=app');
});
