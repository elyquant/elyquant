/*
 * What was measured for this build, written by hand from the test runs (9 Dec 2026). Every number here comes from a command
 * listed next to it; nothing is projected except the running-cost estimate, which says how it is computed.
 * On-chain gas (from real Elysium receipts) is read live on /evidence: both deployments (9 Dec 2026) and, once rounds run, the
 * latest final round.
 */
export const TESTS = {
  date: "9 Dec 2026",
  forge: { passed: 61, failed: 0, command: "cd contracts && forge test", note: "unit, hostile callers, reentrancy, fuzz (1,024 runs each), 6 invariants (64 runs x 64 calls), 120 consecutive final rounds, freed slots after slash-out and exit, Paris opcode scan" },
  fork: { passed: 1, failed: 0, command: "forge test --match-contract ElyquantForkTest --fork-url https://rpc.elysium.kinetiq.xyz", note: "full flow (deploy, join, reveal, finalize, slash, raffle) on a fork of Elysium mainnet" },
  npm: { passed: 56, failed: 0, command: "npm test", note: "proof recompute, hash chains, output formula, winner picking, relay rules, rate limits, daemon decisions and key handling, the balance == totalStake + locked rule (rerun 9 Dec after /deploy was removed)" },
  anvil: { passed: 1, failed: 0, command: "npm test (contributor/anvil.test.ts, part of npm test)", note: "three real daemons on a local chain 99901: rounds, a stopped contributor slashed, a failed round, a raffle, all proofs recomputed" },
  e2e: { passed: 35, failed: 0, command: "Playwright against a local build on anvil", note: "run on the build before the slot fix (internal 3545259), not re-run since; injected EIP-6963 wallets (MetaMask-like + Phantom shown disabled), add chain, navbar 360-1440, join, finalize, a slash of the silent browser-joined contributor, exit, raffle create and draw, both recompute buttons, /deploy local only (a page removed after deployment)" },
};

/** forge gas report (contracts/gas-report.txt), median gas per call; a call's figure includes the 21,000 intrinsic gas and its
 * calldata (checked against receipts on a local chain 99901, same numbers), plus Elysium eth_estimateGas of the creation code. */
export const FORGE_GAS: [string, number, string][] = [
  ["ElyquantBeacon deployment", 1_439_408, "forge gas report and local receipt; eth_estimateGas on Elysium (9 Dec): 1,452,429"],
  ["ElyquantRaffle deployment", 1_247_586, "forge gas report and local receipt; eth_estimateGas on Elysium (9 Dec): 1,259,012"],
  ["join", 136_332, "median"],
  ["reveal", 67_277, "median (max 67,300)"],
  ["finalize", 106_524, "median; 116,918 with 3 of 3 revealed, 152,054 with one slash, max 407,166 (16 slashed and removed)"],
  ["topUp", 38_294, "median"],
  ["requestExit", 32_706, "median"],
  ["withdraw", 46_382, "median"],
  ["raffle create (50 entrants)", 194_646, "fork test, execution gas"],
  ["raffle draw (50 entrants, 3 winners)", 136_752, "fork test, execution gas"],
];

/**
 * Running cost ESTIMATE of the team's three contributors, from full transaction gas (receipt gasUsed on a local chain 99901,
 * 9 Dec 2026: 21,000 intrinsic + calldata + execution) at a stated base fee. Replaced by receipt figures from Elysium once
 * rounds run.
 */
export const RUNNING_COST = {
  contributors: 3,
  revealTxGas: 67_277, // of which 21,000 intrinsic and about 700 calldata
  finalizeTxGas: 116_918, // three of three revealed, no slash
  gasPerRound: 3 * 67_277 + 116_918,
  roundsPerDay: Math.floor(86_400 / 600),
  baseFeeGwei: 0.5,
};
