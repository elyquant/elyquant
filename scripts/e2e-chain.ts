/*
 * Local end-to-end chain for the browser tests: an anvil node on 127.0.0.1:4946 with chain id 99901 must already run.
 *   tsx scripts/e2e-chain.ts setup <dir>                deploy both contracts, three contributors join, run 4 rounds
 *   tsx scripts/e2e-chain.ts rounds <dir> <n> [skip]    run n more rounds with the daemons (skip = index of a stopped one)
 *   tsx scripts/e2e-chain.ts fund <dir> <address>       give an address 100 HYPE and let anvil sign for it (wallet tests)
 * <dir> holds throwaway seed and key files for this local chain only, plus state.json. Nothing here touches Elysium.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, encodeAbiParameters, http, keccak256, parseEther, toHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import artifacts from "../src/lib/contracts/artifacts.json" with { type: "json" };
import { BEACON_ABI } from "../src/lib/abi.ts";
import { clients, pass, send, setup } from "../contributor/run.ts";
import { writeSeedFile } from "../contributor/keygen.ts";

const RPC = "http://127.0.0.1:4946";
const WINDOW = 60n;

const rpc = async (method: string, params: unknown[]) => {
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = (await res.json()) as { result?: unknown; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result;
};
const chain = defineChain({ id: 99901, name: "local", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });

type State = { beacon: Hex; raffle: Hex; block: number; contributors: { seed: string; key: string }[] };

const envFor = (dir: string, c: { seed: string; key: string }, beacon: string) =>
  ({ ELYQUANT_CONTRIBUTOR_SEED_PATH: join(dir, c.seed), ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH: join(dir, c.key), ELYQUANT_RPC_URL: RPC, ELYQUANT_BEACON: beacon }) as unknown as NodeJS.ProcessEnv;

async function runRounds(dir: string, s: State, n: number, skip = -1) {
  const daemons = await Promise.all(s.contributors.map(async (c) => {
    const ctx = setup(envFor(dir, c, s.beacon));
    return { ctx, c: await clients(ctx) };
  }));
  const log = console.log;
  console.log = () => undefined;
  try {
    const current = async () => (await pub.readContract({ address: s.beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint;
    // Finalizes the open round once its window is over: daemons in turn until one of them has (the stagger makes the
    // others wait), with time moved on when all of them are waiting.
    const closeRound = async () => {
      const before = await current();
      for (let tries = 0; tries < 6 && (await current()) === before; tries++) {
        for (const d of daemons) if ((await current()) === before) await pass(d.ctx, d.c).catch(() => null);
        if ((await current()) === before) {
          await rpc("evm_increaseTime", [21]);
          await rpc("evm_mine", []);
        }
      }
    };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < daemons.length; k++) if (k !== skip) await pass(daemons[k].ctx, daemons[k].c).catch(() => null);
      await rpc("evm_increaseTime", [Number(WINDOW) + 1]);
      await rpc("evm_mine", []);
      await closeRound();
    }
  } finally {
    console.log = log;
  }
  return (await pub.readContract({ address: s.beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint;
}

async function main() {
  const [cmd, dir, a, b] = process.argv.slice(2);
  if (!dir) throw new Error("usage: tsx scripts/e2e-chain.ts setup|rounds|fund <dir> …");
  if (cmd === "setup") {
    mkdirSync(dir, { recursive: true });
    // A fixed throwaway deployer for this local chain, so the contract addresses are the same on every fresh anvil and the
    // e2e build (which bakes them in) does not need rebuilding.
    const deployerKey = keccak256(toHex("elyquant local e2e deployer"));
    const deployer = privateKeyToAccount(deployerKey);
    await rpc("anvil_setBalance", [deployer.address, "0x56bc75e2d63100000"]);
    const w = createWalletClient({ chain, account: deployer, transport: http(RPC) });
    const startBlock = Number(await pub.getBlockNumber());
    const args = encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint64" }, { type: "uint16" }], [parseEther("0.05"), parseEther("0.005"), WINDOW, 2]);
    const bTx = await w.sendTransaction({ data: (artifacts.contracts.ElyquantBeacon.creation + args.slice(2)) as Hex });
    const beacon = (await pub.waitForTransactionReceipt({ hash: bTx })).contractAddress!;
    const rTx = await w.sendTransaction({ data: (artifacts.contracts.ElyquantRaffle.creation + encodeAbiParameters([{ type: "address" }], [beacon]).slice(2)) as Hex });
    const raffle = (await pub.waitForTransactionReceipt({ hash: rTx })).contractAddress!;
    const contributors = [];
    for (let i = 0; i < 3; i++) {
      const seed = `c${i}.seed`;
      const key = `c${i}.key`;
      if (!existsSync(join(dir, seed))) writeSeedFile(join(dir, seed), 500);
      const k = generatePrivateKey();
      writeFileSync(join(dir, key), k, { mode: 0o600 });
      await rpc("anvil_setBalance", [privateKeyToAccount(k).address, "0x56bc75e2d63100000"]);
      contributors.push({ seed, key });
    }
    const s: State = { beacon, raffle, block: startBlock, contributors };
    for (const c of contributors) {
      const ctx = setup(envFor(dir, c, beacon));
      await send(ctx, await clients(ctx), "join", [ctx.chainData.tip], parseEther("0.1"));
    }
    // Round 1 had nobody expected: let it close (failed) so the contributors start revealing in round 2.
    await rpc("evm_increaseTime", [Number(WINDOW) + 1]);
    await rpc("evm_mine", []);
    {
      const ctx = setup(envFor(dir, contributors[0], beacon));
      await send(ctx, await clients(ctx), "finalize", [1n]);
    }
    const round = await runRounds(dir, s, 5);
    writeFileSync(join(dir, "state.json"), JSON.stringify({ ...s, beaconTx: bTx, raffleTx: rTx }, null, 2));
    console.log(JSON.stringify({ beacon, raffle, block: startBlock, beaconTx: bTx, raffleTx: rTx, openRound: round.toString() }));
  } else if (cmd === "rounds") {
    const s = JSON.parse(readFileSync(join(dir, "state.json"), "utf8")) as State;
    const round = await runRounds(dir, s, Number(a ?? 1), b === undefined ? -1 : Number(b));
    console.log(JSON.stringify({ openRound: round.toString() }));
  } else if (cmd === "fund") {
    await rpc("anvil_setBalance", [a, "0x56bc75e2d63100000"]);
    await rpc("anvil_impersonateAccount", [a]);
    console.log(JSON.stringify({ funded: a }));
  } else throw new Error(`unknown command ${cmd}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
