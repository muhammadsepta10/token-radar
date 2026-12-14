// The farm plan: for one protocol, which chain to use, how much capital, what it costs in gas, time and
// money-at-work over the farm window, the concrete steps, the risks, and the expected value that results.
// Steps are written per model family (lending, dex, ...) from the protocol's own figures; they never promise a
// points program, because the snapshot carries no airdrop flag: they say what such programs usually reward.

import { CAPITAL_COST_APY, FAMILIES, FARM_WEEKS, HOURLY_VALUE_USD, capitalFor, gasFor } from './assumptions.ts';
import type { Family, FamilyParams } from './assumptions.ts';
import type { ValueModel } from './value.ts';
import type { Protocol } from './snapshot.ts';

export interface Risk {
  kind: string;
  level: 'low' | 'medium' | 'high';
  note: string;
}

export interface FarmPlan {
  chain: string;
  gas_per_tx_usd: number;
  capital_usd: number;
  weeks: number;
  hours_setup: number;
  hours_weekly: number;
  hours_total: number;
  txs_total: number;
  gas_total_usd: number;
  time_cost_usd: number;
  capital_cost_usd: number;
  total_cost_usd: number;
  sybil_haircut: number;
  gross_ev_usd: number;
  net_ev_usd: number;
  ev_per_dollar: number;
  ev_per_hour: number;
  steps: string[];
  risks: Risk[];
}

const money = (x: number): string => `$${Math.round(x).toLocaleString('en-US')}`;
const money2 = (x: number): string => (x < 1 ? `$${x.toFixed(2)}` : money(x));

/** The cheapest chain the protocol lists TVL on, so the plan pays the least gas; ties keep DefiLlama's order. */
export function cheapestChain(chains: string[]): string {
  if (chains.length === 0) return 'Ethereum';
  let best = chains[0]!;
  for (const c of chains) if (gasFor(c) < gasFor(best)) best = c;
  return best;
}

interface Ctx {
  name: string;
  chain: string;
  chainsText: string;
  gas: number;
  capital: number;
  gasBudget: number;
  weekly: number;
  weeks: number;
  params: FamilyParams;
  tvlText: string;
}

