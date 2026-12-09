import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CALL_DATA, MAX_FOREIGN_GAS, MAX_LOG_SPAN, checkBatch, isPlainRead, readTargets, runRelay } from "./relay";
// The relay knows the deployed ElyquantBeacon and ElyquantRaffle; tests pass their own known target too.
const OWN = { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168" };
const KNOWN = new Set([...readTargets(), OWN.address]);

const call = (to: string, data = "0x", extra: Record<string, unknown> = {}) => ({ method: "eth_call", params: [{ to, data, ...extra }, "latest"] });
const STRANGER = "0x000000000000000000000000000000000000dead";

test("reads of known contracts are priced", () => {
  const out = checkBatch([call(OWN.address, "0x18160ddd")], KNOWN);
  assert.ok("units" in out && out.units === 2);
});

test("unknown calls and signed transactions are refused", () => {
  assert.ok("error" in checkBatch([call(STRANGER)]));
  assert.ok("error" in checkBatch([call(STRANGER, "0xa9059cbb" + "0".repeat(128))]));
  assert.ok("error" in checkBatch([{ method: "eth_sendRawTransaction", params: ["0x02f8"] }]));
});

test("log queries: only this site's contracts, hex range within the span, plain topics", () => {
  const logs = (f: Record<string, unknown>) => checkBatch([{ method: "eth_getLogs", params: [f] }], KNOWN);
  const T = "0x" + "ab".repeat(32);
  assert.ok("units" in logs({ address: OWN.address, fromBlock: "0x1", toBlock: "0x2", topics: [T, null, [T, T]] }));
  assert.ok("units" in logs({ address: OWN.address, fromBlock: "0x0", toBlock: "0x" + MAX_LOG_SPAN.toString(16) }));
  assert.ok("error" in logs({ address: OWN.address, fromBlock: "0x0", toBlock: "0x" + (MAX_LOG_SPAN + 1).toString(16) }));
  assert.ok("error" in logs({ address: STRANGER, fromBlock: "0x1", toBlock: "0x2" }));
  assert.ok("error" in logs({ fromBlock: "0x1", toBlock: "0x2" }));
  assert.ok("error" in logs({ address: OWN.address, fromBlock: "earliest", toBlock: "latest" }));
  assert.ok("error" in logs({ address: OWN.address, fromBlock: "0x2", toBlock: "0x1" }));
  assert.ok("error" in logs({ address: OWN.address, blockHash: T }));
  assert.ok("error" in logs({ address: OWN.address, fromBlock: "0x1", toBlock: "0x2", topics: ["0x12"] }));
  assert.ok("error" in logs({ address: OWN.address, fromBlock: "0x1", toBlock: "0x2", topics: [T, T, T, T, T] }));
});

test("a plain read of any address is allowed, with a low gas cap", () => {
  const tx = { to: STRANGER, data: "0x06fdde03" } as Record<string, unknown>;
  assert.ok("units" in checkBatch([{ method: "eth_call", params: [tx, "latest"] }]));
  assert.equal(Number(BigInt(tx.gas as string)), MAX_FOREIGN_GAS);
  assert.ok("error" in checkBatch([call(STRANGER, "0x06fdde03", { gas: "0xffffff" })]));
  assert.equal(isPlainRead("0x70a08231" + "0".repeat(64)), true);
  assert.equal(isPlainRead("0x70a08231" + "0".repeat(66)), false);
});

test("no state overrides, odd fields, value or input tricks", () => {
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: OWN.address, data: "0x" }, "latest", {}] }], KNOWN));
  assert.ok("error" in checkBatch([call(OWN.address, "0x", { TO: STRANGER })], KNOWN));
  // value: only on our own contract (preflight of payable writes), never on a plain read of another address
  assert.ok("units" in checkBatch([call(OWN.address, "0x", { value: "0x1" })], KNOWN));
  assert.ok("error" in checkBatch([call(STRANGER, "0x06fdde03", { value: "0x1" })]));
  assert.ok("error" in checkBatch([call(OWN.address, "0x00", { input: "0x01" })], KNOWN));
  assert.ok("error" in checkBatch([call(OWN.address, `0x${"0".repeat(MAX_CALL_DATA)}`)], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: STRANGER, input: "0xa9059cbb" }, "latest"] }]));
});

test("estimates: our contracts or a plain HYPE transfer; value on estimates and own-contract calls", () => {
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ to: OWN.address, data: "0x12345678", value: "0x5" }] }], KNOWN));
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, value: "0x5" }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, data: "0xa9059cbb" + "0".repeat(128) }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, data: "0xdeadbeef" }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, value: "5" }] }]));
  // A raffle with 2,000 entrants (~64 KB of call data) fits; more than the cap does not.
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ to: OWN.address, data: "0x" + "00".repeat(66_000) }] }], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: OWN.address, data: "0x" + "00".repeat(MAX_CALL_DATA) }] }], KNOWN));
});

test("batch size and block reads", () => {
  assert.ok("error" in checkBatch([]));
  assert.ok("error" in checkBatch(Array.from({ length: 21 }, () => call(OWN.address, "0x18160ddd")), KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", true] }]));
  assert.ok("units" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", false] }]));
});

test("a refused budget never reaches the RPC", async () => {
  let reached = false;
  const out = await runRelay(call(OWN.address, "0x18160ddd"), {
    charge: async () => "slow down",
    one: async () => {
      reached = true;
      return { result: "0x" };
    },
    many: async () => [],
  });
  assert.equal(out.status, 429);
  assert.equal(reached, false);
});

test("a refused target costs budget and never reaches the RPC", async () => {
  let charged = 0;
  let reached = false;
  const out = await runRelay(call(STRANGER, "0xdeadbeef"), {
    charge: async (u) => {
      charged += u;
      return null;
    },
    one: async () => {
      reached = true;
      return { result: "0x" };
    },
    many: async () => [],
  });
  assert.equal(out.status, 400);
  assert.ok(charged > 0);
  assert.equal(reached, false);
});

test("a plain read of a foreign address passes the whole relay with the low gas cap (pricing pass does not leak its gas)", async () => {
  let gas = "";
  const out = await runRelay(call(STRANGER, "0x18160ddd"), { charge: async () => null, one: async (_m, p) => ((gas = (p[0] as { gas: string }).gas), { result: "0x" }), many: async () => [] });
  assert.equal(out.status, 200);
  assert.equal(Number(BigInt(gas)), MAX_FOREIGN_GAS);
});

test("a dead upstream is a 502", async () => {
  const out = await runRelay(call(OWN.address, "0x18160ddd"), { charge: async () => null, one: async () => ({ down: true }), many: async () => [] });
  assert.equal(out.status, 502);
});

test("only ElyquantBeacon and ElyquantRaffle (once deployed) are known targets; a non-plain read of another address is refused", () => {
  const t = readTargets();
  // Before deployment there are no contracts and no token: nothing is known by address.
  for (const a of t) assert.match(a, /^0x[0-9a-f]{40}$/);
  assert.ok("error" in checkBatch([call(STRANGER, "0xfeaf968c")]));
  // A beacon read (roundInfo selector) is refused for an unknown address and accepted when it is a known target.
  assert.ok("error" in checkBatch([call(STRANGER, "0x6b4c5c5d" + "0".repeat(64))]));
  assert.ok("units" in checkBatch([call(STRANGER, "0x6b4c5c5d" + "0".repeat(64))], new Set([STRANGER])));
});
