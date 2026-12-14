// The peer table: protocols whose token already trades (the snapshot gives them a market cap) teach the model
// what the market pays per dollar of TVL, category by category. Pre-token protocols are valued off that table,
// never off names, and the table is the line the board draws between "token trades" and "token still to come".

import { isLivePeer } from './snapshot.ts';
import type { Protocol } from './snapshot.ts';

export interface PeerStat {
  /** Peers behind the figures. */
  n: number;
  /** Market cap per dollar of TVL at the 25th, 50th and 75th percentile of the peers. */
  p25: number;
  p50: number;
  p75: number;
}

export type PeerBasis = 'category' | 'blended' | 'global';

export interface PeerChoice extends PeerStat {
  basis: PeerBasis;
  /** Peers in the protocol's own category, whatever basis was used. */
  category_n: number;
}

export interface PeerTable {
  global: PeerStat;
  categories: Map<string, PeerStat>;
}

/** Peers needed in a category before it speaks for itself. */
const FULL_WEIGHT_PEERS = 6;
/** Pseudo-count of the global table blended into a thin category: weight on the category is n / (n + this). */
const BLEND_PRIOR = 4;
/** A ratio outside this band is a thin float or a dead token, not a price the market pays. */
const RATIO_FLOOR = 0.002;
const RATIO_CEIL = 20;

/** Linear-interpolated quantile of an ascending list. */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

function statOf(ratios: number[]): PeerStat {
  const sorted = [...ratios].sort((a, b) => a - b);
  return { n: sorted.length, p25: quantile(sorted, 0.25), p50: quantile(sorted, 0.5), p75: quantile(sorted, 0.75) };
}

export function buildPeers(protocols: Protocol[]): PeerTable {
  const all: number[] = [];
  const grouped = new Map<string, number[]>();
  for (const p of protocols) {
    if (!isLivePeer(p) || p.category === null) continue;
    const ratio = Math.min(RATIO_CEIL, Math.max(RATIO_FLOOR, p.mcap_usd! / p.tvl_usd));
    all.push(ratio);
    const list = grouped.get(p.category) ?? [];
    list.push(ratio);
    grouped.set(p.category, list);
  }
  const categories = new Map<string, PeerStat>();
  for (const [name, ratios] of [...grouped.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) categories.set(name, statOf(ratios));
  return { global: statOf(all), categories };
}

function blendLog(cat: number, glob: number, weight: number): number {
  return Math.exp(weight * Math.log(cat) + (1 - weight) * Math.log(glob));
}

/** Pick the ratios a protocol of this category is valued with: its own peers, a blend with all peers, or all peers alone. */
export function choosePeers(table: PeerTable, category: string | null): PeerChoice {
  const own = category === null ? undefined : table.categories.get(category);
  const n = own?.n ?? 0;
  if (own !== undefined && n >= FULL_WEIGHT_PEERS) return { ...own, basis: 'category', category_n: n };
  if (own !== undefined && n >= 2) {
    const w = n / (n + BLEND_PRIOR);
    const g = table.global;
    return {
      n,
      p25: blendLog(own.p25, g.p25, w),
      p50: blendLog(own.p50, g.p50, w),
      p75: blendLog(own.p75, g.p75, w),
      basis: 'blended',
      category_n: n,
    };
  }
  return { ...table.global, basis: 'global', category_n: n };
}
