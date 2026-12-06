// Works out the next release version (release.yml). Leo's rules:
// - major: the iOS native fingerprint changed since the last release (a new build is needed)
// - minor: a feat commit
// - patch: anything else (fix, docs, ci, chore…)
// The biggest change in the commits since the last release wins.
//
// Usage: node next-version.mjs <last version> <last fingerprint> <fingerprint> <subjects file>
// Prints the next version, e.g. 2.0.0. The subjects file has one commit subject per line.
// Fails, rather than guess, when an input is missing or not in the expected shape.
import { readFileSync } from 'node:fs';
import process from 'node:process';

function fail(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(1);
}

const [last, lastFingerprint, fingerprint, subjectsFile] = process.argv.slice(2);
const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(last ?? '');
if (!match) fail(`Not a version: ${last}`);
const hex = /^[0-9a-f]{40}$/;
if (!hex.test(lastFingerprint ?? '')) fail(`Not a fingerprint (last release): ${lastFingerprint}`);
if (!hex.test(fingerprint ?? '')) fail(`Not a fingerprint: ${fingerprint}`);
const subjects = readFileSync(subjectsFile, 'utf8').split('\n').filter(Boolean);

const [major, minor, patch] = match.slice(1).map(Number);
let next;
if (fingerprint !== lastFingerprint) next = `${major + 1}.0.0`;
else if (subjects.some((s) => /^feat(\([^)]*\))?!?:/.test(s))) next = `${major}.${minor + 1}.0`;
else next = `${major}.${minor}.${patch + 1}`;
process.stdout.write(`${next}\n`);
