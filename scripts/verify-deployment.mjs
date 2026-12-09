// Proves that two deployed addresses run exactly this repository's ElyquantBeacon and ElyquantRaffle.
//   (cd contracts && ./setup.sh && forge build --force) && npm run contracts:artifacts -- --check
//   npm run verify-deployment -- --beacon 0x.. --beacon-tx 0x.. --raffle 0x.. --raffle-tx 0x..
// Prints OK/FAIL per check and exits non-zero on any FAIL. See scripts/verify-lib.mjs.
// RPC: VERIFY_RPC_URL from your shell, else the public Elysium endpoint (VERIFY_CHAIN_ID overrides 99901 for a local test chain).
// The beacon parameters are the ones in src/config/params.ts (VERIFY_PARAMS='{"minStake":"…",…}' overrides them for a test chain).
import { readFileSync } from "node:fs";
import { verifyDeployment } from "./verify-lib.mjs";

const RPC = process.env.VERIFY_RPC_URL || "https://rpc.elysium.kinetiq.xyz";
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

async function rpc(method, params) {
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (!body || typeof body !== "object" || !("result" in body || "error" in body)) throw new Error("malformed JSON-RPC answer");
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}

/** Reads BEACON_PARAMS from src/config/params.ts without a TypeScript loader (bigint literals with separators). */
function params() {
  if (process.env.VERIFY_PARAMS) return JSON.parse(process.env.VERIFY_PARAMS);
  const src = readFileSync(new URL("../src/config/params.ts", import.meta.url), "utf8");
  const pick = (k) => {
    const m = src.match(new RegExp(`${k}:\\s*([0-9_]+)n?`));
    if (!m) throw new Error(`${k} not found in src/config/params.ts`);
    return m[1].replace(/_/g, "");
  };
  return { minStake: pick("minStake"), slashAmount: pick("slashAmount"), revealWindow: pick("revealWindow"), minReveals: pick("minReveals") };
}

if (!opt("--beacon") || !opt("--raffle")) {
  console.log("usage: npm run verify-deployment -- --beacon <address> --beacon-tx <tx> --raffle <address> --raffle-tx <tx>");
  process.exit(2);
}
let ART;
try {
  ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
} catch {
  console.log("FAIL src/lib/contracts/artifacts.json is missing. Run: cd contracts && ./setup.sh && forge build --force && cd .. && npm run contracts:artifacts");
  process.exit(1);
}
const result = await verifyDeployment({ beacon: opt("--beacon"), beaconTx: opt("--beacon-tx"), raffle: opt("--raffle"), raffleTx: opt("--raffle-tx"), params: params(), rpc, ART });
for (const l of result.lines) console.log(l);
console.log(result.ok ? "MATCH: these addresses run ElyquantBeacon and ElyquantRaffle from this build." : "MISMATCH: do not trust this deployment.");
process.exit(result.ok ? 0 : 1);
