import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// verify.sh runs the tests again only when Node crashed a Jest worker (a V8 bug in Node 24,
// nodejs/node#64841) and nothing else failed. A real failure must still block the push.

const root = join(__dirname, '../..');
const script = join(root, 'scripts/crashed-test-files.mjs');
const CRASH =
  '  ● Test suite failed to run\n\n    A jest worker process (pid=77120) was terminated by another process: signal=SIGSEGV, exitCode=null.';

type File = { name: string; status: string; message?: string; assertionResults?: object[] };
const passed = (name: string): File => ({
  name,
  status: 'passed',
  message: '',
  assertionResults: [{ status: 'passed' }],
});
const crashed = (name: string): File => ({
  name,
  status: 'failed',
  message: CRASH,
  assertionResults: [],
});
const failing = (name: string): File => ({
  name,
  status: 'failed',
  message: '  ● shows the title\n\n    expect(received).toBe(expected)',
  assertionResults: [{ status: 'failed' }],
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'crashed-tests-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function classify(files: File[] | null) {
  const report = join(dir, 'report.json');
  if (files) writeFileSync(report, JSON.stringify({ testResults: files }));
  return spawnSync('node', [script, report], { encoding: 'utf8' });
}

describe('crashed-test-files.mjs', () => {
  it('lists the files whose worker crashed when nothing else failed', () => {
    const result = classify([passed('/a.test.ts'), crashed('/b.test.tsx'), crashed('/c.test.ts')]);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('/b.test.tsx\n/c.test.ts\n');
  });

  it('refuses when a test failed too, and names both files', () => {
    const result = classify([crashed('/b.test.tsx'), failing('/c.test.ts')]);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('crashed: /b.test.tsx');
    expect(result.stderr).toContain('failed: /c.test.ts');
  });

  it('refuses a file that failed to run for another reason', () => {
    const result = classify([
      { ...crashed('/b.test.tsx'), message: '  ● Test suite failed to run\n\n    SyntaxError' },
    ]);
    expect(result.status).toBe(1);
  });

  it('refuses a worker that was stopped, not crashed', () => {
    const result = classify([
      { ...crashed('/b.test.tsx'), message: CRASH.replace('SIGSEGV', 'SIGKILL') },
    ]);
    expect(result.status).toBe(1);
  });

  it('refuses when nothing failed or there is no report', () => {
    expect(classify([passed('/a.test.ts')]).status).toBe(1);
    expect(classify(null).status).toBe(1);
  });
});

// The function itself, cut out of verify.sh, with a stand-in for `yarn test`.
describe('retry_crashed in verify.sh', () => {
  const verify = readFileSync(join(root, 'scripts/verify.sh'), 'utf8');
  const fn = verify.match(/^retry_crashed\(\) \{\n[\s\S]*?\n\}\n/m)?.[0];

  // fake-jest writes the next report from the queue, then exits as Jest would; its arguments
  // go to calls.txt.
  function run(reports: File[][]) {
    reports.forEach((files, i) =>
      writeFileSync(join(dir, `report${i}.json`), JSON.stringify({ testResults: files })),
    );
    const fake = join(dir, 'fake-jest');
    writeFileSync(
      fake,
      `#!/usr/bin/env bash
n=$(cat "${dir}/n" 2>/dev/null || echo 0); echo $((n + 1)) > "${dir}/n"
echo "$*" >> "${dir}/calls.txt"
for arg in "$@"; do case $arg in --outputFile=*) cp "${dir}/report$n.json" "\${arg#--outputFile=}" ;; esac; done
node -e 'const r=require("${dir}/report'$n'.json");process.exit(r.testResults.some(f=>f.status!=="passed")?1:0)'
`,
      { mode: 0o755 },
    );
    const result = spawnSync(
      'bash',
      ['-c', `set -u; test_log_dir="${dir}"; ${fn}\nretry_crashed "${fake}" test src/x`],
      { cwd: root, encoding: 'utf8' },
    );
    const calls = readFileSync(join(dir, 'calls.txt'), 'utf8').trim().split('\n');
    return { status: result.status, calls, stderr: result.stderr };
  }

  it('is in verify.sh', () => {
    expect(fn).toBeDefined();
  });

  it('runs the crashed files once more and passes when they pass', () => {
    const { status, calls } = run([[passed('/a.test.ts'), crashed('/b.test.tsx')], []]);
    expect(status).toBe(0);
    expect(calls).toEqual([
      `test src/x --json --outputFile=${dir}/test.json`,
      'test --runTestsByPath /b.test.tsx',
    ]);
  });

  it('fails when the second run fails too', () => {
    const { status, calls } = run([[crashed('/b.test.tsx')], [crashed('/b.test.tsx')]]);
    expect(status).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it('fails a real test failure without running anything again', () => {
    const { status, calls, stderr } = run([[failing('/c.test.ts')]]);
    expect(status).toBe(1);
    expect(calls).toHaveLength(1);
    expect(stderr).toContain(`full test output in ${dir}/test.log`);
  });

  it('passes a clean run without running anything again', () => {
    const { status, calls } = run([[passed('/a.test.ts')]]);
    expect(status).toBe(0);
    expect(calls).toHaveLength(1);
  });
});
