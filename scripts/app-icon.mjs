#!/usr/bin/env node
// Builds the iOS app icon as an Icon Composer document (assets/AppIcon.icon), so iOS can
// show its light, dark, tinted and clear looks. The icon is "The Spine": a timeline, its past
// shows, the glowing "now" dot and two shows still to come. The first PNG was drawn from an
// SVG that was never committed; these shapes are measured from it, made bolder so they read
// at home-screen size.
//
// Layers are white shapes; icon.json colours them per look. Apple publishes no schema for
// icon.json: it follows the samples Icon Composer writes. Check every look without opening
// the app (Xcode 26+):
//   ictool assets/AppIcon.icon --export-image --output-file out.png --platform iOS \
//     --rendition Default|Dark|TintedLight|TintedDark|ClearLight|ClearDark \
//     --width 1024 --height 1024 --scale 1
// (ictool lives in Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables.)
//
// Usage: node scripts/app-icon.mjs [output.icon]   (default: assets/AppIcon.icon)
// iconDocument.test.ts fails when the committed icon and this script differ.
import { Buffer } from 'node:buffer';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const OUT =
  process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'AppIcon.icon');
const CX = 512;
const NOW_Y = 590;

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">\n${body}\n</svg>\n`;

const LAYERS = {
  // The past: the spine down to "now", the shows on it, the two latest with a tick.
  'past.svg': svg(
    [
      `<rect x="${CX - 6}" y="150" width="12" height="${NOW_Y - 150}" rx="6" fill="#fff"/>`,
      `<circle cx="${CX}" cy="228" r="16" fill="#fff"/>`,
      `<circle cx="${CX}" cy="308" r="18" fill="#fff"/>`,
      `<circle cx="${CX}" cy="398" r="22" fill="#fff"/>`,
      `<rect x="${CX - 62}" y="392" width="50" height="12" rx="6" fill="#fff"/>`,
      `<circle cx="${CX}" cy="482" r="26" fill="#fff"/>`,
      `<rect x="${CX - 66}" y="476" width="50" height="12" rx="6" fill="#fff"/>`,
    ].join('\n'),
  ),
  // Still to come: the rest of the spine and two open rings.
  'future.svg': svg(
    [
      `<rect x="${CX - 6}" y="${NOW_Y}" width="12" height="${716 - NOW_Y}" fill="#fff"/>`,
      `<rect x="${CX - 6}" y="742" width="12" height="${804 - 742}" fill="#fff"/>`,
      `<rect x="${CX - 6}" y="836" width="12" height="${873 - 836}" rx="6" fill="#fff"/>`,
      `<circle cx="${CX}" cy="726" r="20" fill="none" stroke="#fff" stroke-width="10"/>`,
      `<circle cx="${CX}" cy="820" r="16" fill="none" stroke="#fff" stroke-width="9"/>`,
    ].join('\n'),
  ),
  'now.svg': svg(`<circle cx="${CX}" cy="${NOW_Y}" r="52" fill="#fff"/>`),
};

// The light around "now". A PNG, because ictool drops SVG gradients: white, fading out from
// the dot, so the fill in icon.json can colour it.
const GLOW_RADIUS = 300;
function glowPng() {
  const size = 1024;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4); // filter byte 0, then RGBA
    for (let x = 0; x < size; x++) {
      const t = Math.min(1, Math.hypot(x + 0.5 - CX, y + 0.5 - NOW_Y) / GLOW_RADIUS);
      const alpha = Math.round(255 * (1 - t) ** 1.4);
      row.fill(255, 1 + x * 4, 4 + x * 4);
      row[4 + x * 4] = alpha;
    }
    rows.push(row);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const rgb = (hex, alpha = 1) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255).toFixed(5));
  return `srgb:${c.join(',')},${alpha.toFixed(5)}`;
};
const WHITE = rgb('#ffffff');

// One colour per look; the clear look follows the tinted one.
const solid = (light, dark, tinted = WHITE) => [
  { value: { solid: light } },
  { appearance: 'dark', value: { solid: dark } },
  { appearance: 'tinted', value: { solid: tinted } },
];

const BLUE = rgb('#0A84FF');

const layer = (name, fill, extra = {}, file = `${name}.svg`) => ({
  'fill-specializations': fill,
  'image-name': file,
  name,
  position: { scale: 1, 'translation-in-points': [0, 0] },
  ...extra,
});

const icon = {
  'fill-specializations': [
    { value: { 'linear-gradient': [rgb('#F7F7FC'), rgb('#DCDEEA')] } },
    { appearance: 'dark', value: { 'linear-gradient': [rgb('#1C1C30'), rgb('#0D0D1A')] } },
  ],
  // Front to back; each group is one depth level.
  groups: [
    {
      name: 'Now',
      layers: [layer('now', solid(BLUE, BLUE), { glass: true })],
      shadow: { kind: 'neutral', opacity: 0.4 },
      specular: true,
      translucency: { enabled: true, value: 0.2 },
    },
    {
      name: 'Glow',
      layers: [
        layer(
          'glow',
          solid(rgb('#0A84FF', 0.6), rgb('#0A84FF', 0.75), rgb('#ffffff', 0.5)),
          {},
          'glow.png',
        ),
      ],
      shadow: { kind: 'none', opacity: 0 },
      specular: false,
      translucency: { enabled: false, value: 0 },
    },
    {
      name: 'Timeline',
      layers: [
        layer('past', solid(rgb('#262640'), rgb('#6E6E8C'))),
        layer('future', solid(rgb('#262640', 0.45), rgb('#6E6E8C', 0.5), rgb('#ffffff', 0.5))),
      ],
      shadow: { kind: 'neutral', opacity: 0.3 },
      specular: true,
      translucency: { enabled: true, value: 0.4 },
    },
  ],
  'supported-platforms': { squares: ['iOS'] },
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'Assets'), { recursive: true });
for (const [name, body] of Object.entries(LAYERS)) writeFileSync(join(OUT, 'Assets', name), body);
writeFileSync(join(OUT, 'Assets', 'glow.png'), glowPng());
writeFileSync(join(OUT, 'icon.json'), `${JSON.stringify(icon, null, 2)}\n`);
process.stdout.write(`Wrote ${OUT}\n`);