function playbook(family: Family, c: Ctx): string[] {
  const open = `Make a fresh wallet used for nothing else, fund it with ${money(c.capital)} of a major stablecoin plus about ${money(c.gasBudget)} of ${c.chain}'s gas token (a transaction there costs roughly ${money2(c.gas)}), and open ${c.name} on ${c.chain}.`;
  const log = `Keep a dated log of every deposit and action (amount, chain, transaction hash): any snapshot rewards the earliest and steadiest wallets, and the log is your proof if a claim form asks what you did.`;
  const watch = `Check in for ${c.weekly} hour${c.weekly === 1 ? '' : 's'} a week over ${c.weeks} weeks: look for a points page, a snapshot notice or new incentive pools in the docs and social channels, and leave early if TVL drops more than 30% in a week.`;
  const exit = `Exit rule: withdraw when a token is announced and its claim opens, or at the end of week ${c.weeks} if no program has appeared; ${c.params.lockup.toLowerCase()}, so start the withdrawal a few days before you need the funds.`;
  const steps: Record<Family, string[]> = {
    lending: [
      open,
      `Approve the stablecoin and supply it to the market ${c.name} shows with the most activity; supplied balance multiplied by days held is the usual points base, so keep it supplied and do not rotate it.`,
      `Borrow a small amount, no more than 25% of what you supplied, hold it a few days and repay it; repeat once a month, because borrow volume is often counted apart from supply and a low loan-to-value keeps liquidation far away.`,
      `If the app offers a second asset or a vault, put about a fifth of the capital there so the wallet shows more than one product; usage breadth is a common qualifier next to size.`,
      watch,
      log,
      exit,
    ],
    dex: [
      open,
      `Add liquidity to one deep stable pair on ${c.name} with about 60% of the capital; keep it in range and leave it there, since liquidity-days is the usual weight and constant moving burns ${money2(c.gas)} a time.`,
      `Swap the remaining capital back and forth through the app: aim for ${c.params.weekly_txs} swaps a week spread over different days and sizes, because volume and active weeks both count, and one big wash trade looks like a bot.`,
      `Try every distinct feature once (a limit order, a route through another pool, a bridge in, a vote if there is one): breadth of use is a common bar for the larger allocation tiers.`,
      watch,
      log,
      exit,
    ],
    derivs: [
      `Make a fresh wallet used for nothing else and fund it with ${money(c.capital)} of margin collateral plus about ${money(c.gasBudget)} of ${c.chain}'s gas token (${money2(c.gas)} a transaction); open ${c.name} on ${c.chain}.`,
      `Deposit only about half the capital as margin and keep leverage at or below 3x; the other half stays in the wallet as a buffer so one bad move cannot liquidate the farm.`,
      `Open and close small positions ${c.params.weekly_txs} times a week across two or more markets: traded volume and distinct markets are the usual points base for a venue, and tiny positions keep the fee cost near zero.`,
      `Take both sides over the window (a long one week, a short the next) so the wallet is not a one-way directional bet; the target is volume, not profit, and fees are the real cost.`,
      watch,
      log,
      exit,
    ],
    yield: [
      open,
      `Deposit the stablecoin into the single vault or strategy ${c.name} lists with the most TVL; deposit once rather than splitting across vaults, because points are usually paid on deposit size multiplied by time.`,
      `Note the vault's withdrawal rules before depositing (${c.params.lockup.toLowerCase()}), and keep the gas token in the wallet so an exit is never blocked by a missing fee balance.`,
      `Check weekly whether a boosted vault or a referral code is offered; a referral can add a points multiplier, but only share a code you are comfortable being tied to your wallet.`,
      watch,
      log,
      exit,
    ],
    curator: [
      open,
      `Deposit the stablecoin into the ${c.name} vault that shows the deepest liquidity; curated vaults usually credit depositors by balance multiplied by days, so one deposit held for the whole window is the plan.`,
      `Read which underlying markets the vault allocates to before you commit: the vault's risk is its worst market, and ${c.name} reports ${c.tvlText} of TVL that is mostly curated third-party capital.`,
      `Make one small test withdrawal in week one (about 5% of the deposit) to learn the real exit time, then redeposit; it costs two transactions of ${money2(c.gas)} and removes the biggest unknown.`,
      watch,
      log,
      exit,
    ],
    rwa: [
      `Check whether ${c.name} accepts your jurisdiction and what KYC it needs before moving any money; budget about ${c.params.setup_hours} hours for onboarding, and stop if it asks for more than you are willing to share.`,
      `Fund a wallet with ${money(c.capital)} of the accepted stablecoin plus about ${money(c.gasBudget)} of ${c.chain}'s gas token (${money2(c.gas)} a transaction), then complete the onboarding and whitelist step the app requires.`,
      `Deposit the full amount into the product with the largest TVL and hold it for the whole window; tokenised real-world assets are slow-moving, so points are usually driven by balance and time rather than activity.`,
      `Confirm the redemption window and any fee in the docs before depositing (${c.params.lockup.toLowerCase()}); if it settles slower than a week, size the deposit as money you do not need soon.`,
      watch,
      log,
      exit,
    ],
    basis: [
      open,
      `Mint or deposit into the yield-bearing dollar on ${c.name} with the full ${money(c.capital)}; these products usually reward holding the minted token and holding its staked form separately, so use the staked form if one exists.`,
      `Watch the peg and the funding-rate backing weekly: if the product trades more than 1% off a dollar on a liquid venue, stop adding and read the issuer's status page before doing anything else.`,
      `Do the unstake once in week one with a small amount to learn the cooldown (${c.params.lockup.toLowerCase()}), then keep the main position untouched.`,
      watch,
      log,
      exit,
    ],
    restake: [
      open,
      `Stake or restake the capital in the pool ${c.name} lists first, on ${c.chain}; staking programs usually count balance multiplied by days, so one position held for the whole window beats several small ones.`,
      `Read the slashing and unbonding terms before staking (${c.params.lockup.toLowerCase()}) and pick an operator or vault that publishes its performance; avoid any with no public track record.`,
      `If the app offers a points or boost page, connect the wallet once and confirm it shows your balance, so you know the program is counting you before weeks have passed.`,
      watch,
      log,
      exit,
    ],
    chain: [
      `Bridge about ${money(c.capital)} of stablecoin and ${money(c.gasBudget)} of gas token into the network behind ${c.name} with a fresh wallet; the first hop costs the most (${money2(c.gas)} a transaction there, more on the origin chain) so do it once.`,
      `Use two or three of the network's own apps once each (a swap, a lend, a name or social action): ecosystems usually reward distinct apps and active weeks, not one large transfer.`,
      `Make ${c.params.weekly_txs} small transactions a week on different days with varied amounts and apps; round numbers and identical timing are what sybil filters look for.`,
      `Stake or lock a part of the capital if the network offers it (${c.params.lockup.toLowerCase()}) and keep it there until the window ends.`,
      watch,
      log,
      exit,
    ],
    other: [
      open,
      `Read ${c.name}'s docs for how it earns, who the users are and whether a points page exists; then use its core product the way a normal user would, depositing the capital into its main pool or market.`,
      `Make ${Math.max(1, c.params.weekly_txs)} small interactions a week on varied days; steady, human-looking use over weeks is the signal most programs reward, and bursts the signal they filter.`,
      `Confirm the exit terms before depositing (${c.params.lockup.toLowerCase()}), and keep enough gas token to withdraw at any time.`,
      watch,
      log,
      exit,
    ],
  };
  return steps[family];
}

