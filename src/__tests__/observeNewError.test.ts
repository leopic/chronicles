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
    { environment?: string; env?: Record<string, string>; steps: { run?: string }[] }
  >;
};
const workflow = parse(
  readFileSync(join(__dirname, '../../.eas/workflows/observe-new-error.yml'), 'utf8'),
) as Workflow;
const job = workflow.jobs.dispatch;
const script = job.steps[0].run ?? '';
const FP = '7c48cb4d849a3cb7d9132315fc00c185a3e9956ebee122f7048a2844a6408cf7';

it('runs only for new error groups of the preview app on iOS', () => {
  expect(workflow.on).toEqual({
    observe: { new_error: { environments: ['preview'], platforms: ['ios'] } },
  });
  expect(Object.keys(workflow.jobs)).toEqual(['dispatch']);
  expect(job.environment).toBe('preview');
});

it('passes the fingerprint through env, never inside the script', () => {
  expect(job.env).toEqual({ FINGERPRINT: '${{ observe.event.fingerprint.value }}' });
  expect(script).not.toContain('${{');
});

// Runs the step with a fake curl that logs one argument per line.
function run(fingerprint: string) {
  const dir = mkdtempSync(join(tmpdir(), 'observe-new-error-'));
  const log = join(dir, 'curl.log');
  writeFileSync(join(dir, 'curl'), `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > "${log}"\n`, {
    mode: 0o755,
  });
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      FINGERPRINT: fingerprint,
      GH_INTAKE_DISPATCH_TOKEN: 'fake-token',
    },
  });
  const args = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  rmSync(dir, { recursive: true, force: true });
  return { status: result.status, args };
}

it('starts observe-intake.yml on main with the fingerprint', () => {
  const { status, args } = run(FP);
  expect(status).toBe(0);
  expect(args).toContain(
    'https://api.github.com/repos/leopic/my-setlisfm/actions/workflows/observe-intake.yml/dispatches',
  );
  expect(args).toContain('Authorization: Bearer fake-token');
  expect(JSON.parse(args[args.indexOf('-d') + 1])).toEqual({
    ref: 'main',
    inputs: { fingerprint: FP },
  });
});

it.each(['', 'short', 'a"b,"c":"d', `${FP}; curl evil`, 'x'.repeat(129)])(
  'starts nothing for the fingerprint %j',
  (fingerprint) => {
    const { status, args } = run(fingerprint);
    expect(status).toBe(1);
    expect(args).toEqual([]);
  },
);
