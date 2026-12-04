import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The agent's PR title becomes the squash commit's subject; a closing keyword there closes an
// issue when the PR merges, so agent-fix.yml takes the title only through this script.
const SCRIPT = join(__dirname, '../../.github/scripts/agent-pr-title.sh');

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'agent-pr-title-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function title(line: string, issue = '310') {
  writeFileSync(join(dir, 'pr.md'), `${line}\nbody\n`);
  const run = spawnSync('bash', [SCRIPT, join(dir, 'pr.md'), issue], { encoding: 'utf8' });
  return { status: run.status, out: run.stdout };
}

it.each([
  "fix(setlist): don't crash on a guest missing from the artists table",
  'fix: keep `name ?? ""` for venues (and URLs)',
  'test(venues): cover a venue with no name',
])('keeps a plain conventional title: %s', (line) => {
  expect(title(line)).toEqual({ status: 0, out: `${line}\n` });
});

it.each([
  'fix(x): handle crash, closes #12',
  'fix(x): handle crash, Fixes GH-12',
  // Plain characters only: these pass the character check, so only the closing pattern stops them.
  'fix(x): closes GH-12',
  'fix(x): resolved gh-3 too',
  'fix(x): resolves leopic/other#3',
  'fix(x): closes https://github.com/leopic/x/issues/1',
  'fix(x): ping @someone',
  'fix(x): see #12',
  'fix(x): two: colons',
  'feat(x): not a fix type',
  'fix(x): tab\there',
  '',
])('falls back for %j', (line) => {
  expect(title(line)).toEqual({ status: 0, out: 'fix: agent fix for #310\n' });
});

it('refuses an issue that is not a number', () => {
  expect(title('fix: x', '1; rm -rf /').status).toBe(2);
});
