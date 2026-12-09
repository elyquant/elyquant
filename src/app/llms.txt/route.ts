import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, beaconLive, raffleLive } from "@/config/contracts";
import { BEACON_PARAMS } from "@/config/params";
import { formatEther } from "viem";
import { QUANT_LINE, TEAM_TRUST_LINE } from "@/config/trust";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> Public random numbers on ${CHAIN.name}, built only from keccak256 hash chains. Contributors stake HYPE (minimum ${formatEther(BEACON_PARAMS.minStake)}), commit the tip of a hash chain with join(tip) and reveal one value per round with reveal(round, value); the contract accepts a value only if keccak256(value) equals the contributor's previous value. After the ${BEACON_PARAMS.revealWindow}-second window anyone calls finalize(round): with at least ${BEACON_PARAMS.minReveals} reveals the round is final and its number is keccak256(abi.encodePacked(uint256 round, then each (address, value) pair sorted by address)); with fewer it is failed and has no number. Every expected contributor that did not reveal loses ${formatEther(BEACON_PARAMS.slashAmount)} HYPE, locked in the contract for good. Contracts read a number with getRandom(round), which refuses open and failed rounds. Known limit: the last contributor to reveal can withhold to choose between two outputs (one bit), at the cost of a slash; colluding contributors get more choices. ElyquantRaffle draws HYPE prizes from the first final round at or after a target round. Neither contract has an owner, admin, pause, fee or upgrade path. The ${BRAND.symbol} token is not needed for any of this; its features are a Concept.`,
    "",
    TEAM_TRUST_LINE,
    QUANT_LINE,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), gas HYPE`,
    `Rounds (live): ${BRAND.url}/rounds · one round with an in-browser recompute: ${BRAND.url}/round/<n>`,
    `Contributors: ${BRAND.url}/contributors`,
    `Raffle: ${BRAND.url}/raffle`,
    `Evidence (tests, gas, running cost): ${BRAND.url}/evidence`,
    `How it works: ${BRAND.url}/docs`,
    `JSON: ${BRAND.url}/api/chain · ${BRAND.url}/api/round/<n> · ${BRAND.url}/api/raffles · ${BRAND.url}/api/raffle/<id>`,
    `Proof of deployment: ${BRAND.url}/api/proof`,
    `Health: ${BRAND.url}/api/health`,
    `ElyquantBeacon: ${beaconLive() ? CONTRACTS.beacon : "not deployed yet"}`,
    `ElyquantRaffle: ${raffleLive() ? CONTRACTS.raffle : "not deployed yet"}`,
    ...(beaconLive() && raffleLive()
      ? [`Deployed: beacon at ${CHAIN.name} block ${CONTRACTS.block} (tx ${CONTRACTS.beaconTx}), raffle tx ${CONTRACTS.raffleTx}; source verified on Sourcify (https://repo.sourcify.dev/${CHAIN.id}/${CONTRACTS.beacon}); check with npm run verify-deployment`]
      : []),
    ...(hasGithub ? [`Source: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
