import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

// Each ship-main run costs EAS CI/CD minutes, so it runs only when started by hand. A push
// or schedule trigger would ship (and bill) on its own.
it('ships main only when started by hand', () => {
  const shipMain = parse(
    readFileSync(join(__dirname, '../../.eas/workflows/ship-main.yml'), 'utf8'),
  ) as { on: Record<string, unknown> };
  expect(Object.keys(shipMain.on)).toEqual(['workflow_dispatch']);
});
