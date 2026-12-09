import { isAddress } from "@/config/brand";

/*
 * Elyquant's two contracts on Elysium (chain 99901).
 *   beacon  ElyquantBeacon: contributors with HYPE stakes and keccak256 hash chains, one round at a time, output from the
 *           sorted reveals, withholding slashed in finalize(), failed rounds marked failed. No owner, admin, fee or upgrade.
 *   raffle  ElyquantRaffle: prizes in HYPE drawn from the first final beacon round at or after a target round.
 * Not deployed yet (9 Dec 2026). After the owner deploys from the localhost-only /deploy page, fill in DEPLOYED and check:
 *   npm run verify-deployment -- --beacon <beacon> --beacon-tx <tx> --raffle <raffle> --raffle-tx <tx>
 */
const DEPLOYED = {
  beacon: "TBA",
  raffle: "TBA",
  /** Elysium (L2) block of the beacon's deployment receipt; log scans start here. */
  block: 0,
  beaconTx: "",
  raffleTx: "",
};

/**
 * Local tests only: NEXT_PUBLIC_ELYQUANT_TEST_CONTRACTS='{"beacon":"0x…","raffle":"0x…","block":1}' at build time points a
 * second build at contracts on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_ELYQUANT_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.beacon) && isAddress(v.raffle) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const beaconLive = () => isAddress(CONTRACTS.beacon);
export const raffleLive = () => isAddress(CONTRACTS.raffle);
