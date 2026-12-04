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

it('writes the agent text, then the issue in a list, then the footer', () => {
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
      '### Details',
      '',
      '- **Issue**: fixes #269',
      '',
      '---',
      '',
      'Bots did everything up to here, time to poke the human.',
      '',
    ].join('\n'),
  );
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
  'Fixes GH-7',
  'This closes #14.\r',
])('drops an agent line that would close an issue: %s', (line) => {
  const { out } = body(`fix(x): title\nbefore\n\n${line}\n\nafter\n`);
  expect(out).toContain('before\n\n\nafter');
  expect(closing(out)).toEqual(['fixes']);
});

// GitHub shows every line break; the agent wraps its text at 100 characters.
it('joins a wrapped paragraph or list item into one line', () => {
  const { out } = body(
    [
      'fix(x): title',
      '### What happened?',
      'The screen builds',
      'the tile from the name.',
      '',
      '- `venueInitials` falls',
      '  back to an empty name.',
      '- Second item.',
      '1. Numbered',
      '   item.',
      '> A quote',
      '| a | b |',
      '| - | - |',
      '```',
      'code line one',
      '  code line two',
      '```',
      'After.',
    ].join('\n'),
  );
  expect(out.split('\n### Details')[0]).toBe(
    [
      '### What happened?',
      'The screen builds the tile from the name.',
      '',
      '- `venueInitials` falls back to an empty name.',
      '- Second item.',
      '1. Numbered item.',
      '> A quote',
      '| a | b |',
      '| - | - |',
      '```',
      'code line one',
      '  code line two',
      '```',
      'After.',
      '',
    ].join('\n'),
  );
});

it('drops a paragraph whose closing keyword is wrapped across two lines', () => {
  const { out } = body('fix(x): title\nKeep this.\n\nThis one\nfixes\n#12 for good.\n');
  expect(out).toContain('Keep this.');
  expect(out).not.toContain('for good');
  expect(closing(out)).toEqual(['fixes']);
});

it('keeps rules, ~~~ fences and indented headings on their own lines', () => {
  const text = ['A', '---', 'B', '===', '~~~', 'x', 'y', '~~~', 'C', '  ## H', 'D'].join('\n');
  const { out } = body(`fix(x): title\n${text}\n`);
  expect(out.split('\n### Details')[0]).toBe(`${text}\n`);
});

it.each([
  ['in a list item', '- This one\n  fixes\n  #12 for good.'],
  ['around a dropped line', 'This one fixes\nFixes #269\n#12 for good.'],
])('drops a closing keyword wrapped %s', (_, text) => {
  const { out } = body(`fix(x): title\nKeep this.\n\n${text}\n`);
  expect(out).toContain('Keep this.');
  expect(out).not.toContain('for good');
  expect(closing(out)).toEqual(['fixes']);
});

it('keeps lines that only mention the words', () => {
  const { out } = body('fix(x): title\nThe fix is small.\nIt fixes the crash on #-less dates.\n');
  expect(out).toContain('The fix is small.');
  expect(out).toContain('It fixes the crash on #-less dates.');
});

it('links the Observe group of an intake issue in the list', () => {
  const issue = `Text\n**Observe group:** \`${FINGERPRINT}\`\r\n**In Observe:** x\n`;
  const { out } = body('fix(x): title\n', issue);
  expect(out).toContain(
    `- **Issue**: fixes #269\n- **Observe**: [${FINGERPRINT}](${OBSERVE}/${FINGERPRINT})\n`,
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
  expect(out).toContain('- **Issue**: fixes #269\n');
});

it('refuses an issue that is not a number', () => {
  expect(body('fix(x): t\n', '', '1; rm -rf /').status).toBe(2);
});

it('links the same Observe page as the issue template', () => {
  const template = readFileSync(join(__dirname, '../../.github/scripts/observe-issue.mjs'), 'utf8');
  expect(template).toContain(`'${OBSERVE}'`);
});
