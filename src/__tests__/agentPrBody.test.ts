import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// agent-fix.yml builds the agent PR's body with this script. Only it may write a closing
// keyword, and only for the run's issue: a merged PR closes every issue its body names.
const SCRIPT = join(__dirname, '../../.github/scripts/agent-pr-body.sh');
const OBSERVE = 'https://expo.dev/accounts/leopic/projects/chronicles/observe/errors';
const FINGERPRINT = '7c48cb4d849a3cb7d9132315fc00c185a3e9956ebee122f7048a2844a6408cf7';

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'agent-pr-body-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function body(prText: string, issueBody = '', issue = '269') {
  writeFileSync(join(dir, 'pr.md'), prText);
  writeFileSync(join(dir, 'issue.md'), issueBody);
  const run = spawnSync('bash', [SCRIPT, join(dir, 'pr.md'), issue, join(dir, 'issue.md')], {
    encoding: 'utf8',
  });
  return { status: run.status, out: run.stdout };
}

const closing = (text: string) => text.match(/\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b/gi) ?? [];

it('writes the agent text, then the issue in a table, then the footer', () => {
  const { status, out } = body(
    'fix(x): title\n### What happened?\n\nA cause.\n\nFixes #269.\n\n### The fix\n\nA fix.\n',
  );
  expect(status).toBe(0);
  expect(out).toBe(
    [
      '### What happened?',
      '',
      'A cause.',
      '',
      '',
      '### The fix',
      '',
      'A fix.',
      '',
      '---',
      '',
      '| **Issue** | Fixes #269 |',
      '| --- | --- |',
      '',
      'Agents did everything up to here. A human reviews before anything ships.',
      '',
    ].join('\n'),
  );
});

it('closes a code fence the agent left open, before the table', () => {
  const { out } = body('fix(x): title\n```ts\nconst a = 1;\n');
  expect(out).toContain('const a = 1;\n```\n\n---\n\n| **Issue** | Fixes #269 |');
});

it('leaves closed code fences alone', () => {
  const { out } = body('fix(x): title\n```ts\nconst a = 1;\n```\n');
  expect(out.match(/```/g)).toHaveLength(2);
});

it.each([
  'Fixes #269',
  'fixes #12 too',
  'Fixes leopic/other#1',
  'Fixes: #7',
  '- Fixes #8',
  'Fix #9',
  'Resolved #10',
  'Closes #11, #12',
  '**Fixes** #13',
  'Fixes https://github.com/leopic/x/issues/1',
  'This closes #14.\r',
])('drops an agent line that would close an issue: %s', (line) => {
  const { out } = body(`fix(x): title\nbefore\n${line}\nafter\n`);
  expect(out).toContain('before\nafter');
  expect(closing(out)).toEqual(['Fixes']);
});

it('keeps lines that only mention the words', () => {
  const { out } = body('fix(x): title\nThe fix is small.\nIt fixes the crash on #-less dates.\n');
  expect(out).toContain('The fix is small.');
  expect(out).toContain('It fixes the crash on #-less dates.');
});

it('links the Observe group of an intake issue in the table', () => {
  const issue = `Text\n**Observe group:** \`${FINGERPRINT}\`\r\n**In Observe:** x\n`;
  const { out } = body('fix(x): title\n', issue);
  expect(out).toContain(
    `| **Issue** | Fixes #269 |\n| --- | --- |\n| **Observe** | [${FINGERPRINT}](${OBSERVE}/${FINGERPRINT}) |\n`,
  );
});

it.each([
  ['an issue opened by hand', 'Steps to reproduce'],
  ['an empty issue body', ''],
  ['a forged path', '**Observe group:** `../../evil`'],
  ['text after the group', `**Observe group:** \`${FINGERPRINT}\` see https://evil.example`],
  ['a group mid-line', `see **Observe group:** \`${FINGERPRINT}\``],
])('adds no Observe link for %s', (_, issue) => {
  expect(body('fix(x): title\n', issue).out).not.toContain('**Observe**');
});

it('still writes the body when the agent wrote no text', () => {
  const { status, out } = body('');
  expect(status).toBe(0);
  expect(out).toContain('| **Issue** | Fixes #269 |');
});

it('refuses an issue that is not a number', () => {
  expect(body('fix(x): t\n', '', '1; rm -rf /').status).toBe(2);
});

it('links the same Observe page as the issue template', () => {
  const template = readFileSync(join(__dirname, '../../.github/scripts/observe-issue.mjs'), 'utf8');
  expect(template).toContain(`'${OBSERVE}'`);
});
