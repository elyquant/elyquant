"use client";

import { useState } from "react";
import { encodeAbiParameters, formatEther, type Hex } from "viem";
import { CHAIN, explorerAddress, explorerTx, isAddress } from "@/config/brand";
import { CONTRACTS, beaconLive } from "@/config/contracts";
import { BEACON_PARAMS } from "@/config/params";
import artifacts from "@/lib/contracts/artifacts.json";
import { explain, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

const A = artifacts.contracts;

/*
 * Sends the two creation transactions from the connected wallet: ElyquantBeacon with the parameters in src/config/params.ts,
 * then ElyquantRaffle pointing at that beacon. Neither contract has an owner. Gas and EIP-1559 fees are estimated and the HYPE
 * balance checked by the wallet provider before each prompt. After the receipts it prints what to paste into
 * src/config/contracts.ts and the verify command.
 */
type Done = { address: string; block: number; hash: string };

export function DeployPanel() {
  const w = useWallet();
  const { open } = useWalletModal();
  const [beacon, setBeacon] = useState<Done | null>(beaconLive() ? { address: CONTRACTS.beacon, block: CONTRACTS.block, hash: CONTRACTS.beaconTx } : null);
  const [raffle, setRaffle] = useState<Done | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const beaconArgs = encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint64" }, { type: "uint16" }], [BEACON_PARAMS.minStake, BEACON_PARAMS.slashAmount, BigInt(BEACON_PARAMS.revealWindow), BEACON_PARAMS.minReveals]);

  const send = async (which: "beacon" | "raffle") => {
    if (!w.address) return open();
    setError(null);
    setBusy(`Confirm the ${which === "beacon" ? "ElyquantBeacon" : "ElyquantRaffle"} creation in the wallet…`);
    try {
      const data = which === "beacon" ? A.ElyquantBeacon.creation + beaconArgs.slice(2) : A.ElyquantRaffle.creation + encodeAbiParameters([{ type: "address" }], [beacon!.address as Hex]).slice(2);
      const hash = await w.sendTransaction({ data });
      setBusy(`Sent ${hash}, waiting for the block…`);
      const r = await waitForReceipt(hash, 180_000);
      if (!r.ok || !r.contractAddress) throw new Error("The creation transaction reverted.");
      const done = { address: r.contractAddress, block: r.blockNumber, hash };
      if (which === "beacon") setBeacon(done);
      else setRaffle(done);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }} data-testid="deploy-panel">
      <section className="panel">
        <dl className="kv">
          <dt>Chain</dt>
          <dd>
            {CHAIN.name} ({CHAIN.id})
          </dd>
          <dt>Wallet</dt>
          <dd>{w.address ? `${w.address} · ${w.onChain ? CHAIN.name : "wrong network"}` : "not connected"}</dd>
          <dt>ElyquantBeacon</dt>
          <dd>
            {(A.ElyquantBeacon.creation.length - 2) / 2} bytes · sha256 <span className="hex">{A.ElyquantBeacon.sha256}</span>
          </dd>
          <dt>Constructor</dt>
          <dd className="mono">
            minStake {formatEther(BEACON_PARAMS.minStake)} HYPE · slash {formatEther(BEACON_PARAMS.slashAmount)} HYPE · window {BEACON_PARAMS.revealWindow} s · k {BEACON_PARAMS.minReveals}
          </dd>
          <dt>ElyquantRaffle</dt>
          <dd>
            {(A.ElyquantRaffle.creation.length - 2) / 2} bytes · sha256 <span className="hex">{A.ElyquantRaffle.sha256}</span>
          </dd>
          <dt>Owner / admin</dt>
          <dd>none in either contract</dd>
        </dl>
        {w.address && !w.onChain ? <p className="hint warn">Switch the wallet to {CHAIN.name} first (menu in the header).</p> : null}
        <div className="row" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-solid" onClick={() => send("beacon")} disabled={!!busy || !!beacon || (!!w.address && !w.onChain)} data-testid="deploy-beacon">
            {w.address ? (beacon ? "ElyquantBeacon deployed" : "1. Deploy ElyquantBeacon") : "Connect the deployer wallet"}
          </button>
          <button type="button" className="btn btn-solid" onClick={() => send("raffle")} disabled={!!busy || !beacon || !isAddress(beacon.address) || !!raffle || !w.address || !w.onChain} data-testid="deploy-raffle">
            {raffle ? "ElyquantRaffle deployed" : "2. Deploy ElyquantRaffle"}
          </button>
        </div>
        {busy ? <p className="hint">{busy}</p> : null}
        {error ? <p className="hint bad">{error}</p> : null}
      </section>
      {beacon && raffle ? (
        <section className="panel" data-testid="deploy-done">
          <h2 className="h3">Deployed</h2>
          <p className="hint">
            <a href={explorerAddress(beacon.address)} target="_blank" rel="noreferrer">
              ElyquantBeacon {beacon.address}
            </a>{" "}
            ·{" "}
            <a href={explorerTx(beacon.hash)} target="_blank" rel="noreferrer">
              tx
            </a>
            <br />
            <a href={explorerAddress(raffle.address)} target="_blank" rel="noreferrer">
              ElyquantRaffle {raffle.address}
            </a>{" "}
            ·{" "}
            <a href={explorerTx(raffle.hash)} target="_blank" rel="noreferrer">
              tx
            </a>
          </p>
          <p className="hint">1. Put these values in src/config/contracts.ts (DEPLOYED):</p>
          <pre className="code">{`beacon: "${beacon.address}",\nraffle: "${raffle.address}",\nblock: ${beacon.block},\nbeaconTx: "${beacon.hash}",\nraffleTx: "${raffle.hash}",`}</pre>
          <p className="hint">2. Check the bytecode against this build:</p>
          <pre className="code">{`npm run verify-deployment -- --beacon ${beacon.address} --beacon-tx ${beacon.hash} --raffle ${raffle.address} --raffle-tx ${raffle.hash}`}</pre>
          <p className="hint">3. Publish the source: node referensi/tools/sourcify-verify.mjs (see referensi/explorer/VERIFY.txt).</p>
        </section>
      ) : null}
    </div>
  );
}
