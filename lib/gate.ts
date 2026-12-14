// Output checks that mirror the sealed gate's file rows, run on the finished /output before main.ts exits, so a
// run that the scorer would refuse fails here with the reason. The scorer stays the authority; this only saves
// a submission. Pure standard library: it reads the PNG or JPEG header for a picture's size and never decodes it.

import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MAX_DASHBOARD_FILES = 400;
const MAX_DASHBOARD_BYTES = 4_194_304;
const MAX_SHOT_BYTES = 524_288;
const MAX_LONG_SIDE = 1440;
const MIN_SHORT_SIDE = 800;
const MAX_DOSSIER_BYTES = 1_572_864;
const TEXT_MAX_BYTES = 65_536;
const TEXT_FILE = /\.(?:html|css|js|json|mjs|svg|md|txt)$/;

/** Width and height of a PNG (IHDR) or JPEG (first start-of-frame marker), null when the bytes are neither. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length > 24 && png.every((b, i) => bytes[i] === b)) return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1]!;
      const length = view.getUint16(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
      at += 2 + length;
    }
  }
  return null;
}

function listFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((n) => !n.startsWith('.'))
    .sort();
}

/** Why the finished output directory would fail a gate row, or null when every file row passes. */
export function outputIssue(out: string): string | null {
  const dash = join(out, 'dashboard');
  const names = listFiles(dash);
  if (names.length > MAX_DASHBOARD_FILES) return `dashboard/ holds ${names.length} files, the gate takes at most ${MAX_DASHBOARD_FILES}`;
  let total = 0;
  let textBytes = 0;
  for (const name of names) {
    const path = join(dash, name);
    if (!NAME.test(name)) return `dashboard/${name}: a file name is letters, digits and . _ -`;
    if (!lstatSync(path).isFile()) return `dashboard/${name} is not a regular file`;
    const bytes = readFileSync(path);
    total += bytes.length;
    if (TEXT_FILE.test(name)) {
      textBytes += bytes.length;
      const hit = /https?:\/\//i.exec(bytes.toString('utf8'));
      if (hit !== null) return `dashboard/${name} names a network address (${hit[0]}): the page must render with no network`;
    }
  }
  if (total > MAX_DASHBOARD_BYTES) return `dashboard/ is ${total} bytes, the gate takes at most ${MAX_DASHBOARD_BYTES}`;
  for (const needed of ['index.html']) if (!names.includes(needed)) return `dashboard/ has no ${needed}`;
  if (!names.some((n) => n.endsWith('.css'))) return 'dashboard/ has no .css file';
  if (!names.some((n) => n.endsWith('.js'))) return 'dashboard/ has no .js file';
  if (textBytes > TEXT_MAX_BYTES - 2_000) return `dashboard source is ${textBytes} bytes: the judge reads at most ${TEXT_MAX_BYTES} of it, headers included, so part of it would be cut`;

  const shots = listFiles(join(out, 'screenshots'));
  if (shots.length < 3 || shots.length > 4) return `screenshots/ holds ${shots.length} images, the gate takes 3 or 4`;
  for (const name of shots) {
    const bytes = readFileSync(join(out, 'screenshots', name));
    if (bytes.length > MAX_SHOT_BYTES) return `screenshots/${name} is ${bytes.length} bytes, the gate takes at most ${MAX_SHOT_BYTES}`;
    const size = imageSize(bytes);
    if (size === null) return `screenshots/${name} is not a whole PNG or JPEG`;
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    if (long > MAX_LONG_SIDE || short < MIN_SHORT_SIDE) return `screenshots/${name} is ${size.width}x${size.height}: the long side may be at most ${MAX_LONG_SIDE} and the short side at least ${MIN_SHORT_SIDE}`;
  }

  const dossier = readFileSync(join(out, 'dossier.json'));
  if (dossier.length > MAX_DOSSIER_BYTES) return `dossier.json is ${dossier.length} bytes, the gate takes at most ${MAX_DOSSIER_BYTES}`;
  const again = Buffer.from(buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES }));
  if (!again.equals(dossier)) return 'dossier.json is not what buildDossier writes from this directory';
  return null;
}
