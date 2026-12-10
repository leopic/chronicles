import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// .github/scripts/ota-platform.sh tells release.yml which platforms get the OTA update: only those
// whose native fingerprint matches the last release's. An update for a changed platform would
// reach no installed build, and a skipped one for an unchanged platform keeps a fix off the phone.
const SCRIPT = join(__dirname, '../../.github/scripts/ota-platform.sh');
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

const platform = (...args: string[]) =>
  spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8' }).stdout.trim();

it('ships to both platforms when no fingerprint changed', () => {
  expect(platform(A, A, B, B)).toBe('all');
});

it('ships only to the platform whose fingerprint did not change', () => {
  expect(platform(A, A, B, A)).toBe('ios');
  expect(platform(A, B, B, B)).toBe('android');
});

it('ships to none when both changed', () => {
  expect(platform(A, B, B, A)).toBe('none');
});

// A release made before Android counted has no Android line: that platform counts as changed.
it('counts a missing last fingerprint as changed', () => {
  expect(platform(A, A, '', B)).toBe('ios');
  expect(platform('', A, B, B)).toBe('android');
  expect(platform('', '', '', '')).toBe('none');
});

it('fails without all four fingerprints', () => {
  const result = spawnSync('bash', [SCRIPT, A, A, B], { encoding: 'utf8' });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
});
