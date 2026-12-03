import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

// A new Observe error group starts the GitHub intake through this EAS workflow. It costs EAS
// minutes per new group, and anyone can send errors to Observe: only new preview iOS groups
// start it, and its one job only passes a checked fingerprint on.
type Workflow = {
  on: Record<string, unknown>;
  jobs: Record<
    string,
    {
      environment?: string;
      env?: Record<string, string>;
      steps: { name?: string; run?: string }[];
    }
  >;
};
const workflow = parse(
  readFileSync(join(__dirname, '../../.eas/workflows/observe-new-error.yml'), 'utf8'),
) as Workflow;
const job = workflow.jobs.dispatch;
const step = job.steps.find((s) => s.name === 'Dispatch observe-intake.yml');
const script = step?.run ?? '';
const FP = '7c48cb4d849a3cb7d9132315fc00c185a3e9956ebee122f7048a2844a6408cf7';

it('runs only for new error groups of the preview app, on any platform', () => {
  // An error can reach Observe with no platform: a `platforms` filter would drop it.
  expect(workflow.on).toEqual({ observe: { new_error: { environments: ['preview'] } } });
  expect(Object.keys(workflow.jobs)).toEqual(['dispatch']);
  expect(job.environment).toBe('preview');
  expect(job.steps).toHaveLength(1);
});

it('passes the fingerprint through env, never inside the script', () => {
  expect(job.env).toEqual({ FINGERPRINT: '${{ observe.event.fingerprint.value }}' });
  expect(script).not.toContain('${{');
  // Nothing that would print the token.
  expect(script).not.toMatch(/set -x|curl[^\n]* -v\b|--verbose|--trace/);
});

// Runs the step with a fake curl that logs its arguments, one per line, and its stdin (the
// config with the token), then exits with `curlExit`.
function run(fingerprint: string, { curlExit = 0, token = 'fake-token' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'observe-new-error-'));
  const log = join(dir, 'curl.log');
  const stdin = join(dir, 'curl.stdin');
  writeFileSync(
    join(dir, 'curl'),
    `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${log}"\ncat > "${stdin}"\nexit ${curlExit}\n`,
    { mode: 0o755 },
  );
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      FINGERPRINT: fingerprint,
      GH_INTAKE_DISPATCH_TOKEN: token,
    },
  });
  const args = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  const config = existsSync(stdin) ? readFileSync(stdin, 'utf8') : '';
  rmSync(dir, { recursive: true, force: true });
  return { status: result.status, args, config };
}

it('starts observe-intake.yml on main with the fingerprint', () => {
  const { status, args, config } = run(FP);
  expect(status).toBe(0);
  expect(args).toContain(
    'https://api.github.com/repos/leopic/my-setlisfm/actions/workflows/observe-intake.yml/dispatches',
  );
  // The token only on stdin, never in the arguments (visible in ps).
  expect(config).toBe('header = "Authorization: Bearer fake-token"\n');
  expect(args.join(' ')).not.toContain('fake-token');
  expect(args).toEqual(expect.arrayContaining(['--config', '-', '--fail-with-body', '--retry']));
  expect(JSON.parse(args[args.indexOf('-d') + 1])).toEqual({
    ref: 'main',
    inputs: { fingerprint: FP },
  });
});

it('fails the run when GitHub refuses the call', () => {
  expect(run(FP, { curlExit: 22 }).status).not.toBe(0);
});

it('fails the run without calling GitHub when the token is missing', () => {
  const { status, args } = run(FP, { token: '' });
  expect(status).not.toBe(0);
  expect(args).toEqual([]);
});

it.each([
  '',
  'short',
  'a"b,"c":"d',
  `${FP}; curl evil`,
  'x'.repeat(129),
  'abcdefgh\nzzz',
  'abcdefgh\n',
])('starts nothing for the fingerprint %j', (fingerprint) => {
  const { status, args } = run(fingerprint);
  expect(status).toBe(1);
  expect(args).toEqual([]);
});
