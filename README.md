# Elyquant

Elyquant is a public random-number beacon on Elysium, built only from keccak256 hash chains. Contributors stake HYPE, commit the tip of a hash chain and reveal one value per round; the contract accepts a value only if it hashes to the contributor's previous value, combines the round's values into one 32-byte number, and slashes every contributor that stays silent. Anyone can recompute any round in a browser from the chain's own events, and any contract can read a round's number with `getRandom(round)`.

A public random number every round on Elysium, built from hash chains instead of elliptic curves. Anyone can check every value.

The "quant" in Elyquant stands for post-quantum: the beacon uses only keccak256 hash chains, no elliptic curves. Nothing here trades.

## Read this before anything else

This repository is the working code behind https://useelyquant.xyz (live; `/api/proof` and `/api/health` show the deployment and the commit it serves).

- **Deployed and source-verified on Elysium, no rounds yet.** `ElyquantBeacon` (0xe2099ae2defc30e69f6b07302ad415f9f1f5ad04) and `ElyquantRaffle` (0x38b42ac72c17a920079f3a9c2a702c07c3479caf) went live on 9 Dec 2026 (beacon deployed at block 20,988,470); both match this repository byte for byte (`npm run verify-deployment`) and are verified on Sourcify. No contributor has joined yet, so there are no final rounds, numbers or raffles until the team's contributors run. Pages show that state instead of figures.
- **What the site shows:** live rounds (open, final with the number, or failed), one page per round with every reveal and its transaction, a "Recompute in the browser" button that re-derives the round from chain events with no wallet, contributor stakes and slashes, raffles with winners recomputed in the browser, and measured gas from real receipts.
- **Who could know a number in advance:** while every contributor is run by the team, the team could know each round's number in advance: a contributor's future values are fixed by the hash chain it committed at join. Independent contributors remove that; `/contributors` labels each one as team or independent.
- **The known limit, stated plainly:** the last contributor to reveal in a round can compute the number with and without its value and withhold if it prefers the second. That is a choice between two outputs, it costs a slash every time, and colluding contributors get more choices. Consumers should commit to a future round; `ElyquantRaffle` does.
- **Planned, not built:** callbacks for registered consumer contracts with a request fee in $ELYQUANT shared among contributors (stage 2), and a consumer SDK and game integrations (stage 3).
- **What nothing here claims:** no claim that any number is unpredictable to someone who controls enough contributors, no claim that funds cannot be lost, no promised value for $ELYQUANT. "Designed to resist attacks from large quantum computers" refers only to known attacks on keccak256 (Grover's algorithm roughly halves its bit security, leaving about 128 bits); it is not a proof.

## Layout

| Path | What it is |
|---|---|
| `contracts/` | `ElyquantBeacon.sol`, `ElyquantRaffle.sol` and the Foundry tests (unit, hostile, fuzz, invariant, Paris opcode scan, Elysium fork). |
| `contributor/` | The contributor daemon: seed-file keygen, the per-round decision, reveal/finalize/join/exit/withdraw, and its tests (including a three-daemon run on a local chain). |
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface, the wallet dialog and the in-browser recompute panels. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed addresses), `params.ts` (beacon constructor values), `team.ts`, `evidence.ts`. |
| `src/lib/` | `beacon.ts` (output formula, hash chains, winner picking), `proof.ts` (round and raffle proofs from chain events), the RPC relay and rate limits. |
| `scripts/` | `verify-deployment`, the contract artifact builder and the local end-to-end chain driver. |
| `public/` | Brand images and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
forge test --match-contract ElyquantForkTest --fork-url https://rpc.elysium.kinetiq.xyz -vv
```

`npm test` includes `contributor/anvil.test.ts`, which starts `anvil` on port 4946 with chain id 99901 when Foundry is installed (skipped otherwise), deploys both contracts, runs three real daemons through rounds, stops one so it is slashed, runs a raffle and recomputes everything with the same code the browser uses.

### What was checked for this snapshot

9 Dec 2026 (UTC), Node.js 25.8.2, forge 1.5.1, after the member-slot fix: `npm run typecheck` exit 0; `npm test` 59 passed, 0 failed (58 unit tests plus the three-daemon local chain run); `next build` 27 routes; `forge test` 62 passed, 0 failed (38 beacon tests including hostile callers, reentrancy, 120 consecutive final rounds, 16 slots freed after a slash-out and after an exit, and fuzzing at 1,024 runs; 16 raffle tests; 6 invariants at 64 runs x 64 calls; the Paris opcode scan; the fork test, which returns early without a fork URL); the fork test on Elysium mainnet 1 passed. Elysium's `eth_estimateGas` accepted both creation codes (1,452,429 and 1,259,012 gas); on a local chain 99901 the receipts were 1,439,408 and 1,247,586 gas. The Playwright run with injected wallets (35 checks) was made on the build before the slot fix and not repeated. Not run then: anything on Elysium mainnet itself. After the owner deployed both contracts (9 Dec 2026), `npm run verify-deployment` printed MATCH for both (runtime byte for byte, creation input = this build + the expected constructor arguments; on-chain parameters 1 HYPE, 0.05 HYPE, 600 s, 2), and Sourcify reports a runtime and creation match for both. Deployment receipts: 1,439,834 gas (beacon) and 1,247,940 gas (raffle). No round has run on Elysium yet. After the localhost-only `/deploy` page was removed (same day): `npm run typecheck` exit 0, `npm test` 57 passed, 0 failed, `next build` 26 routes.

## Look at the site

The live site is https://useelyquant.xyz. To run it yourself:

```
npm install
npm run build
npm start
```

Open http://localhost:4941. With no configuration the site reads the public Elysium RPC and the deployed contracts in `src/config/contracts.ts`. Optional variables: `ELYSIUM_RPC_URL` / `NEXT_PUBLIC_ELYSIUM_RPC_URL` (an `https://` RPC URL for chain 99901) and `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex characters; without it the wallet dialog says WalletConnect is not configured).

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| ElyquantBeacon | `0xe2099ae2defc30e69f6b07302ad415f9f1f5ad04` | [explorer](https://elysium.kinetiq.xyz/address/0xe2099ae2defc30e69f6b07302ad415f9f1f5ad04) · [Sourcify](https://repo.sourcify.dev/99901/0xe2099ae2defc30e69f6b07302ad415f9f1f5ad04) |
| ElyquantRaffle | `0x38b42ac72c17a920079f3a9c2a702c07c3479caf` | [explorer](https://elysium.kinetiq.xyz/address/0x38b42ac72c17a920079f3a9c2a702c07c3479caf) · [Sourcify](https://repo.sourcify.dev/99901/0x38b42ac72c17a920079f3a9c2a702c07c3479caf) |

Deployment transactions: beacon `0x7d905ae18351dec731daa5aebda67a6a00d89d45553f9cd9dcddb113040614f4` (block 20,988,470), raffle `0x9a23644a06daa810951d4f404db4eda554e254437b7bc49d92070d0e585f6add` (block 20,988,553).

`ElyquantBeacon` holds contributor stakes and the round state. A contributor joins with a stake (at least 1 HYPE) and a chain tip, and counts from the next round. Each round accepts reveals for 600 seconds; `finalize(round)`, callable by anyone after the window, combines the reveals into `keccak256(abi.encodePacked(uint256 round, then each (address, value) pair sorted by address))` when at least 2 contributors revealed, marks the round failed otherwise, and slashes 0.05 HYPE from every expected contributor that did not reveal. Slashed HYPE is counted in `locked()` and stays in the contract with no function that can move it, so the beacon's balance always equals `totalStake() + locked()` (`/api/proof` reads both at one block as `stakeInvariant`). A contributor exits with `requestExit()`, or is removed when a slash takes its stake below the minimum; in both cases it leaves the member list in the `finalize()` after which it is no longer expected, so its slot (16 at most) is free for a new contributor at once, and it withdraws its remaining stake whenever it likes; nobody else can move its stake.

`ElyquantRaffle` escrows a HYPE prize with an entrant list (up to 2,000) and a target round that has not opened. Anyone can draw with the first final round at or after the target; open and failed rounds are refused, and so is a later round when an earlier one is final. When no usable round exists within 64 rounds, the creator can take the prize back after 7 days.

Neither contract has an owner, admin, pause, fee or upgrade path. Both are compiled for the Paris EVM (no PUSH0, MCOPY or TSTORE), which is what Elysium runs; a test scans the bytecode for those opcodes.

## Verify a deployment

```
npm run verify-deployment -- --beacon <beacon address> --beacon-tx <creation tx> --raffle <raffle address> --raffle-tx <creation tx>
```

For this deployment, with the addresses and transactions above, it prints MATCH. The script compares the bytecode on Elysium with the build in this repository (immutables filled with the constructor values in `src/config/params.ts`), checks each creation transaction's input, and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Elysium |
| Chain ID | 99901 |
| Currency | HYPE |
| RPC | https://rpc.elysium.kinetiq.xyz |
| Explorer | https://elysium.kinetiq.xyz |

The site offers to add it when you connect.

## Data sources and limits

- **Elysium RPC** (`https://rpc.elysium.kinetiq.xyz`, or `ELYSIUM_RPC_URL`): every number on the site. Server reads are cached for 8 to 60 seconds; final and failed rounds never change and are cached longer.
- **Browser proofs** read the public RPC directly (it answers CORS) and fall back to this site's relay `/api/rpc` only when the public host cannot be reached. The relay forwards reads, gas estimates and log queries for this site's own contracts only, with rate limits per IP.
- **Nothing is priced in USD.** Elysium has no Chainlink feed; amounts are in HYPE.
- When the RPC does not answer, figures show "—" and the last good read is kept.

## Token

$ELYQUANT is the Elyquant token on Elysium. Contract address: `0x9e4409ac69b0e77e382c41304059250fb3e275b3` (launched on Montra; shown on https://useelyquant.xyz/token and posted by [@use_elyquant](https://x.com/use_elyquant)); the team never sends direct messages first. It has no promised value. Token features (Concept): a request fee in $ELYQUANT for stage-2 callbacks, shared among the contributors who revealed; nothing in the current contracts reads the token.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ELYSIUM_RPC_URL` | Server-side RPC | `https://` URL for chain 99901 |
| `NEXT_PUBLIC_ELYSIUM_RPC_URL` | Browser RPC | `https://` URL for chain 99901 |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Shared rate-limit store (in-memory without them) | `https://` URL / token string |

3. Contracts: deploy `ElyquantBeacon(minStake, slashAmount, revealWindow, minReveals)` with the values in `src/config/params.ts`, then `ElyquantRaffle(beacon)`. Put both addresses, the beacon's block and both transaction hashes in `src/config/contracts.ts`, then run `npm run verify-deployment`.
4. After the deploy: `/` answers 200 and `/api/chain` returns JSON with `"live": true`.

Contributors run `contributor/run.ts` on their own machine (never on the web host) with two paths in the environment: `ELYQUANT_CONTRIBUTOR_SEED_PATH` (a seed file from `npm run contributor:keygen -- <file>`) and `ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH` (a file holding the account key, `0x` + 64 hex). Both files must be mode 600. `npm run contributor -- --join 2` (keygen prints this: twice the minimum stake), then `npm run contributor`.

Running cost estimate from full transaction gas (receipts on a local chain 99901, including the 21,000 intrinsic gas and the calldata of every transaction): one round with three contributors is three reveals of 67,277 gas and one finalize of 116,918 gas, 318,749 gas in total, about 0.00016 HYPE at a 0.5 gwei base fee; at most 144 rounds a day that is about 0.69 HYPE per 30 days for all three together. It is an estimate: the base fee changes, and the `/evidence` page replaces it with gas from real Elysium receipts once rounds run.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build` (and `forge test` in `contracts/`) before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed files and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. If that is not available, write to security@useelyquant.xyz. The contracts, the contributor daemon, the API routes and transaction building are in scope; wallets, RPC providers and explorers are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts: Inter and JetBrains Mono, under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify each wallet. The Elyquant name, logo and artwork belong to the project and are not licensed for reuse as a brand.
