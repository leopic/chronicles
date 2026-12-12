import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

// The Maestro flows (.maestro/*.yaml) run on a simulator, so CI only checks them on native PRs.
// These checks catch a broken flow file on every PR.

const maestro = join(__dirname, '../../.maestro');
const flows = readdirSync(maestro).filter((f) => f.endsWith('.yaml'));
const read = (file: string) => readFileSync(join(maestro, file), 'utf8');

// A flow file is a header, `---`, then the steps.
const steps = (file: string): unknown[] => parse(read(file).split(/^---$/m)[1]);
const isStep = (step: unknown, name: string): step is Record<string, unknown> =>
  typeof step === 'object' && step !== null && name in step;

describe('Maestro flows', () => {
  // iOS 27 asks 'Open in "Chronicles"?' before it opens a link, and the alert covers the app.
  // On a slow runner the first link after launch can also get lost, so each one is retried until
  // its screen shows.
  it('open every link in a retry: link, answer the iOS alert, wait for the screen', () => {
    let links = 0;
    for (const flow of flows) {
      const top = steps(flow);
      expect([flow, top.some((s) => isStep(s, 'openLink'))]).toEqual([flow, false]);
      for (const step of top) {
        if (!isStep(step, 'retry')) continue;
        const { maxRetries, commands } = step.retry as { maxRetries: number; commands: unknown[] };
        if (!commands.some((s) => isStep(s, 'openLink'))) continue;
        links++;
        expect([flow, maxRetries]).toEqual([flow, 2]);
        expect([flow, Object.keys(commands[0] as object)]).toEqual([flow, ['openLink']]);
        expect([flow, commands[1]]).toEqual([flow, { runFlow: 'subflows/confirm-link.yaml' }]);
        expect([flow, Object.keys(commands[2] as object)]).toEqual([flow, ['extendedWaitUntil']]);
        expect(commands).toHaveLength(3);
      }
    }
    expect(links).toBe(flows.filter((f) => read(f).includes('openLink')).length);
    expect(links).toBeGreaterThan(0);
  });

  it('run only subflows that exist', () => {
    for (const flow of flows) {
      for (const [, target] of read(flow).matchAll(/runFlow: (\S+\.yaml)/g)) {
        expect([flow, existsSync(join(maestro, target))]).toEqual([flow, true]);
      }
    }
  });

  it('go back through the shared subflow, not the iOS button', () => {
    for (const flow of flows) {
      expect([flow, read(flow).includes('BackButton')]).toEqual([flow, false]);
    }
  });

  it('go back with the bar button on iOS and the system back on Android', () => {
    const list = steps('subflows/back.yaml') as {
      runFlow: { when: { platform: string }; commands: unknown[] };
    }[];
    const byPlatform = Object.fromEntries(
      list.map((s) => [s.runFlow.when.platform, s.runFlow.commands]),
    );
    expect(byPlatform).toEqual({ iOS: [{ tapOn: { id: 'BackButton' } }], Android: ['back'] });
  });

  it('tap Open on iOS only, and go on when there is no alert', () => {
    expect(steps('subflows/confirm-link.yaml')).toEqual([
      {
        runFlow: {
          when: { platform: 'iOS' },
          commands: [{ tapOn: { text: 'Open', optional: true } }],
        },
      },
    ]);
  });
});
