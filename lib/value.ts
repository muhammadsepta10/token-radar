// The value model. For a protocol that records no token it answers three things from the snapshot's own figures:
//   1. what a launch might be worth (a low / base / high fully diluted value),
//   2. what a depositor's slice of the airdrop might be worth per $1,000 (and how likely any airdrop is),
//   3. how far the radar trusts the answer (a confidence score and the inputs it did not have).
//
//   FDV(x) = peer Mcap/TVL(x) * TVL * tvl_quality * growth * age / float          x in {p25, p50, p75}
//   pool   = community_share * FDV(base)
//   per $1k = pool * depositor_share * 1000 / (TVL * dilution)
//
// growth comes from the 7-day TVL change, age from how long DefiLlama has tracked it with no token, and the
// peer ratios from live-token protocols of the same category. No protocol is named anywhere in this file.

import { DEPOSITOR_SHARE_OF_POOL, DILUTION_PER_GROWTH, FAMILIES, FLOAT_AT_LAUNCH, familyOf } from './assumptions.ts';
import type { Family } from './assumptions.ts';
import { choosePeers } from './peers.ts';
import type { PeerBasis, PeerTable } from './peers.ts';
import { daysBetween } from './snapshot.ts';
import type { Protocol } from './snapshot.ts';

export interface ValueModel {
  family: Family;
  peer_basis: PeerBasis;
  peer_n: number;
  category_n: number;
  ratio: { p25: number; p50: number; p75: number };
  tvl_quality: number;
  growth_factor: number;
  age_days: number | null;
  age_factor: number;
  spread: { low: number; high: number };
  float: number;
  fdv_low: number;
  fdv_base: number;
  fdv_high: number;
  fdv_to_tvl: number;
  community_share: number;
  pool_usd: number;
  depositor_share: number;
  dilution: number;
  per_1k_low: number;
  per_1k_base: number;
  per_1k_high: number;
  launch_prior: number;
  launch_p: number;
  launch_signals: string[];
  confidence: number;
  confidence_band: 'high' | 'medium' | 'low';
  missing: string[];
  tracked_since: string | null;
}

/** Inputs every row lacks because the sealed snapshot carries ten fields and none of these. */
export const ALWAYS_MISSING = ['fees and revenue', 'funding raised and investors', 'points program or airdrop confirmation', 'active users', 'TVL history past 7 days'];

/** Widening of the low and high ends when the ratios rest on fewer peers: thinner evidence, wider range. */
const SPREAD: Record<PeerBasis, { low: number; high: number }> = {
  category: { low: 1, high: 1 },
  blended: { low: 0.85, high: 1.2 },
  global: { low: 0.7, high: 1.4 },
};

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** 7-day TVL change in per cent to a value multiplier between 0.65 and 1.35; no report means no adjustment. */
export function growthFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return 1 + 0.35 * Math.tanh(change7d / 20);
}

/** Time with no token to a multiplier from 0.85 (new) toward 1.15 (years of accrued, unrewarded usage). */
export function ageFactor(ageDays: number | null): number {
  if (ageDays === null) return 1;
  return 0.85 + 0.3 * (1 - Math.exp(-(ageDays / 365) / 1.2));
}

function ageLaunchMod(ageDays: number | null): number {
  if (ageDays === null) return 1;
  if (ageDays < 90) return 0.7;
  if (ageDays < 365) return 1;
  if (ageDays < 900) return 1.15;
  return 0.8;
}

function formatYears(days: number): string {
  return days < 365 ? `${days} days` : `${(days / 365).toFixed(1)} years`;
}

