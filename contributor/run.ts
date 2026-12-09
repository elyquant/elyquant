/*
 * Elyquant contributor daemon. Runs on the operator's machine (never on the web host):
 *   ELYQUANT_CONTRIBUTOR_SEED_PATH=… ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH=… npm run contributor
 * Each pass reads the open round, then reveals this contributor's next hash-chain value, or finalizes a closed round, or
 * waits (contributor/decide.ts). Every write is checked with eth_estimateGas first and sent with explicit EIP-1559 fees;
 * one JSON line is printed per action (round, action, tx hash, gas used). The seed and the key are never printed.
 *
 * Commands:
 *   npm run contributor                       loop until stopped (Ctrl-C)
 *   npm run contributor -- --once             one pass, then exit (for cron)
 *   npm run contributor -- --status           print what the chain says about this contributor and exit
 *   npm run contributor -- --join <HYPE>      join with the chain tip and that stake (at least minStake; keygen prints 2x)
 *   npm run contributor -- --exit             request exit (still expected in the open round)
 *   npm run contributor -- --withdraw         withdraw the remaining stake once the exit took effect
 *   add --no-send to any write to print the call without broadcasting it.
 * Optional env: ELYQUANT_RPC_URL (default https://rpc.elysium.kinetiq.xyz), ELYQUANT_BEACON (default: src/config/contracts.ts).
 */
import { createPublicClient, createWalletClient, defineChain, encodeFunctionData, formatEther, http, isAddress, keccak256, parseEther, type Hex } from "viem";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { BEACON_ABI } from "../src/lib/abi.ts";
import { CONTRACTS } from "../src/config/contracts.ts";
import { decide, type Me } from "./decide.ts";
import { keysConfigured, keyPaths, loadChain, loadGasKey } from "./keys.ts";

const PUBLIC_RPC = "https://rpc.elysium.kinetiq.xyz";

export function setup(env: NodeJS.ProcessEnv = process.env) {
  const status = keysConfigured(env);
  if (!status.ok) throw new Error(`Contributor not configured: ${status.reason}.`);
  const paths = keyPaths(env);
  const chainData = loadChain(paths.seed);
  const account = privateKeyToAccount(loadGasKey(paths.gas));
  const beacon = (env.ELYQUANT_BEACON || CONTRACTS.beacon) as Hex;
  if (!isAddress(beacon)) throw new Error("ElyquantBeacon is not deployed yet (src/config/contracts.ts says TBA); set ELYQUANT_BEACON to test against another chain.");
  const rpcUrl = env.ELYQUANT_RPC_URL || PUBLIC_RPC;
  return { chainData, account, beacon, rpcUrl };
}

type Ctx = ReturnType<typeof setup>;

export async function clients(ctx: Ctx) {
  const probe = createPublicClient({ transport: http(ctx.rpcUrl, { timeout: 30_000 }) });
  const id = await probe.getChainId();
  const chain = defineChain({ id, name: id === 99901 ? "Elysium" : `chain ${id}`, nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [ctx.rpcUrl] } } });
  const pub = createPublicClient({ chain, transport: http(ctx.rpcUrl, { timeout: 30_000 }) });
  const wallet = createWalletClient({ chain, account: ctx.account, transport: http(ctx.rpcUrl, { timeout: 30_000 }) });
  return { pub, wallet, chainId: id };
}

type Clients = Awaited<ReturnType<typeof clients>>;

export async function readView(ctx: Ctx, c: Clients) {
  const [round, info, members, block] = await Promise.all([
    c.pub.readContract({ address: ctx.beacon, abi: BEACON_ABI, functionName: "currentRound" }),
    c.pub.readContract({ address: ctx.beacon, abi: BEACON_ABI, functionName: "contributorInfo", args: [ctx.account.address] }),
    c.pub.readContract({ address: ctx.beacon, abi: BEACON_ABI, functionName: "members" }),
    c.pub.getBlock({ blockTag: "latest" }),
  ]);
  const [r, myReveal] = await Promise.all([
    c.pub.readContract({ address: ctx.beacon, abi: BEACON_ABI, functionName: "roundInfo", args: [round] }),
    c.pub.readContract({ address: ctx.beacon, abi: BEACON_ABI, functionName: "revealOf", args: [round, ctx.account.address] }),
  ]);
  const me: Me = { member: info.member, activeFrom: info.activeFrom, exitRound: info.exitRound, reveals: info.reveals, lastValue: info.lastValue };
  const position = members.findIndex((m) => m.toLowerCase() === ctx.account.address.toLowerCase());
  return { now: Number(block.timestamp), round, closesAt: Number(r.closesAt), me, myReveal, position, stake: info.stake, missed: info.missed };
}

