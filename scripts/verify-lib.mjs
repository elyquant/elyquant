// Checks behind `npm run verify-deployment` (pure: the caller passes the RPC function, so the rules are unit tested).
//
// How it decides that two addresses run this repository's ElyquantBeacon and ElyquantRaffle:
//   - Runtime code: this build's runtime with the immutables filled in with the expected values (the beacon's four
//     constructor parameters, the raffle's beacon address) must equal the code at the address byte for byte.
//   - Creation input: this build's creation code followed by the ABI-encoded constructor arguments, exactly.
//   - Behaviour: the beacon answers minStake/slashAmount/revealWindow/minReveals/currentRound, and the raffle's beacon()
//     is the beacon address.

export const CHAIN_ID = Number(process.env.VERIFY_CHAIN_ID || 99901);

const isAddr = (a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
const isTx = (h) => typeof h === "string" && /^0x[0-9a-fA-F]{64}$/.test(h);
const isHex = (h) => typeof h === "string" && /^0x[0-9a-fA-F]*$/.test(h);
const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
export const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const addrWord = (a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");

export const SEL = {
  minStake: "0x375b3c0a",
  slashAmount: "0x8802834e",
  revealWindow: "0x863d22c7",
  minReveals: "0xbc13b6c8",
  currentRound: "0x8a19c8bc",
  beacon: "0x59659e90",
};

/** The beacon's constructor arguments as they appear after the creation code. */
export const beaconArgs = (p) => word(p.minStake) + word(p.slashAmount) + word(p.revealWindow) + word(p.minReveals);
export const raffleArgs = (beacon) => addrWord(beacon);

/** Runtime code of `name` from this build with each immutable range filled with its expected 32-byte word. */
export function filledRuntime(ART, name, values) {
  let hex = ART[name].runtime.toLowerCase().replace(/^0x/, "");
  for (const im of ART[name].immutables) {
    const v = values[im.name];
    if (v === undefined) throw new Error(`no expected value for immutable ${im.name}`);
    const w = v.toLowerCase();
    if (w.length !== im.length * 2) throw new Error(`immutable ${im.name}: expected ${im.length} bytes`);
    hex = hex.slice(0, im.start * 2) + w + hex.slice((im.start + im.length) * 2);
  }
  return "0x" + hex;
}

export const beaconImmutables = (p) => ({ minStake: word(p.minStake), slashAmount: word(p.slashAmount), revealWindow: word(p.revealWindow), minReveals: word(p.minReveals) });

/** input: { beacon, beaconTx, raffle, raffleTx, params, rpc, ART }. Returns { ok, lines }. */
export async function verifyDeployment({ beacon, beaconTx, raffle, raffleTx, params, rpc, ART }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  const done = () => ({ ok: !failed, lines });

  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID}${CHAIN_ID === 99901 ? " (Elysium)" : ""}`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(beacon) || !isAddr(raffle)) {
    fail("give --beacon <address> and --raffle <address>");
    return done();
  }

  const targets = [
    { name: "ElyquantBeacon", at: beacon, tx: beaconTx, immutables: beaconImmutables(params), args: beaconArgs(params) },
    { name: "ElyquantRaffle", at: raffle, tx: raffleTx, immutables: { beacon: addrWord(beacon) }, args: raffleArgs(beacon) },
  ];

  for (const t of targets) {
    try {
      const c = await rpc("eth_getCode", [t.at, "latest"]);
      if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${t.at}`);
      if (String(c).toLowerCase() === filledRuntime(ART, t.name, t.immutables)) ok(`${t.name} at ${t.at}: runtime matches this build byte for byte (immutables filled with the expected values)`);
      else fail(`${t.name} at ${t.at}: runtime differs from this build with the expected parameters`);
    } catch (e) {
      fail(`${t.name}: ${e.message}`);
    }
  }

  try {
    const call = (to, data) => rpc("eth_call", [{ to, data }, "latest"]);
    const [ms, sa, rw, mr, cr, rb] = await Promise.all([call(beacon, SEL.minStake), call(beacon, SEL.slashAmount), call(beacon, SEL.revealWindow), call(beacon, SEL.minReveals), call(beacon, SEL.currentRound), call(raffle, SEL.beacon)]);
    const want = [word(params.minStake), word(params.slashAmount), word(params.revealWindow), word(params.minReveals)].map((w) => "0x" + w);
    if ([ms, sa, rw, mr].every((v, i) => same(v, want[i])) && isHex(cr) && cr.length === 66 && same(rb, "0x" + addrWord(beacon)))
      ok(`parameters answer as expected (minStake ${params.minStake}, slashAmount ${params.slashAmount}, revealWindow ${params.revealWindow}, minReveals ${params.minReveals}); currentRound ${BigInt(cr)}; raffle reads this beacon`);
    else fail("the views did not answer with the expected parameters");
  } catch (e) {
    fail(`views unreadable: ${e.message}`);
  }

  for (const t of targets) {
    if (!isTx(t.tx)) {
      fail(`${t.name}: no valid creation tx given; runtime alone is not a full match`);
      continue;
    }
    try {
      const [tx, rc] = await Promise.all([rpc("eth_getTransactionByHash", [t.tx]), rpc("eth_getTransactionReceipt", [t.tx])]);
      const want = ART[t.name].creation.toLowerCase() + t.args;
      if (!tx || !rc) fail(`${t.name}: creation tx ${t.tx} not found`);
      else if (rc.status !== "0x1") fail(`${t.name}: creation tx failed`);
      else if (!same(rc.contractAddress, t.at)) fail(`${t.name}: tx created ${rc.contractAddress}, not ${t.at}`);
      else if (tx.to) fail(`${t.name}: tx has a recipient, not a deployment`);
      else if (String(tx.input).toLowerCase() === want) ok(`${t.name}: creation input is exactly this build's creation code + the expected constructor arguments`);
      else fail(`${t.name}: creation input differs from this build with the expected constructor arguments`);
    } catch (e) {
      fail(`${t.name}: creation tx unreadable: ${e.message}`);
    }
  }
  return done();
}
