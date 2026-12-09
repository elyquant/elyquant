import { isAddress } from "@/config/brand";

/*
 * Elyquant's two contracts on Elysium (chain 99901).
 *   beacon  ElyquantBeacon: contributors with HYPE stakes and keccak256 hash chains, one round at a time, output from the
 *           sorted reveals, withholding slashed in finalize(), failed rounds marked failed. No owner, admin, fee or upgrade.
 *   raffle  ElyquantRaffle: prizes in HYPE drawn from the first final beacon round at or after a target round.
 * Deployed by the owner on 9 Dec 2026 from the fixed build (beacon block 20988470, raffle block 20988553). Check with:
 *   npm run verify-deployment -- --beacon <beacon> --beacon-tx <tx> --raffle <raffle> --raffle-tx <tx>
 * The earlier pre-fix pair (0xbd87…216b / 0x1acc…4af3) is abandoned and is not this project's deployment.
 */
const DEPLOYED = {
  beacon: "0xe2099ae2defc30e69f6b07302ad415f9f1f5ad04",
  raffle: "0x38b42ac72c17a920079f3a9c2a702c07c3479caf",
  /** Elysium (L2) block of the beacon's deployment receipt; log scans start here. */
  block: 20988470,
  beaconTx: "0x7d905ae18351dec731daa5aebda67a6a00d89d45553f9cd9dcddb113040614f4",
  raffleTx: "0x9a23644a06daa810951d4f404db4eda554e254437b7bc49d92070d0e585f6add",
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
