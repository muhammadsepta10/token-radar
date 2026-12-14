// Every constant the radar's value and farm models lean on, in one place. main.ts ships this table to the
// dashboard (data.js), so the methodology panel prints the live numbers and cannot drift from the code.
// None of these figures is in the sealed snapshot: they are the radar's stated assumptions, tunable here.

export type Family = 'lending' | 'dex' | 'derivs' | 'yield' | 'curator' | 'rwa' | 'basis' | 'restake' | 'chain' | 'other';

export interface FamilyParams {
  label: string;
  /** Share of total token supply a launch would plausibly give to the community airdrop. */
  community_share: number;
  /** Prior chance of a token launch within 12 months for a protocol of this kind with no token yet. */
  launch_prior: number;
  /** Fraction of the protocol's TVL that is its own users' risk capital (curated and issuer-held balances count less). */
  tvl_quality: number;
  /** Chance an honest single-wallet farmer's allocation is cut by sybil filters, minimum-activity bars or caps. */
  sybil_haircut: number;
  setup_hours: number;
  weekly_hours: number;
  onboard_txs: number;
  weekly_txs: number;
  /** What locks the capital or limits an exit, in plain words. */
  lockup: string;
}

export const FAMILIES: Record<Family, FamilyParams> = {
  lending: { label: 'Lending & CDP', community_share: 0.15, launch_prior: 0.25, tvl_quality: 1.0, sybil_haircut: 0.25, setup_hours: 0.75, weekly_hours: 0.25, onboard_txs: 4, weekly_txs: 1, lockup: 'None on supply; borrow health factor needs watching' },
  dex: { label: 'DEX & liquidity', community_share: 0.18, launch_prior: 0.25, tvl_quality: 1.0, sybil_haircut: 0.35, setup_hours: 1, weekly_hours: 0.75, onboard_txs: 5, weekly_txs: 4, lockup: 'None on swaps; LP positions carry impermanent loss' },
  derivs: { label: 'Derivatives & options', community_share: 0.2, launch_prior: 0.33, tvl_quality: 0.9, sybil_haircut: 0.35, setup_hours: 1, weekly_hours: 1.25, onboard_txs: 5, weekly_txs: 8, lockup: 'Margin can be liquidated; vault epochs can lock funds for days' },
  yield: { label: 'Yield & vaults', community_share: 0.12, launch_prior: 0.2, tvl_quality: 0.85, sybil_haircut: 0.2, setup_hours: 0.5, weekly_hours: 0.15, onboard_txs: 3, weekly_txs: 1, lockup: 'Withdrawal queues or epochs of 1 to 14 days are common' },
  curator: { label: 'Curators & allocators', community_share: 0.1, launch_prior: 0.12, tvl_quality: 0.35, sybil_haircut: 0.15, setup_hours: 0.5, weekly_hours: 0.1, onboard_txs: 3, weekly_txs: 0, lockup: 'Vault withdrawal depends on the underlying markets having liquidity' },
  rwa: { label: 'Real-world assets', community_share: 0.08, launch_prior: 0.12, tvl_quality: 0.6, sybil_haircut: 0.15, setup_hours: 1.5, weekly_hours: 0.1, onboard_txs: 3, weekly_txs: 0, lockup: 'KYC gates and redemption windows; some products settle T+1 to T+7' },
  basis: { label: 'Basis & synthetic dollars', community_share: 0.15, launch_prior: 0.22, tvl_quality: 0.8, sybil_haircut: 0.2, setup_hours: 0.5, weekly_hours: 0.15, onboard_txs: 3, weekly_txs: 1, lockup: 'Unstake cooldown of 1 to 7 days; funding-rate regimes move the yield' },
  restake: { label: 'Restaking & staking', community_share: 0.15, launch_prior: 0.33, tvl_quality: 0.9, sybil_haircut: 0.2, setup_hours: 0.75, weekly_hours: 0.2, onboard_txs: 4, weekly_txs: 1, lockup: 'Unbonding of 7 to 14 days and slashing exposure' },
  chain: { label: 'Chains & networks', community_share: 0.2, launch_prior: 0.2, tvl_quality: 0.5, sybil_haircut: 0.4, setup_hours: 1, weekly_hours: 0.75, onboard_txs: 6, weekly_txs: 3, lockup: 'Bridge exits can take hours; staking has an unbonding period' },
  other: { label: 'Other', community_share: 0.1, launch_prior: 0.15, tvl_quality: 0.8, sybil_haircut: 0.3, setup_hours: 0.75, weekly_hours: 0.4, onboard_txs: 4, weekly_txs: 2, lockup: 'Read the protocol docs for exit terms before depositing' },
};