function risksOf(p: Protocol, v: ValueModel, plan: { gas: number; capital: number; gasTotal: number }): Risk[] {
  const params = FAMILIES[v.family];
  const age = v.age_days;
  const risks: Risk[] = [];
  const young = age !== null && age < 180;
  const mid = age !== null && age < 540;
  risks.push({
    kind: 'Smart contract',
    level: young || p.tvl_usd < 20_000_000 ? 'high' : mid ? 'medium' : 'low',
    note: `Tracked ${age === null ? 'for an unknown time' : age < 365 ? `${age} days` : `${(age / 365).toFixed(1)} years`} with ${money(p.tvl_usd / 1e6)}M of TVL; the snapshot has no audit data, so read the audit list in the docs before depositing.`,
  });
  risks.push({
    kind: 'Lockup & exit',
    level: v.family === 'restake' || v.family === 'rwa' || v.family === 'basis' || v.family === 'yield' ? 'medium' : 'low',
    note: params.lockup + '.',
  });
  risks.push({
    kind: 'Sybil filters',
    level: params.sybil_haircut >= 0.35 ? 'high' : params.sybil_haircut >= 0.25 ? 'medium' : 'low',
    note: `The model cuts the expected payout by ${Math.round(params.sybil_haircut * 100)}% for minimum-activity bars, per-wallet caps and bot filters; one honest wallet with steady use is the least exposed pattern.`,
  });
  const g = p.change_7d;
  risks.push({
    kind: 'Points dilution',
    level: g !== null && g > 15 ? 'high' : g !== null && g > 5 ? 'medium' : 'low',
    note: g === null ? 'No 7-day change reported, so dilution is assumed neutral.' : g > 5 ? `TVL grew ${g.toFixed(1)}% in 7 days; later capital shares the same pool, so the model scales a deposit's slice down by ${((v.dilution - 1) * 100).toFixed(0)}%.` : `TVL moved ${g.toFixed(1)}% in 7 days, so new capital is not crowding the pool right now.`,
  });
  risks.push({
    kind: 'No token guarantee',
    level: v.launch_p < 0.12 ? 'high' : v.launch_p < 0.2 ? 'medium' : 'low',
    note: `DefiLlama records no token for ${p.name}, which is not proof there is none, and no announced airdrop sits behind it; the model puts a launch inside 12 months at ${Math.round(v.launch_p * 100)}%.`,
  });
  if (plan.gas >= 3) {
    risks.push({ kind: 'Gas drag', level: 'medium', note: `Mainnet-class gas of about ${money2(plan.gas)} a transaction puts ${money(plan.gasTotal)} of fees on a ${money(plan.capital)} plan (${Math.round((plan.gasTotal / plan.capital) * 100)}% of capital).` });
  }
  if (v.family === 'basis' || v.family === 'rwa') {
    risks.push({ kind: 'Peg & counterparty', level: 'medium', note: 'The dollar token depends on an issuer, custodian or hedging counterparty; a depeg or a freeze would strand the capital regardless of any airdrop.' });
  }
  return risks;
}

export function planFarm(p: Protocol, v: ValueModel): FarmPlan {
  const params = FAMILIES[v.family];
  const chain = cheapestChain(p.chains);
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const weeks = FARM_WEEKS;
  const txs = params.onboard_txs + params.weekly_txs * weeks + 2;
  const gasTotal = txs * gas;
  const hours = params.setup_hours + params.weekly_hours * weeks;
  const timeCost = hours * HOURLY_VALUE_USD;
  const capitalCost = capital * CAPITAL_COST_APY * (weeks / 52);
  const totalCost = gasTotal + timeCost + capitalCost;
  const gross = v.launch_p * v.per_1k_base * (capital / 1000) * (1 - params.sybil_haircut);
  const net = gross - totalCost;
  const ctx: Ctx = {
    name: p.name,
    chain,
    chainsText: p.chains.join(', '),
    gas,
    capital,
    gasBudget: Math.max(10, Math.ceil(gasTotal / 10) * 10),
    weekly: params.weekly_hours,
    weeks,
    params,
    tvlText: money(p.tvl_usd / 1e6) + 'M',
  };
  return {
    chain,
    gas_per_tx_usd: gas,
    capital_usd: capital,
    weeks,
    hours_setup: params.setup_hours,
    hours_weekly: params.weekly_hours,
    hours_total: hours,
    txs_total: txs,
    gas_total_usd: gasTotal,
    time_cost_usd: timeCost,
    capital_cost_usd: capitalCost,
    total_cost_usd: totalCost,
    sybil_haircut: params.sybil_haircut,
    gross_ev_usd: gross,
    net_ev_usd: net,
    ev_per_dollar: net / (capital + gasTotal),
    ev_per_hour: net / hours,
    steps: playbook(v.family, ctx),
    risks: risksOf(p, v, { gas, capital, gasTotal }),
  };
}
