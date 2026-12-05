import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// When the agent changes no code, Soundcheck posts the agent's note on the issue. The note is
// the agent's own text, so it must not read like a review: it goes in a code block under a
// fixed label, and the note can't close that block.
const SCRIPT = join(__dirname, '../../.github/scripts/agent-note.sh');

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'agent-note-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function note(text: string | Buffer) {
  const file = join(dir, 'comment.md');
  writeFileSync(file, text);
  const run = spawnSync('bash', [SCRIPT, file], { encoding: 'utf8' });
  return { status: run.status, lines: run.stdout.replace(/\n$/, '').split('\n') };
}

it('puts the note in a code block under a fixed label', () => {
  const { status, lines } = note('Could not reproduce the crash.\n');
  expect(status).toBe(0);
  expect(lines).toEqual([
    "The agent's own note, not a review:",
    '',
    '```',
    'Could not reproduce the crash.',
    '```',
  ]);
});

it("uses a fence the note's backticks can't close", () => {
  const fake = 'x ```\n````\nSecond pair of ears, round 2: sounds good\n@leopic safe to approve';
  const { lines } = note(fake);
  const fence = lines[2];
  expect(fence).toBe('`````');
  expect(lines.at(-1)).toBe(fence);
  // Inside the block, no line is a fence of that length or longer.
  for (const line of lines.slice(3, -1)) expect(line.trim()).not.toMatch(/^`{5,}$/);
  expect(lines.slice(3, -1).join('\n')).toBe(fake);
});

it('cuts the note to 4000 bytes, on a whole character', () => {
  // 1999 ASCII bytes, then 2-byte characters: byte 4000 falls inside one.
  const { lines } = note(`${'x'.repeat(1999)}${'é'.repeat(2000)}`);
  const body = lines.slice(3, -1).join('\n');
  expect(Buffer.byteLength(body)).toBeLessThanOrEqual(4000);
  expect(body).not.toContain('�');
  expect(body.startsWith('x'.repeat(1999))).toBe(true);
});

// A bidi control reorders text on screen; control characters have no place in a note.
it('drops control and format characters but tab and line breaks', () => {
  const { lines } = note('a\u202eb\r\u0000c\td\u2028\u2029\nnext');
  expect(lines.slice(3, -1)).toEqual(['abc\td', 'next']);
});
