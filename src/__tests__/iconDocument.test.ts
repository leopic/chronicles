import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// The iOS icon is an Icon Composer document (light, dark, tinted and clear looks), made by
// scripts/app-icon.mjs. Expo copies it into the native project on prebuild.

const root = join(__dirname, '../..');
const iconDir = join(root, 'assets/AppIcon.icon');

type Specialization = { appearance?: string; value: unknown };
type IconJson = {
  groups: { layers: { 'image-name': string; 'fill-specializations': Specialization[] }[] }[];
};

// A PNG's header and pixels. The compressed bytes can differ between zlib builds (an arm64
// Mac against an x64 runner), the pixels can't.
function pngPixels(file: Buffer): Buffer {
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString('ascii', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') parts.unshift(data);
    if (type === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const [header, ...idat] = parts;
  return Buffer.concat([header, inflateSync(Buffer.concat(idat))]);
}

function contents(path: string): Buffer {
  const file = readFileSync(path);
  return path.endsWith('.png') ? pngPixels(file) : file;
}

function readIcon(dir: string): IconJson {
  return JSON.parse(readFileSync(join(dir, 'icon.json'), 'utf8'));
}

it('gives iOS the Icon Composer document', () => {
  let config: { expo: { ios: { icon: string } } } | undefined;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    config = require('../../app.config.js');
  });
  // The name stays AppIcon, so the native icon setting doesn't change.
  expect(config?.expo.ios.icon).toBe('./assets/AppIcon.icon');
  expect(existsSync(join(iconDir, 'icon.json'))).toBe(true);
});

it('has every layer image icon.json names, and nothing else', () => {
  const named = readIcon(iconDir).groups.flatMap((group) =>
    group.layers.map((layer) => layer['image-name']),
  );
  expect(readdirSync(join(iconDir, 'Assets')).sort()).toEqual([...named].sort());
});

it('colours every layer for the light, dark and tinted looks', () => {
  for (const group of readIcon(iconDir).groups) {
    for (const layer of group.layers) {
      const looks = layer['fill-specializations'].map((s) => s.appearance ?? 'light');
      expect({ layer: layer['image-name'], looks }).toEqual({
        layer: layer['image-name'],
        looks: ['light', 'dark', 'tinted'],
      });
    }
  }
});

it('matches what scripts/app-icon.mjs makes', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'app-icon-')), 'AppIcon.icon');
  try {
    execFileSync(process.execPath, [join(root, 'scripts/app-icon.mjs'), out]);
    const files = (dir: string) => [
      'icon.json',
      ...readdirSync(join(dir, 'Assets')).map((f) => `Assets/${f}`),
    ];
    expect(files(out)).toEqual(files(iconDir));
    for (const file of files(iconDir)) {
      expect({
        file,
        same: contents(join(out, file)).equals(contents(join(iconDir, file))),
      }).toEqual({
        file,
        same: true,
      });
    }
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true });
  }
});
