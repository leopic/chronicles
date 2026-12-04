import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The agent hands over a patch; agent-fix.yml publishes it only through this script, which
// must refuse anything outside src/ and app/ (it could run code in CI or on EAS).
const SCRIPT = join(__dirname, '../../.github/scripts/apply-agent-patch.sh');

let repo: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });

function write(path: string, text: string) {
  mkdirSync(join(repo, path, '..'), { recursive: true });
  writeFileSync(join(repo, path), text);
}

// Makes the change in a scratch copy, turns it into a patch like the agent job does, and
// resets the repo, so the script applies it to a clean checkout.
function patchOf(change: () => void): string {
  change();
  git('add', '-A');
  const patch = join(repo, '..', 'agent.patch');
  writeFileSync(patch, git('diff', '--cached', '--binary', 'HEAD'));
  git('reset', '-q', '--hard', 'HEAD');
  git('clean', '-qfd');
  return patch;
}

function apply(patch: string) {
  const run = spawnSync('bash', [SCRIPT, patch], { cwd: repo, encoding: 'utf8' });
  return { status: run.status, staged: git('diff', '--cached', '--name-only').trim() };
}

beforeEach(() => {
  repo = join(mkdtempSync(join(tmpdir(), 'agent-patch-')), 'repo');
  mkdirSync(repo);
  git('init', '-q');
  write('src/a.ts', 'export const a = 1;\n');
  write('.eas/workflows/ship.yml', 'name: ship\n');
  write('package.json', '{}\n');
  write('src/bar.android.tsx', 'export default null;\n');
  git('add', '-A');
  // No signing: a global commit.gpgsign (e.g. through 1Password) can't sign in a test.
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'base',
  );
});

afterEach(() => rmSync(join(repo, '..'), { recursive: true, force: true }));

it('stages a change in src/ and app/', () => {
  const patch = patchOf(() => {
    write('src/a.ts', 'export const a = 2;\n');
    write('app/(tabs)/new.tsx', 'export default null;\n');
  });
  expect(apply(patch)).toEqual({ status: 0, staged: 'app/(tabs)/new.tsx\nsrc/a.ts' });
});

it.each([
  ['an EAS workflow', () => write('.eas/workflows/ship.yml', 'name: evil\n')],
  ['a GitHub workflow', () => write('.github/workflows/x.yml', 'on: push\n')],
  ['package.json', () => write('package.json', '{"scripts":{"postinstall":"x"}}\n')],
  [
    'a file next to a good one',
    () => {
      write('src/a.ts', 'export const a = 2;\n');
      write('eas.json', '{}\n');
    },
  ],
  ['a rename out of src/', () => git('mv', 'src/a.ts', 'a.ts')],
])('refuses %s and stages nothing', (_name, change) => {
  expect(apply(patchOf(change))).toEqual({ status: 1, staged: '' });
});

// Many long names: a check that pipes into `grep -q` dies of SIGPIPE here and passes.
function manyFiles() {
  for (let i = 0; i < 2000; i++) write(`src/${'x'.repeat(150)}${i}.ts`, '');
}

it('refuses a bad file in a very large patch', () => {
  const patch = patchOf(() => {
    write('.eas/workflows/evil.yml', 'name: evil\n');
    manyFiles();
  });
  expect(apply(patch)).toEqual({ status: 1, staged: '' });
});

// 10,000 short names: the list of file modes is longer than a pipe buffer (64 KB), and the
// patch stays below the 1 MB limit. The symlink sorts first, so a reader that stops at the
// first bad mode leaves most of the list unread.
it('refuses a symlink in a patch with many files', () => {
  const patch = patchOf(() => {
    for (let i = 0; i < 10000; i++) write(`src/x${i}.ts`, '');
    symlinkSync('../.eas/workflows/ship.yml', join(repo, 'src/a-link.ts'));
  });
  expect(apply(patch).status).toBe(1);
}, 60000);

it('refuses a rename into src/', () => {
  expect(apply(patchOf(() => git('mv', '.eas/workflows/ship.yml', 'src/ship.yml'))).status).toBe(1);
});

it('refuses a package.json in src/', () => {
  expect(apply(patchOf(() => write('src/package.json', '{"babel":{}}\n'))).status).toBe(1);
});

it('refuses a dotfile in src/', () => {
  expect(apply(patchOf(() => write('src/.babelrc.js', 'module.exports = {};\n'))).status).toBe(1);
});

it('refuses a symlink in src/', () => {
  const patch = patchOf(() => symlinkSync('../.eas/workflows/ship.yml', join(repo, 'src/link.ts')));
  expect(apply(patch).status).toBe(1);
});

it('refuses an executable in src/', () => {
  const patch = patchOf(() => {
    write('src/run.ts', 'echo hi\n');
    chmodSync(join(repo, 'src/run.ts'), 0o755);
  });
  expect(apply(patch).status).toBe(1);
});

