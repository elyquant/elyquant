/*
 * What was measured for this build, written by hand from the test runs (9 Dec 2026). Every number here comes from a command
 * listed next to it; nothing is projected except the running-cost estimate, which says how it is computed.
 * On-chain gas (from real Elysium receipts) is read live on /evidence once the contracts are deployed.
 */
export const TESTS = {
  date: "9 Dec 2026",
  forge: { passed: 57, failed: 0, command: "cd contracts && forge test", note: "unit, hostile callers, reentrancy, fuzz (1,024 runs each), 5 invariants (64 runs x 64 calls), 120 consecutive final rounds, Paris opcode scan" },
  fork: { passed: 1, failed: 0, command: "forge test --match-contract ElyquantForkTest --fork-url https://rpc.elysium.kinetiq.xyz", note: "full flow (deploy, join, reveal, finalize, slash, raffle) on a fork of Elysium mainnet" },
  npm: { passed: 54, failed: 0, command: "npm test", note: "proof recompute, hash chains, output formula, winner picking, relay rules, rate limits, daemon decisions and key handling" },
  anvil: { passed: 1, failed: 0, command: "npm test (contributor/anvil.test.ts, part of npm test)", note: "three real daemons on a local chain 99901: rounds, a stopped contributor slashed, a failed round, a raffle, all proofs recomputed" },
  e2e: { passed: 35, failed: 0, command: "Playwright against a local build on anvil", note: "injected EIP-6963 wallets (MetaMask-like + Phantom shown disabled), add chain, navbar 360-1440, join, finalize, a slash of the silent browser-joined contributor, exit, raffle create and draw, both recompute buttons, /deploy local only" },
};

/** forge gas report (contracts/gas-report.txt), median gas per call on the local EVM, plus Elysium eth_estimateGas of the creation code. */
export const FORGE_GAS: [string, number, string][] = [
  ["ElyquantBeacon deployment", 1_450_630, "forge gas report; eth_estimateGas on Elysium (9 Dec): 1,463,744"],
  ["ElyquantRaffle deployment", 1_247_586, "forge gas report; eth_estimateGas on Elysium (9 Dec): 1,259,012"],
  ["join", 136_354, "median"],
  ["reveal", 67_277, "median (max 67,300)"],
  ["finalize", 113_036, "median (max 153,559 with slashes)"],
  ["topUp", 38_294, "median"],
  ["requestExit", 32_728, "median"],
  ["withdraw", 46_207, "median"],
  ["raffle create (50 entrants)", 194_668, "fork test, execution gas"],
  ["raffle draw (50 entrants, 3 winners)", 136_774, "fork test, execution gas"],
];

/** Running cost of the team's three contributors, computed from the forge medians above at a stated base fee. */
export const RUNNING_COST = {
  contributors: 3,
  gasPerRound: 3 * 67_277 + 113_036,
  roundsPerDay: Math.floor(86_400 / 600),
  baseFeeGwei: 0.5,
};