/** DefiLlama category to the model family it is farmed and valued as. Unlisted categories fall to a regex, then to other. */
const CATEGORY_FAMILY = new Map<string, Family>([
  ['Lending', 'lending'], ['Uncollateralized Lending', 'lending'], ['CDP', 'lending'], ['CDP Manager', 'lending'], ['Collateral Markets', 'lending'], ['Collateral Management', 'lending'], ['Anchor BTC', 'lending'],
  ['Dexs', 'dex'], ['Liquidity Manager', 'dex'], ['DEX Aggregator', 'dex'], ['Launchpad', 'dex'],
  ['Derivatives', 'derivs'], ['Options', 'derivs'], ['Prediction Market', 'derivs'], ['Perps', 'derivs'],
  ['Yield', 'yield'], ['Yield Aggregator', 'yield'], ['Farm', 'yield'], ['Leveraged Farming', 'yield'], ['Indexes', 'yield'], ['Stablecoin Wrapper', 'yield'], ['DOR', 'yield'],
  ['Risk Curators', 'curator'], ['Onchain Capital Allocator', 'curator'],
  ['RWA', 'rwa'], ['RWA Lending', 'rwa'], ['Insurance', 'rwa'],
  ['Basis Trading', 'basis'], ['CeDeFi', 'basis'], ['Dual-Token Stablecoin', 'basis'], ['Algo-Stables', 'basis'], ['Synthetics', 'basis'],
  ['Restaking', 'restake'], ['Staking Pool', 'restake'], ['Governance Incentives', 'restake'], ['Token Locker', 'restake'],
  ['Chain', 'chain'], ['Privacy', 'chain'], ['Payments', 'chain'], ['Decentralized BTC', 'chain'],
]);

export function familyOf(category: string | null): Family {
  if (category === null) return 'other';
  const known = CATEGORY_FAMILY.get(category);
  if (known !== undefined) return known;
  if (/lend|borrow|cdp|stable/i.test(category)) return 'lending';
  if (/dex|swap|amm/i.test(category)) return 'dex';
  if (/yield|vault|farm/i.test(category)) return 'yield';
  if (/stak/i.test(category)) return 'restake';
  return 'other';
}

/** Share of the airdrop pool the model assumes goes to depositors by capital and time; the rest to traders, referrers and others. */
export const DEPOSITOR_SHARE_OF_POOL = 0.6;
/** Share of a launch's fully diluted supply circulating on day one; converts a peer market cap into a fully diluted value. */
export const FLOAT_AT_LAUNCH = 0.25;
/** The farm window the plans and the economics are written for, in weeks. */
export const FARM_WEEKS = 12;
export const HOURLY_VALUE_USD = 12;
/** Yearly cost of tying capital up, net of the yield the deposit itself earns while it sits there. */
export const CAPITAL_COST_APY = 0.02;
/** Extra TVL growth the farm window is assumed to add per percent of last week's growth, so fast-growing pools dilute a new deposit more. */
export const DILUTION_PER_GROWTH = 1.5;

/**
 * Capital a plan deploys, by protocol TVL. Bigger pools take bigger deposits without moving their own points
 * pool, and the fixed cost of gas and time is spread over more capital; every tier stays under 0.01% of TVL.
 */
export function capitalFor(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 20_000;
  if (tvlUsd >= 250_000_000) return 10_000;
  if (tvlUsd >= 100_000_000) return 5_000;
  if (tvlUsd >= 25_000_000) return 3_000;
  return 1_500;
}

/** Assumed cost of one transaction in dollars, by chain name lowercased; chains not listed fall to DEFAULT_GAS_USD. */
export const GAS_USD: Record<string, number> = {
  ethereum: 6, arbitrum: 0.15, optimism: 0.1, base: 0.08, linea: 0.2, scroll: 0.25, blast: 0.1, mantle: 0.05, unichain: 0.05, ink: 0.05, mode: 0.05, zksync: 0.2, 'zksync era': 0.2, starknet: 0.1,
  polygon: 0.03, bsc: 0.12, binance: 0.12, avalanche: 0.12, gnosis: 0.02, fantom: 0.03, sonic: 0.03, berachain: 0.1, hyperliquid: 0.05, 'hyperliquid l1': 0.05, plasma: 0.05, katana: 0.1,
  solana: 0.01, sui: 0.02, aptos: 0.02, near: 0.02, ton: 0.05, tron: 1.5, bitcoin: 3, cosmos: 0.05, stellar: 0.01, cardano: 0.3, polkadot: 0.1,
};
export const DEFAULT_GAS_USD = 0.5;

export function gasFor(chain: string): number {
  return GAS_USD[chain.toLowerCase()] ?? DEFAULT_GAS_USD;
}
