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

describe('Maestro flows', () => {
  // iOS 27 asks 'Open in "Chronicles"?' before it opens a link, and the alert covers the app.
  it('answer the iOS alert right after every link they open', () => {
    let links = 0;
    for (const flow of flows) {
      const list = steps(flow);
      list.forEach((step, i) => {
        if (typeof step === 'object' && step && 'openLink' in step) {
          links++;
          expect([flow, list[i + 1]]).toEqual([flow, { runFlow: 'subflows/confirm-link.yaml' }]);
        }
      });
    }
    expect(links).toBeGreaterThan(0);
  });

  it('run only subflows that exist', () => {
    for (const flow of flows) {
      for (const [, target] of read(flow).matchAll(/runFlow: (\S+\.yaml)/g)) {
        expect([flow, existsSync(join(maestro, target))]).toEqual([flow, true]);
      }
    }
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