/** Sends one beacon call: estimate (refusals stop here), explicit EIP-1559 fees, wait for the receipt. */
export async function send(ctx: Ctx, c: Clients, functionName: string, args: unknown[], value = 0n, dryRun = false) {
  const data = encodeFunctionData({ abi: BEACON_ABI, functionName, args } as never);
  if (dryRun) return { dryRun: true, to: ctx.beacon, functionName, data, value: value.toString() };
  const gas = await c.pub.estimateGas({ account: ctx.account.address, to: ctx.beacon, data, value });
  const block = await c.pub.getBlock({ blockTag: "latest" });
  const base = block.baseFeePerGas ?? (await c.pub.getGasPrice());
  const priority = 1_000_000n;
  const hash = await c.wallet.sendTransaction({ account: ctx.account, chain: c.wallet.chain, to: ctx.beacon, data, value, gas: gas + gas / 5n, maxFeePerGas: base * 2n + priority, maxPriorityFeePerGas: priority });
  const receipt = await c.pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  return { hash, status: receipt.status, gasUsed: receipt.gasUsed.toString(), block: receipt.blockNumber.toString() };
}

/** One pass: decide and act. Returns the JSON line it printed. */
export async function pass(ctx: Ctx, c: Clients, dryRun = false) {
  const v = await readView(ctx, c);
  const a = decide(v);
  const line: Record<string, unknown> = { at: new Date().toISOString(), contributor: ctx.account.address, round: v.round.toString(), action: a.kind };
  if (a.kind === "reveal") {
    const value = ctx.chainData.reveal(Number(a.seq));
    // The seed must be the one this account joined with: the value must hash to the stored previous value.
    if (keccak256(value).toLowerCase() !== v.me.lastValue.toLowerCase()) throw new Error("This seed file does not match the chain this account committed to (keccak256(next value) differs from the stored value). Stop and check ELYQUANT_CONTRIBUTOR_SEED_PATH.");
    Object.assign(line, { seq: a.seq.toString() }, await send(ctx, c, "reveal", [a.round, value], 0n, dryRun));
  } else if (a.kind === "finalize") {
    Object.assign(line, await send(ctx, c, "finalize", [a.round], 0n, dryRun));
  } else {
    Object.assign(line, { wait: a.seconds, why: a.why });
  }
  console.log(JSON.stringify(line));
  return line;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--no-send");
  const ctx = setup();
  const c = await clients(ctx);
  if (args.includes("--status")) {
    const v = await readView(ctx, c);
    console.log(JSON.stringify({ contributor: ctx.account.address, chainId: c.chainId, beacon: ctx.beacon, tip: ctx.chainData.tip, chainLength: ctx.chainData.length, member: v.me.member, stakeHYPE: formatEther(v.stake), reveals: v.me.reveals.toString(), missed: v.missed.toString(), activeFrom: v.me.activeFrom.toString(), exitRound: v.me.exitRound.toString(), openRound: v.round.toString(), closesIn: v.closesAt - v.now }));
    return;
  }
  if (args.includes("--join")) {
    const amount = parseEther(args[args.indexOf("--join") + 1] ?? "");
    console.log(JSON.stringify({ action: "join", tip: ctx.chainData.tip, stakeHYPE: formatEther(amount), ...(await send(ctx, c, "join", [ctx.chainData.tip], amount, dryRun)) }));
    return;
  }
  if (args.includes("--exit")) {
    console.log(JSON.stringify({ action: "requestExit", ...(await send(ctx, c, "requestExit", [], 0n, dryRun)) }));
    return;
  }
  if (args.includes("--withdraw")) {
    console.log(JSON.stringify({ action: "withdraw", ...(await send(ctx, c, "withdraw", [ctx.account.address], 0n, dryRun)) }));
    return;
  }
  if (args.includes("--once")) {
    await pass(ctx, c, dryRun);
    return;
  }
  for (;;) {
    let waitS = 10;
    try {
      const line = await pass(ctx, c, dryRun);
      if (typeof line.wait === "number") waitS = Math.min(30, Math.max(3, Number(line.wait) + 1));
      else waitS = 3;
    } catch (e) {
      console.log(JSON.stringify({ at: new Date().toISOString(), error: e instanceof Error ? e.message.slice(0, 300) : String(e) }));
      waitS = 15;
    }
    await new Promise((r) => setTimeout(r, waitS * 1000));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
