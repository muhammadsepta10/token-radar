// Board assembly: pick the protocols worth scoring, value and plan each one, rank by implied value (the gate's
// rule: rank 1 is the most valuable), then add the farm-priority score that tells a reader which plan to start
// with once cost, time and confidence are weighed in. Also holds the same checks the sealed gate runs.

import { FAMILIES } from './assumptions.ts';
import { planFarm } from './farm.ts';
import type { FarmPlan } from './farm.ts';
import { buildPeers } from './peers.ts';
import type { PeerTable } from './peers.ts';
import { derivativeReason, isLivePeer, recordsNoToken } from './snapshot.ts';
import type { Protocol, Snapshot } from './snapshot.ts';
import { valueProtocol } from './value.ts';
import type { ValueModel } from './value.ts';

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  /** Extra fields the dashboard reads; the gate allows extra keys. */
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  watchlist: boolean;
  token_status: 'no token recorded';
  value: ValueModel;
  plan: Omit<FarmPlan, 'steps'>;
  priority: number;
  priority_rank: number;
  grade: 'A' | 'B' | 'C' | 'D';
}

export interface SetAside {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number | null;
  symbol: string | null;
  reason: string;
}

export interface Radar {
  rows: BoardRow[];
  peers: PeerTable;
  set_aside: SetAside[];
  counts: { protocols: number; no_token: number; watchlist: number; early: number; live_peers: number; derivative: number; token_recorded_no_mcap: number };
}

/** Lowest TVL an early (below-the-floor) protocol may have to be scored: the snapshot's own lower bound is $5M. */
const EARLY_MIN_TVL = 5_000_000;
/** Multiplier on the priority blend of a plan with no positive expected value. */
const NEGATIVE_EV_PENALTY = 0.75;

/** Percentile position (0 to 1) of each value within a list, ties sharing the lower rank. */
function percentRanks(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(values.length).fill(0);
  const denom = Math.max(1, values.length - 1);
  order.forEach((entry, at) => {
    out[entry.i] = at / denom;
  });
  return out;
}

/**
 * Letter grade of a plan by its payoff multiple, expected payout over total cost. A: 1.6x or more. B: pays for
 * itself (1.0x). C: covers at least half its cost. D: the stated assumptions say it loses money.
 */
function gradeOf(r: BoardRow): 'A' | 'B' | 'C' | 'D' {
  const multiple = r.plan.gross_ev_usd / r.plan.total_cost_usd;
  if (multiple >= 1.6) return 'A';
  if (multiple >= 1) return 'B';
  return multiple >= 0.5 ? 'C' : 'D';
}

export function buildRadar(snapshot: Snapshot): Radar {
  const peers = buildPeers(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const candidates: Protocol[] = [];
  const setAside: SetAside[] = [];
  let derivative = 0;
  let tokenRecordedNoMcap = 0;
  for (const p of snapshot.protocols) {
    if (watch.has(p.slug)) {
      candidates.push(p);
      continue;
    }
    if (isLivePeer(p)) {
      setAside.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, symbol: p.symbol, reason: 'its token trades (market cap in the snapshot): a peer for the value model, not a launch to come' });
      continue;
    }
    if (!recordsNoToken(p)) {
      tokenRecordedNoMcap++;
      continue;
    }
    if (derivativeReason(p) !== null) {
      derivative++;
      continue;
    }
    if (p.tvl_usd >= EARLY_MIN_TVL) candidates.push(p);
  }

  const rows: BoardRow[] = candidates.map((p) => {
    const value = valueProtocol(p, peers, snapshot.as_of);
    const plan = planFarm(p, value);
    const { steps, ...planRest } = plan;
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: value.fdv_base,
      farm_steps: steps,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      watchlist: watch.has(p.slug),
      token_status: 'no token recorded' as const,
      value,
      plan: planRest,
      priority: 0,
      priority_rank: 0,
      grade: 'D' as const,
    };
  });

  // Rank by implied value; ties break on TVL then slug so two runs write the same bytes.
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });

  // Farm priority: expected value per dollar at work, per hour spent, and how far the inputs can be trusted.
  const perDollar = percentRanks(rows.map((r) => r.plan.ev_per_dollar));
  const perHour = percentRanks(rows.map((r) => r.plan.ev_per_hour));
  rows.forEach((r, i) => {
    const blend = 0.4 * perDollar[i]! + 0.3 * perHour[i]! + 0.3 * (r.value.confidence / 90);
    // A plan whose expected payout does not cover its cost is cut by a quarter, so every plan that pays outranks the ones that do not.
    r.priority = Math.round(100 * blend * (r.plan.net_ev_usd > 0 ? 1 : NEGATIVE_EV_PENALTY));
  });
  const byPriority = [...rows].sort((a, b) => b.priority - a.priority || a.rank - b.rank);
  byPriority.forEach((r, i) => {
    r.priority_rank = i + 1;
    r.grade = gradeOf(r);
  });

  setAside.sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || (a.slug < b.slug ? -1 : 1));
  const livePeers = snapshot.protocols.filter(isLivePeer).length;
  return {
    rows,
    peers,
    set_aside: setAside,
    counts: {
      protocols: snapshot.protocols.length,
      no_token: snapshot.protocols.filter(recordsNoToken).length,
      watchlist: snapshot.watchlist.length,
      early: rows.length - snapshot.watchlist.length,
      live_peers: livePeers,
      derivative,
      token_recorded_no_mcap: tokenRecordedNoMcap,
    },
  };
}

/** The sealed gate's own rules for board.json, run before anything is written: null when the board passes. */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `${rows.length} rows: the gate takes 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  const values = new Set<number>();
  for (const r of rows) {
    if (!known.has(r.slug)) return `${r.slug} is not a protocol of the snapshot`;
    if (seen.has(r.slug)) return `${r.slug} appears twice`;
    seen.add(r.slug);
    if (r.name.trim() === '') return `${r.slug} has no name`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug}: implied value ${r.implied_value_usd} is not a whole dollar amount in range`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps, the gate takes 3 to 12`;
    for (const s of r.farm_steps) {
      const n = s.trim().length;
      if (n < 20 || n > 600) return `${r.slug}: a farm step is ${n} characters, the gate takes 20 to 600`;
    }
    values.add(r.implied_value_usd);
  }
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i]!.rank !== i + 1) return `ranks are not exactly 1 to ${rows.length}`;
    if (i > 0 && sorted[i]!.implied_value_usd > sorted[i - 1]!.implied_value_usd) return `${sorted[i]!.slug} outranks nothing: its value rises with rank`;
  }
  if (values.size < 2) return 'every implied value is the same';
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  return null;
}

/** Model labels the dashboard needs per family, so the page never repeats the table. */
export function familyLabels(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, params] of Object.entries(FAMILIES)) out[key] = params.label;
  return out;
}