export function valueProtocol(p: Protocol, peers: PeerTable, asOf: string): ValueModel {
  const fam = familyOf(p.category);
  const params = FAMILIES[fam];
  const pick = choosePeers(peers, p.category);
  const ageDays = daysBetween(p.listed_at, asOf);
  const growth = growthFactor(p.change_7d);
  const age = ageFactor(ageDays);
  const spread = SPREAD[pick.basis];
  const common = (p.tvl_usd * params.tvl_quality * growth * age) / FLOAT_AT_LAUNCH;
  const fdvBase = Math.max(1, Math.round(pick.p50 * common));
  const fdvLow = Math.max(1, Math.min(fdvBase, Math.round(pick.p25 * spread.low * common)));
  const fdvHigh = Math.max(fdvBase, Math.round(pick.p75 * spread.high * common));

  const dilution = 1 + (Math.max(0, p.change_7d ?? 0) / 100) * DILUTION_PER_GROWTH;
  const pool = params.community_share * fdvBase;
  const per1k = (fdv: number): number => (params.community_share * fdv * DEPOSITOR_SHARE_OF_POOL * 1000) / (p.tvl_usd * dilution);

  const growthMod = (p.change_7d ?? 0) > 10 ? 1.15 : (p.change_7d ?? 0) < -15 ? 0.85 : 1;
  const sizeMod = p.tvl_usd >= 250_000_000 ? 1.1 : p.tvl_usd < 20_000_000 ? 0.9 : 1;
  const launchP = clamp(params.launch_prior * ageLaunchMod(ageDays) * growthMod * sizeMod, 0.03, 0.6);

  const signals: string[] = [];
  if (ageDays !== null && ageDays < 365 && (p.change_7d ?? 0) > 5) signals.push(`Young (${formatYears(ageDays)}) and TVL up ${(p.change_7d ?? 0).toFixed(1)}% in 7 days: the profile of a protocol still buying growth`);
  if (ageDays !== null && ageDays >= 365 && ageDays < 900 && p.tvl_usd >= 100_000_000) signals.push(`${formatYears(ageDays)} of usage and $${Math.round(p.tvl_usd / 1e6)}M of TVL with no token recorded: a large unrewarded user base`);
  if (ageDays !== null && ageDays >= 900) signals.push(`Tracked for ${formatYears(ageDays)} with no token: either deliberately tokenless or very late, so the launch prior is cut`);
  if (pick.category_n >= 6) signals.push(`${pick.category_n} live-token peers in ${p.category ?? 'its category'} set a precedent for a launch`);
  else if (pick.category_n === 0) signals.push('No live-token peer in its category: valued off all peers, so the range is wide');
  if ((p.change_7d ?? 0) < -15) signals.push(`TVL fell ${Math.abs(p.change_7d ?? 0).toFixed(1)}% in 7 days: capital is leaving, which lowers the odds and the value`);
  if (fam === 'curator' || fam === 'rwa') signals.push('Much of the TVL is curated or issuer-held rather than the protocol\'s own users, so the TVL is discounted');

  const missing = [...ALWAYS_MISSING];
  let confidence = 78;
  if (pick.basis === 'blended') confidence -= 12;
  if (pick.basis === 'global') confidence -= 28;
  if (p.listed_at === null) {
    confidence -= 10;
    missing.push('listing date (age assumed neutral)');
  }
  if (p.change_7d === null) {
    confidence -= 6;
    missing.push('7-day TVL change (growth assumed neutral)');
  }
  if (p.tvl_usd < 20_000_000) confidence -= 8;
  if (params.tvl_quality < 0.7) confidence -= 8;
  if (ageDays !== null && ageDays < 90) confidence -= 6;
  confidence = clamp(Math.round(confidence), 10, 90);

  return {
    family: fam,
    peer_basis: pick.basis,
    peer_n: pick.n,
    category_n: pick.category_n,
    ratio: { p25: pick.p25, p50: pick.p50, p75: pick.p75 },
    tvl_quality: params.tvl_quality,
    growth_factor: growth,
    age_days: ageDays,
    age_factor: age,
    spread,
    float: FLOAT_AT_LAUNCH,
    fdv_low: fdvLow,
    fdv_base: fdvBase,
    fdv_high: fdvHigh,
    fdv_to_tvl: fdvBase / p.tvl_usd,
    community_share: params.community_share,
    pool_usd: Math.round(pool),
    depositor_share: DEPOSITOR_SHARE_OF_POOL,
    dilution,
    per_1k_low: per1k(fdvLow),
    per_1k_base: per1k(fdvBase),
    per_1k_high: per1k(fdvHigh),
    launch_prior: params.launch_prior,
    launch_p: launchP,
    launch_signals: signals,
    confidence,
    confidence_band: confidence >= 65 ? 'high' : confidence >= 45 ? 'medium' : 'low',
    missing,
    tracked_since: p.listed_at,
  };
}
