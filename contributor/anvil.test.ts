/*
 * End-to-end on a local anvil chain (chain id 99901, port 4946): deploys ElyquantBeacon + ElyquantRaffle from this build's
 * artifacts, runs three contributor daemons (contributor/run.ts pass()) through real rounds, stops one of them so it is
 * slashed, runs a raffle, and checks every round and the raffle with the same in-browser proof code (src/lib/proof.ts).
 * Skipped when anvil is not installed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createPublicClient, createWalletClient, defineChain, encodeAbiParameters, http, parseEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import artifacts from "../src/lib/contracts/artifacts.json" with { type: "json" };
import { BEACON_ABI, RAFFLE_ABI } from "../src/lib/abi.ts";
import { proveRaffle, proveRound, type Rpc } from "../src/lib/proof.ts";
import { clients, pass, send, setup } from "./run.ts";
import { writeSeedFile } from "./keygen.ts";

const PORT = 4946;
const RPC = `http://127.0.0.1:${PORT}`;
const ANVIL = [join(homedir(), ".foundry/bin/anvil"), "anvil"].find((b) => spawnSync(b, ["--version"]).status === 0);
// Fresh throwaway keys for the local chain; anvil_setBalance funds them.
const KEYS: Hex[] = Array.from({ length: 4 }, () => generatePrivateKey());

const rpc: Rpc = async (method, params) => {
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = (await res.json()) as { result?: unknown; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result;
};
const advance = async (s: number) => {
  await rpc("evm_increaseTime", [s]);
  await rpc("evm_mine", []);
};

test("three daemons run real rounds, a stopped one is slashed, a raffle draws, and the proofs recompute", { skip: !ANVIL, timeout: 240_000 }, async () => {
  const anvil = spawn(ANVIL!, ["--port", String(PORT), "--chain-id", "99901", "--silent"], { stdio: "ignore" });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        await rpc("eth_chainId", []);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    for (const k of KEYS) await rpc("anvil_setBalance", [privateKeyToAccount(k).address, "0x8ac7230489e80000"]);
    const chain = defineChain({ id: 99901, name: "local", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
    const pub = createPublicClient({ chain, transport: http(RPC) });
    const deployer = createWalletClient({ chain, account: privateKeyToAccount(KEYS[3]), transport: http(RPC) });
    const A = artifacts.contracts;
    const startBlock = Number(await pub.getBlockNumber());
    const bArgs = encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint64" }, { type: "uint16" }], [parseEther("0.05"), parseEther("0.005"), 60n, 2]);
    const bTx = await deployer.sendTransaction({ data: (A.ElyquantBeacon.creation + bArgs.slice(2)) as Hex });
    const beacon = (await pub.waitForTransactionReceipt({ hash: bTx })).contractAddress!;
    const rArgs = encodeAbiParameters([{ type: "address" }], [beacon]);
    const rTx = await deployer.sendTransaction({ data: (A.ElyquantRaffle.creation + rArgs.slice(2)) as Hex });
    const raffle = (await pub.waitForTransactionReceipt({ hash: rTx })).contractAddress!;

    // Three contributors with their own seed and gas key files (mode 600), exactly as on the operator's machine.
    const dir = mkdtempSync(join(tmpdir(), "elyquant-anvil-"));
    const daemons: { ctx: ReturnType<typeof setup>; c: Awaited<ReturnType<typeof clients>> }[] = [];
    for (let i = 0; i < 3; i++) {
      const seedPath = join(dir, `c${i}.seed`);
      writeSeedFile(seedPath, 200);
      const gasPath = join(dir, `c${i}.key`);
      writeFileSync(gasPath, KEYS[i], { mode: 0o600 });
      const ctx = setup({ ELYQUANT_CONTRIBUTOR_SEED_PATH: seedPath, ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH: gasPath, ELYQUANT_RPC_URL: RPC, ELYQUANT_BEACON: beacon } as unknown as NodeJS.ProcessEnv);
      daemons.push({ ctx, c: await clients(ctx) });
    }
    for (const d of daemons) {
      const j = await send(d.ctx, d.c, "join", [d.ctx.chainData.tip], parseEther("0.05"));
      assert.equal(j.status, "success");
    }
    const quiet = () => {
      const log = console.log;
      console.log = () => undefined;
      return () => (console.log = log);
    };
    const runRound = async (who: number[]) => {
      const restore = quiet();
      try {
        for (const i of who) await pass(daemons[i].ctx, daemons[i].c);
        await advance(61);
        // The member at position 0 finalizes first; the others wait for their stagger. Stop once the round has moved on,
        // so nobody reveals in the next round before the test asks it to.
        const before = (await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint;
        for (const d of daemons) {
          const now = (await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint;
          if (now !== before) break;
          await pass(d.ctx, d.c);
        }
        assert.equal((await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint, before + 1n, "one daemon finalized");
      } finally {
        restore();
      }
    };
    await advance(61);
    await runRound([]); // round 1: nobody expected yet → failed
    for (let r = 0; r < 4; r++) await runRound([0, 1, 2]); // rounds 2–5 final
    await runRound([0, 1]); // round 6: contributor 2 stopped → slashed, still final
    await runRound([0]); // round 7: one reveal < k → failed (contributor 1 slashed too)

    const status = async (r: bigint) => (await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "roundStatus", args: [r] })) as number;
    assert.equal(await status(1n), 2);
    for (const r of [2n, 3n, 4n, 5n, 6n]) assert.equal(await status(r), 1, `round ${r}`);
    assert.equal(await status(7n), 2);

    const p3 = await proveRound(rpc, beacon, startBlock, 3n);
    assert.equal(p3.ok, true, JSON.stringify(p3.checks.filter((c) => !c.ok)));
    assert.equal(p3.reveals.length, 3);
    assert.ok(p3.reveals.every((r) => r.chain === "previous-reveal" && r.chainOk));
    const p2 = await proveRound(rpc, beacon, startBlock, 2n);
    assert.ok(p2.reveals.every((r) => r.chain === "join-tip" && r.chainOk), "first reveals link to the join tips");
    const p6 = await proveRound(rpc, beacon, startBlock, 6n);
    assert.equal(p6.ok, true, JSON.stringify(p6.checks.filter((c) => !c.ok)));
    assert.equal(p6.slashes.length, 1);
    assert.equal(p6.slashes[0].contributor.toLowerCase(), daemons[2].ctx.account.address.toLowerCase());
    const p7 = await proveRound(rpc, beacon, startBlock, 7n);
    assert.equal(p7.status, "failed");
    assert.equal(p7.ok, true, JSON.stringify(p7.checks.filter((c) => !c.ok)));
    assert.equal(p7.recomputed, null);
    assert.equal(await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "burned" }), parseEther("0.005") * 2n);

    // A tampered event value is caught: change one reveal in the recompute and the output no longer matches.
    const { roundOutput } = await import("../src/lib/beacon.ts");
    const bent = p3.reveals.map((r, i) => (i === 0 ? { ...r, value: `0x${"0".repeat(63)}1` as Hex } : r));
    assert.notEqual(roundOutput(3n, bent), p3.recomputed);

    // Raffle: 20 entrants, 3 winners, target = the round after the open one.
    const entrants = Array.from({ length: 20 }, (_, i) => `0x${(0x1000 + i).toString(16).padStart(40, "0")}` as Hex);
    const open = (await pub.readContract({ address: beacon, abi: BEACON_ABI, functionName: "currentRound" })) as bigint;
    const creator = createWalletClient({ chain, account: privateKeyToAccount(KEYS[3]), transport: http(RPC) });
    const cTx = await creator.writeContract({ address: raffle, abi: RAFFLE_ABI, functionName: "create", args: [entrants, 3, open + 1n, "local raffle"], value: parseEther("0.3") });
    await pub.waitForTransactionReceipt({ hash: cTx });
    // Contributor 1 was removed after its slash (stake below the minimum). Withdraw and rejoin it with a new chain.
    await advance(1);
    const d1 = daemons[1];
    const w = await send(d1.ctx, d1.c, "withdraw", [d1.ctx.account.address]);
    assert.equal(w.status, "success");
    const seed2 = join(dir, "c1b.seed");
    writeSeedFile(seed2, 200);
    const ctx1b = setup({ ELYQUANT_CONTRIBUTOR_SEED_PATH: seed2, ELYQUANT_CONTRIBUTOR_GAS_KEY_PATH: join(dir, "c1.key"), ELYQUANT_RPC_URL: RPC, ELYQUANT_BEACON: beacon } as unknown as NodeJS.ProcessEnv);
    daemons[1] = { ctx: ctx1b, c: await clients(ctx1b) };
    await send(ctx1b, daemons[1].c, "join", [ctx1b.chainData.tip], parseEther("0.05"));
    await runRound([0]); // open round: only 0 expected → failed
    await runRound([0, 1]); // target round (or next) final
    let drawRound = open + 1n;
    while ((await status(drawRound)) === 2) drawRound++;
    const dTx = await creator.writeContract({ address: raffle, abi: RAFFLE_ABI, functionName: "draw", args: [1n, drawRound, entrants] });
    const dr = await pub.waitForTransactionReceipt({ hash: dTx });
    assert.equal(dr.status, "success");
    const rp = await proveRaffle(rpc, raffle, beacon, startBlock, 1n);
    assert.equal(rp.ok, true, JSON.stringify(rp.checks.filter((c) => !c.ok)));
    assert.equal(rp.winners.length, 3);
    assert.equal(rp.recomputed?.length, 3);
    assert.equal(rp.entrants.length, 20);
  } finally {
    anvil.kill("SIGTERM");
  }
});
