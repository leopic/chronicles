#!/usr/bin/env node
// Reads a Jest --json report. When every failed test file failed only because Node crashed the
// worker running it (a V8 bug in Node 24 on macOS, nodejs/node#64841; about 1 run in 11 here),
// prints those files, one per line, and exits 0 so verify.sh can run them again. Anything else
// (a failed test, a file that didn't run for another reason, no failure at all) exits 1, after
// it lists the failed files on stderr: a real failure must still block the push.
import { readFileSync } from 'node:fs';
import process from 'node:process';

const WORKER_CRASH =
  /A jest worker process \(pid=\d+\) was terminated by another process: signal=SIG(SEGV|BUS)/;

const [reportPath] = process.argv.slice(2);
let report;
try {
  report = JSON.parse(readFileSync(reportPath, 'utf8'));
} catch {
  process.stderr.write(`verify: no Jest report at ${reportPath}\n`);
  process.exit(1);
}

const failed = (report.testResults ?? []).filter((file) => file.status !== 'passed');
const crashed = failed.filter(
  (file) =>
    WORKER_CRASH.test(file.message ?? '') &&
    !(file.assertionResults ?? []).some((test) => test.status === 'failed'),
);

// Jest can also fail outside the files (a teardown error); then the counts don't match.
const onlyCrashes =
  failed.length > 0 &&
  crashed.length === failed.length &&
  report.numFailedTests === 0 &&
  report.numFailedTestSuites === crashed.length;

if (onlyCrashes) {
  for (const file of crashed) process.stdout.write(`${file.name}\n`);
  process.exit(0);
}
for (const file of failed)
  process.stderr.write(
    `verify: ${WORKER_CRASH.test(file.message ?? '') ? 'crashed' : 'failed'}: ${file.name}\n`,
  );
process.exit(1);
