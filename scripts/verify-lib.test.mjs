import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toFunctionSelector } from "viem";
import { beaconArgs, beaconImmutables, filledRuntime, raffleArgs, SEL, verifyDeployment, word } from "./verify-lib.mjs";

const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const BEACON = A(0xbeac0);
const RAFFLE = A(0x4aff1e);
const TXB = `0x${"ab".repeat(32)}`;
const TXR = `0x${"cd".repeat(32)}`;
const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const PARAMS = { minStake: "50000000000000000", slashAmount: "5000000000000000", revealWindow: "600", minReveals: "2" };
const W = (n) => `0x${word(n)}`;

function chain(over = {}) {
  const codes = {
    [BEACON]: filledRuntime(ART, "ElyquantBeacon", beaconImmutables(PARAMS)),
    [RAFFLE]: filledRuntime(ART, "ElyquantRaffle", { beacon: BEACON.slice(2).padStart(64, "0") }),
    ...over.codes,
  };
  const txs = {
    [TXB]: { input: over.inputB ?? ART.ElyquantBeacon.creation + beaconArgs(PARAMS), to: null, created: BEACON, status: over.status ?? "0x1" },
    [TXR]: { input: over.inputR ?? ART.ElyquantRaffle.creation + raffleArgs(BEACON), to: null, created: over.createdR ?? RAFFLE, status: "0x1" },
  };
  const views = { [SEL.minStake]: W(PARAMS.minStake), [SEL.slashAmount]: W(over.slash ?? PARAMS.slashAmount), [SEL.revealWindow]: W(600), [SEL.minReveals]: W(2), [SEL.currentRound]: W(7), [SEL.beacon]: `0x${BEACON.slice(2).padStart(64, "0")}` };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1863d";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return views[params[0].data] ?? "0x";
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(method);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ beacon: BEACON, beaconTx: TXB, raffle: RAFFLE, raffleTx: TXR, params: PARAMS, rpc: chain(over), ART, ...args });

test("selectors in verify-lib are the ones in the ABI", () => {
  for (const [name, sel] of Object.entries(SEL)) {
    const abi = name === "beacon" ? ART.ElyquantRaffle.abi : ART.ElyquantBeacon.abi;
    const fn = abi.find((x) => x.type === "function" && x.name === name);
    assert.ok(fn, name);
    assert.equal(toFunctionSelector(fn), sel, name);
  }
});

test("immutables of both contracts are the expected names", () => {
  assert.deepEqual([...new Set(ART.ElyquantBeacon.immutables.map((i) => i.name))].sort(), ["minReveals", "minStake", "revealWindow", "slashAmount"]);
  assert.deepEqual([...new Set(ART.ElyquantRaffle.immutables.map((i) => i.name))], ["beacon"]);
});

test("a faithful deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.lines.filter((l) => l.startsWith("OK")).length, 6);
});

test("wrong chain, wrong code, wrong parameters, wrong creation input or missing tx fail", async () => {
  assert.equal((await run({ chainId: "0x1237" })).ok, false);
  assert.equal((await run({ codes: { [BEACON]: "0x6000" } })).ok, false);
  // Same code but deployed with another slash amount: the runtime immutables differ.
  const other = filledRuntime(ART, "ElyquantBeacon", beaconImmutables({ ...PARAMS, slashAmount: "1" }));
  assert.equal((await run({ codes: { [BEACON]: other } })).ok, false);
  assert.equal((await run({ slash: "1" })).ok, false);
  assert.equal((await run({ inputB: ART.ElyquantBeacon.creation + beaconArgs({ ...PARAMS, minReveals: 3 }) })).ok, false);
  assert.equal((await run({ inputR: ART.ElyquantRaffle.creation + raffleArgs(A(9)) })).ok, false);
  assert.equal((await run({ createdR: A(9) })).ok, false);
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({}, { beaconTx: undefined })).ok, false);
});

test("an unreachable RPC fails, never passes", async () => {
  const r = await verifyDeployment({ beacon: BEACON, raffle: RAFFLE, params: PARAMS, rpc: async () => { throw new Error("down"); }, ART });
  assert.equal(r.ok, false);
});
