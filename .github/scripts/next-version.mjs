// Works out the next release version (release.yml). Leo's rules:
// - major: the iOS or the Android native fingerprint changed since the last release (a new build
//   is needed)
// - minor: a feat commit
// - patch: anything else (fix, docs, ci, chore…)
// The biggest change in the commits since the last release wins.
//
// Usage: node next-version.mjs <last version> <last ios> <ios> <last android> <android> <subjects file>
// The four fingerprints are the iOS and Android ones of the last release and of this one.
// Prints the next version, e.g. 2.0.0. The subjects file has one commit subject per line.
// Fails, rather than guess, when an input is missing or not in the expected shape.
import { readFileSync } from 'node:fs';
import process from 'node:process';

function fail(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(1);
}

const [last, lastIos, ios, lastAndroid, android, subjectsFile] = process.argv.slice(2);
const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(last ?? '');
if (!match) fail(`Not a version: ${last}`);
const hex = /^[0-9a-f]{40}$/;
// Releases made before Android counted have no Android line.
if (!lastAndroid)
  fail('Add a "<!-- fingerprint-android: <hash> -->" line to the last release notes.');
for (const [name, value] of [
  ['iOS fingerprint (last release)', lastIos],
  ['iOS fingerprint', ios],
  ['Android fingerprint (last release)', lastAndroid],
  ['Android fingerprint', android],
]) {
  if (!hex.test(value ?? '')) fail(`Not an ${name}: ${value}`);
}
const subjects = readFileSync(subjectsFile, 'utf8').split('\n').filter(Boolean);

const [major, minor, patch] = match.slice(1).map(Number);
let next;
if (ios !== lastIos || android !== lastAndroid) next = `${major + 1}.0.0`;
else if (subjects.some((s) => /^feat(\([^)]*\))?!?:/.test(s))) next = `${major}.${minor + 1}.0`;
else next = `${major}.${minor}.${patch + 1}`;
process.stdout.write(`${next}\n`);
