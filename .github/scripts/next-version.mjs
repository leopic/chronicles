// Works out the next release version (release.yml). Leo's rules:
// - major: the iOS native fingerprint changed since the last release (a new build is needed)
// - minor: a feat commit
// - patch: anything else (fix, docs, ci, chore…)
// The biggest change in the commits since the last release wins.
//
// Usage: node next-version.mjs <last version> <last fingerprint> <fingerprint> <subjects file>
// Prints the next version, e.g. 2.0.0. The subjects file has one commit subject per line.
import { readFileSync } from 'node:fs';

export function nextVersion(last, lastFingerprint, fingerprint, subjects) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(last);
  if (!match) throw new Error(`Not a version: ${last}`);
  if (!lastFingerprint || !fingerprint) throw new Error('Missing a fingerprint');
  const [major, minor, patch] = match.slice(1).map(Number);
  if (fingerprint !== lastFingerprint) return `${major + 1}.0.0`;
  if (subjects.some((s) => /^feat(\([^)]*\))?!?:/.test(s))) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [last, lastFingerprint, fingerprint, subjectsFile] = process.argv.slice(2);
  const subjects = readFileSync(subjectsFile, 'utf8').split('\n').filter(Boolean);
  console.log(nextVersion(last, lastFingerprint, fingerprint, subjects));
}
