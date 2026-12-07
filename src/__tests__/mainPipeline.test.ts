import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { parse } from 'yaml';

// main.yml is everything a push to main starts, as one run: CI, Expo Doctor, closing the agent's
// issue, then the release and its OTA update. The release must wait for green checks.

type Job = {
  uses?: string;
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  secrets?: unknown;
  concurrency?: unknown;
  outputs?: Record<string, string>;
  steps?: { id?: string; run?: string; env?: Record<string, string> }[];
};
type Workflow = { on: Record<string, unknown>; permissions?: unknown; concurrency?: unknown };

const dir = join(__dirname, '../../.github/workflows');
const read = (file: string) => parse(readFileSync(join(dir, file), 'utf8')) as Workflow;
const main = parse(readFileSync(join(dir, 'main.yml'), 'utf8')) as Workflow & {
  jobs: Record<string, Job>;
};

it('runs every push in full, and only one release at a time, never cancelled', () => {
  expect(main.on).toEqual({ push: { branches: ['main'] } });
  expect(main.permissions).toEqual({});
  // A run-wide group would drop a middle push's run, with its issue close and Expo Doctor.
  expect(main.concurrency).toBeUndefined();
  for (const [id, job] of Object.entries(main.jobs))
    if (id !== 'release') expect(job.concurrency).toBeUndefined();
  // The called stages cancel older runs on PRs only.
  for (const [file, name] of [
    ['ci.yml', 'ci'],
    ['expo-doctor.yml', 'expo-doctor'],
  ])
    expect(read(file).concurrency).toEqual({
      group: `${name}-\${{ github.event_name == 'pull_request' && github.ref || github.run_id }}`,
      'cancel-in-progress': true,
    });
  // A cancelled release could stop an OTA in the middle.
  expect(main.jobs.release.concurrency).toEqual({ group: 'release', 'cancel-in-progress': false });
});

it('calls every stage that used to start on its own push', () => {
  expect(main.jobs.ci.uses).toBe('./.github/workflows/ci.yml');
  expect(main.jobs['expo-doctor'].uses).toBe('./.github/workflows/expo-doctor.yml');
  expect(main.jobs['close-agent-issue'].uses).toBe('./.github/workflows/agent-close-issue.yml');
  expect(main.jobs.release.uses).toBe('./.github/workflows/release.yml');
  // No other workflow starts on a push, so nothing runs outside this graph.
  const others = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f) && f !== 'main.yml');
  for (const file of others) expect(Object.keys(read(file).on ?? {})).not.toContain('push');
  expect(Object.keys(read('release.yml').on)).toEqual(['workflow_call']);
});

it('releases only after green checks, and never from a cancelled run', () => {
  const release = main.jobs.release;
  expect(release.needs).toEqual(['ci', 'changes', 'expo-doctor']);
  expect(release.if).toBe(
    "!cancelled() && needs.ci.result == 'success' && needs.changes.result == 'success' && " +
      "(needs.expo-doctor.result == 'success' || needs.expo-doctor.result == 'skipped')",
  );
  expect(main.jobs['expo-doctor'].needs).toBe('changes');
  expect(main.jobs['expo-doctor'].if).toBe("needs.changes.outputs.deps == 'true'");
});

// Without `inherit` a called job sees none of its environment's secrets (#268). Only the stages
// that use one get them; CI and Expo Doctor run the PR's code and must get none.
it('grants each stage only what it had, and secrets only where an environment needs them', () => {
  expect(main.jobs.release.secrets).toBe('inherit');
  expect(main.jobs['close-agent-issue'].secrets).toBe('inherit');
  for (const id of ['ci', 'changes', 'expo-doctor']) expect(main.jobs[id].secrets).toBeUndefined();
  expect(main.jobs.ci.permissions).toEqual({ contents: 'read' });
  expect(main.jobs['expo-doctor'].permissions).toEqual({ contents: 'read' });
  expect(main.jobs.release.permissions).toEqual({ contents: 'read' });
  expect(main.jobs['close-agent-issue'].permissions).toEqual({
    contents: 'read',
    'pull-requests': 'read',
  });
});

it('only main.yml calls the release and the close-issue workflow', () => {
  const callers = (target: string) =>
    readdirSync(dir).filter((f) =>
      readFileSync(join(dir, f), 'utf8').includes(`uses: ./.github/workflows/${target}`),
    );
  expect(callers('release.yml')).toEqual(['main.yml']);
  expect(callers('agent-close-issue.yml')).toEqual(['main.yml']);
});

describe('dependency changes', () => {
  const step = main.jobs.changes.steps?.find((s) => s.id === 'diff');
  const doctorPaths = (read('expo-doctor.yml').on.pull_request as { paths: string[] }).paths;

  it('watches the same files as expo-doctor.yml on PRs', () => {
    expect(step?.run).toContain(`-- ${doctorPaths.join(' ')};`);
  });

  // Inside a hook GIT_DIR points at this repo; spawnSync would pass `undefined` as text.
  const cleanEnv = () => {
    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_INDEX_FILE;
    return env;
  };

  // Runs the step in a temp repo with two commits; returns what it wrote.
  function deps(changed: string, before: (first: string) => string) {
    const repo = mkdtempSync(join(tmpdir(), 'main-deps-'));
    const git = (...args: string[]) =>
      spawnSync(
        'git',
        ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args],
        {
          cwd: repo,
          encoding: 'utf8',
          env: cleanEnv(),
        },
      ).stdout.trim();
    git('init', '-q');
    writeFileSync(join(repo, 'package.json'), '{}');
    writeFileSync(join(repo, 'README.md'), 'a');
    git('add', '.');
    git('commit', '-qm', 'one');
    const first = git('rev-parse', 'HEAD');
    writeFileSync(join(repo, changed), 'changed');
    git('add', '.');
    git('commit', '-qm', 'two');
    const output = join(repo, 'output');
    writeFileSync(output, '');
    spawnSync('bash', ['-c', step?.run ?? ''], {
      cwd: repo,
      env: {
        ...cleanEnv(),
        BEFORE: before(first),
        GITHUB_OUTPUT: output,
      },
    });
    const written = readFileSync(output, 'utf8').trim();
    rmSync(repo, { recursive: true, force: true });
    return written;
  }

  it('says true only when a dependency file changed', () => {
    expect(deps('package.json', (first) => first)).toBe('deps=true');
    expect(deps('README.md', (first) => first)).toBe('deps=false');
  });

  it('says true when there is no usable commit before the push', () => {
    expect(deps('README.md', () => '0000000000000000000000000000000000000000')).toBe('deps=true');
    expect(deps('README.md', () => '')).toBe('deps=true');
  });
});
