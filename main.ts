// Token launch radar for make.fun's token-radar-01 bounty (Node 22, standard library only, no network).
//
//   node main.ts --input <snapshot.json | dir> --output <dir>      (defaults: /input and /output)
//
// It reads the sealed protocol snapshot, values every protocol that records no token with the peer model in
// lib/, writes the ranked board to board.json and the dashboard's data to data.js, copies dashboard/ and
// screenshots/ beside them and writes dossier.json last with the vendored make.fun library. Nothing in the
// output depends on the clock or the machine, so two runs write the same bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, FARM_WEEKS, FLOAT_AT_LAUNCH, DEPOSITOR_SHARE_OF_POOL, HOURLY_VALUE_USD, CAPITAL_COST_APY, DILUTION_PER_GROWTH, GAS_USD, DEFAULT_GAS_USD } from './lib/assumptions.ts';
import { boardIssue, buildRadar, familyLabels } from './lib/board.ts';
import type { Radar } from './lib/board.ts';
import { outputIssue } from './lib/gate.ts';
import { parseSnapshot } from './lib/snapshot.ts';
import type { Snapshot } from './lib/snapshot.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The gate's caps (reference/gate.json): the text cap shapes the dossier's bytes, the others only refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

/** JSON with floats cut to 6 significant digits: smaller files, and the same text every run. */
function compactJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(6)) : v));
}

/** The object the dashboard reads: counts, the live assumptions, the peer table and every row with its model. */
function dashboardData(snapshot: Snapshot, radar: Radar): unknown {
  const peerRows = [...radar.peers.categories.entries()].map(([category, s]) => ({ category, ...s }));
  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    counts: radar.counts,
    assumptions: {
      float_at_launch: FLOAT_AT_LAUNCH,
      depositor_share: DEPOSITOR_SHARE_OF_POOL,
      weeks: FARM_WEEKS,
      hourly_value_usd: HOURLY_VALUE_USD,
      capital_cost_apy: CAPITAL_COST_APY,
      dilution_per_growth: DILUTION_PER_GROWTH,
      default_gas_usd: DEFAULT_GAS_USD,
      gas_usd: GAS_USD,
      families: FAMILIES,
      family_labels: familyLabels(),
    },
    peers: { global: radar.peers.global, categories: peerRows },
    set_aside: radar.set_aside.slice(0, 60),
    rows: radar.rows,
  };
}

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

function fail(message: string, code = 1): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input`, 2);
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${compactJson({ rows: radar.rows })}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR = ${compactJson(dashboardData(snapshot, radar))};\n`);

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) fail(`screenshots/ holds ${shots.length} image(s): hand in 3, the board, a detail view and a filtered view`);
for (const name of shots) if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);

// The dossier goes last: the scorer rebuilds it from this directory and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS }));

// The same file rows the sealed gate runs, so a run the scorer would refuse stops here with the reason.
const outIssue = outputIssue(out);
if (outIssue !== null) fail(`the output would fail the gate: ${outIssue}`);

const c = radar.counts;
const money = (x: number): string => (x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : `$${(x / 1e6).toFixed(1)}M`);
const best = [...radar.rows].sort((a, b) => a.priority_rank - b.priority_rank).slice(0, 5);
process.stdout.write(
  `token radar: ${c.protocols} protocols, ${c.no_token} record no token, ${c.watchlist} on the watchlist, ${radar.rows.length} rows scored (${c.early} early), ${c.live_peers} live-token peers\n` +
    `token radar: top by value ${radar.rows
      .slice(0, 3)
      .map((r) => `${r.name} ${money(r.implied_value_usd)}`)
      .join(', ')}; best farms ${best.map((r) => `${r.name} (${r.grade}, net ${Math.round(r.plan.net_ev_usd)})`).join(', ')}\n` +
    `token radar: wrote board.json, data.js, dashboard/, screenshots/ (${shots.length}) and dossier.json to ${out}\n`,
);
