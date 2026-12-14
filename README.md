# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/muhammadsepta10/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/muhammadsepta10/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Launch Radar reads a frozen DefiLlama snapshot, finds the protocols that record no token, values what a launch could be worth from live-token peers, and hands back a ranked board with a farm plan for each one and a static dashboard to read it in.

![board](screenshots/01-board.png)

## What it does

- **Scope.** Of 758 protocols with at least $5M of TVL, 342 record no token. 144 of those are wrapped, staked, bridged, exchange-branded or versioned products and are dropped. The other 198 are scored: all 40 on the sealed watchlist plus 158 early protocols below its $50M floor. 128 protocols whose token trades are set aside and used as the price list.
- **Value model** (`lib/value.ts`). Implied launch FDV = peer market cap per dollar of TVL (p25, median, p75 of same-category live tokens, blended with all peers when a category is thin) x TVL x TVL quality x a growth factor from the 7-day TVL change x an age factor from how long it has run with no token, divided by an assumed float. The median case is the row's `implied_value_usd` and sets its rank.
- **Airdrop and farm economics** (`lib/farm.ts`). Community share of the FDV gives a pool; the depositors' part of it, over TVL, gives the value per $1,000. Times the modelled chance of a launch, less a sybil haircut, against gas, time and capital cost of a 12-week plan, that gives a net expected value, a payoff grade (A to D) and a priority rank by value per dollar and per hour.
- **Farm plans.** Six or seven concrete steps per protocol, written for its kind (lending, DEX, vaults, curators, RWA, basis, restaking, chains, derivatives), with the chain, capital, gas, hours a week and the exit rule filled in from its own figures.
- **Honest about gaps.** The snapshot carries ten fields. Fees, revenue, funding, investors, points programs, active users and TVL history past 7 days are not in it, so every row lists them as missing and confidence tops out at 78. Rows say "no token recorded", never "no token".

![detail](screenshots/02-detail.png)

## Run it

```sh
mkdir -p out && node main.ts --input <path to snapshot.json> --output out
cp out/data.js data.js          # lets dashboard/index.html open straight from the repository
open dashboard/index.html       # or: dashboard/index.html?view=detail&id=usdd
```

Needs Node 22.18 or later, standard library only, no network. In the grader `main.ts` reads `/input/snapshot.json` and writes `/output`; two runs write the same bytes. Retake the screenshots with `scripts/screenshots.sh`.

Dashboard views are addressable: `?view=board`, `?view=detail&id=<slug>`, `?view=method`, and `?view=board&filter=watchlist,cat:Lending&sort=priority&q=<text>`.

## Layout

| Path | What |
| --- | --- |
| `main.ts` | entry point: read snapshot, build board, write `board.json`, `data.js`, copy `dashboard/` and `screenshots/`, write `dossier.json` |
| `lib/snapshot.ts` | parse the snapshot, token and derivative rules |
| `lib/peers.ts` | the live-token peer table (market cap per dollar of TVL by category) |
| `lib/value.ts` | implied value range, airdrop value, launch chance, confidence |
| `lib/farm.ts` | farm plan, economics and risks |
| `lib/assumptions.ts` | every assumption the models use (shown on the Methodology page) |
| `lib/board.ts` | assemble, rank and grade rows, and the gate's board rules |
| `lib/gate.ts` | file checks that mirror the gate, run at the end of `main.ts` |
| `dashboard/` | static page: board, detail per protocol, methodology; no network, no imports |
| `vendor/makefun-board.ts` | make.fun's dossier library, unchanged |

Implied values are this model's own claims from a frozen snapshot: not advice, and not a prediction that any token launches.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