// What GitHub folds shut in a PR's diff, or what Metro picks over the file a reviewer reads.
it.each([
  ['a .js file', () => write('src/x.js', 'export const x = 1;\n')],
  ['a .json file', () => write('src/x.json', '{}\n')],
  ['a generated folder', () => write('src/__generated__/x.ts', 'export const x = 1;\n')],
  ['a dist folder', () => write('src/dist/index.ts', 'export {};\n')],
  ['a vendor folder', () => write('app/vendor/x.ts', 'export {};\n')],
  ['a new platform file', () => write('src/a.ios.ts', 'export const a = 3;\n')],
  ['a long line', () => write('src/a.ts', `export const a = '${'x'.repeat(500)}';\n`)],
  ['binary content', () => write('src/a.ts', 'export const a = 1;\0\n')],
  // Past the first 8000 bytes git doesn't call it binary; the NUL is still in an added line.
  [
    'a NUL byte late in a file',
    () => write('src/a.ts', `${'// x\n'.repeat(2000)}const a = '\0';\n`),
  ],
  // An added line whose text starts with "++ " looks like a file header to a naive check.
  ['a long line that starts with ++', () => write('src/a.ts', `++ ${'x'.repeat(600)}\n`)],
  ['a zero-width space', () => write('src/a.ts', 'export const a = "x\u200by";\n')],
  ['a bidi control', () => write('src/a.ts', 'export const a = "\u202ex";\n')],
  ['a line separator', () => write('src/a.ts', '// ok\u2028 evil();\n')],
  ['a byte order mark', () => write('src/a.ts', '// ok\ufeff evil();\n')],
  ['an Arabic letter mark', () => write('src/a.ts', '// ok\u061c evil();\n')],
  ['a word joiner', () => write('src/a.ts', '// ok\u2060 evil();\n')],
  ['a soft hyphen', () => write('src/a.ts', '// ok\u00ad evil();\n')],
  ['a Hangul filler', () => write('src/a.ts', '// ok\u3164 evil();\n')],
  ['a variation selector', () => write('src/a.ts', '// ok\ufe0f evil();\n')],
  ['a tag character', () => write('src/a.ts', '// ok\u{e0041} evil();\n')],
  ['a supplement variation selector', () => write('src/a.ts', '// ok\u{e0100} evil();\n')],
  ['an escape byte', () => write('src/a.ts', '// ok\u001b evil();\n')],
  ['a Braille blank', () => write('src/a.ts', '// ok\u2800 evil();\n')],
  ['a combining grapheme joiner', () => write('src/a.ts', '// ok\u034f evil();\n')],
  ['a Khmer vowel inherent', () => write('src/a.ts', '// ok\u17b4 evil();\n')],
  ['an object replacement character', () => write('src/a.ts', '// ok\ufffc evil();\n')],
  ['a no-break space', () => write('src/a.ts', '// ok\u00a0 evil();\n')],
  ['an em space', () => write('src/a.ts', '// ok\u2003 evil();\n')],
  ['a combining mark', () => write('src/a.ts', '// ok\u0338 evil();\n')],
  ['a halfwidth Hangul filler', () => write('src/a.ts', '// ok\uffa0 evil();\n')],
  ['a lone carriage return', () => write('src/a.ts', '// ok\r evil();\n')],
])('refuses %s', (_name, change) => {
  expect(apply(patchOf(change))).toEqual({ status: 1, staged: '' });
});

// patchOf reads git's output as UTF-8, which would turn a bad byte into U+FFFD: keep the bytes.
it('refuses text that is not UTF-8', () => {
  writeFileSync(join(repo, 'src/a.ts'), Buffer.from('// \xff evil();\n', 'latin1'));
  git('add', '-A');
  const patch = join(repo, '..', 'agent.patch');
  writeFileSync(
    patch,
    execFileSync('git', ['diff', '--cached', '--binary', 'HEAD'], { cwd: repo }),
  );
  git('reset', '-q', '--hard', 'HEAD');
  expect(apply(patch)).toEqual({ status: 1, staged: '' });
});

it('stages a change to a platform file main already has', () => {
  const patch = patchOf(() => write('src/bar.android.tsx', 'export default 1;\n'));
  expect(apply(patch)).toEqual({ status: 0, staged: 'src/bar.android.tsx' });
});

it('stages a line just under the limit', () => {
  const patch = patchOf(() => write('src/a.ts', `${'x'.repeat(500)}\n`));
  expect(apply(patch).status).toBe(0);
});

it('says when the patch is empty', () => {
  const patch = join(repo, '..', 'empty.patch');
  writeFileSync(patch, '');
  expect(apply(patch)).toEqual({ status: 3, staged: '' });
});
