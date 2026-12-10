// Single place to change project identity. Everything on the site reads from here.
// To publish the real contract address, replace the value of CA below. The header pill, the footer, the token page
// and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not published yet".

/** Contract address of $ELYQUANT on Elysium, live since 10 Dec 2026 (launched on Montra). */
const CA: string = "0x9e4409ac69b0e77e382c41304059250fb3e275b3";

/**
 * True once the domain points at this deployment. While false, the production *.vercel.app host is served as is (kept
 * out of search with noindex) instead of redirecting to a domain that does not serve the site.
 * 9 Dec 2026 (evening): useelyquant.xyz serves this site from Vercel (/ 200, /deploy 404), so the production vercel.app
 * host now redirects to it.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "Elyquant";
const SHORT = "Elyquant";
const SLUG = "elyquant";
/** Shown upper case everywhere. The only place the ticker is written. */
const TICKER = "ELYQUANT";
const DOMAIN = "useelyquant.xyz";
/** X account of the project (named by the owner 9 Dec 2026). Empty hides every X link and meta tag. */
const X_HANDLE: string = "use_elyquant";

export const BRAND = {
  name: NAME,
  short: SHORT,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tokenName: "Elyquant",
  slogan: "A public random number every round on Elysium, built from hash chains instead of elliptic curves.",
  tagline: "Anyone can check every value.",
  category: "Public random numbers from keccak256 hash chains",
  chainName: "Elysium",
  description: `${NAME} is a public random-number beacon on Elysium built only from keccak256 hash chains. Contributors stake HYPE, commit the tip of a hash chain and reveal one value per round; the contract checks every value, combines them into the round's number and slashes anyone who stays silent. Any round can be recomputed in your browser from the chain's own events. No curves, no signatures, no owner.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  // Public source repository (named by the owner 9 Dec 2026).
  github: "https://github.com/elyquant/elyquant",
  ca: CA,
  /** Fallback address for private security reports. */
  securityEmail: `security@${DOMAIN}`,
} as const;

/** True once BRAND.github points at an actual repository, not the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoint by default. An operator can point the site at a private RPC with ELYSIUM_RPC_URL (server) /
// NEXT_PUBLIC_ELYSIUM_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.elysium.kinetiq.xyz";

/*
 * Elysium facts checked from this machine on 9 Dec 2026: chain id 0x1863d (99901), gas token HYPE, head block ~20.94 M,
 * about 0.11 s per block, base fee ~0.50 gwei, the public RPC answers CORS (Access-Control-Allow-Origin: *) so a browser can
 * read it directly. No Chainlink on Elysium, so nothing on this site is priced in USD.
 */
export const CHAIN = {
  id: 99901,
  hex: "0x1863d",
  name: "Elysium",
  nativeSymbol: "HYPE",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC,
  /** Read fallback for the browser (the public host; a private endpoint, when set, is tried first). */
  fallbackRpc: PUBLIC_RPC,
  explorer: "https://elysium.kinetiq.xyz",
} as const;

/** wallet_addEthereumChain parameters: the gas token is named HYPE, never "Ether". */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: CHAIN.nativeSymbol, symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ELYSIUM_RPC_URL || process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export function explorerAddress(address: string) {
  return `${CHAIN.explorer}/address/${address}`;
}
export function explorerToken(address: string) {
  return `${CHAIN.explorer}/token/${address}`;
}
export function explorerTx(hash: string) {
  return `${CHAIN.explorer}/tx/${hash}`;
}
export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** Chart links: DEXTools (the owner's choice for charts), Elysium slug "elysium". */
export const DEXTOOLS_CHAIN = "elysium";
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/${DEXTOOLS_CHAIN}/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * $ELYQUANT launched on Montra (10 Dec 2026; same token implementation as the owner's other Montra launches).
 * Elyquant itself never needs the token: every round, proof and raffle works without it.
 */
export const LAUNCHPAD = {
  name: "Montra",
  tokenUrl: (address: string) => `https://montramarkets.xyz/token/${address.toLowerCase()}`,
} as const;

/** Launchpad link for the token, or null while no launchpad is named (or the CA is not set). */
export function buyUrl(): string | null {
  return isAddress(BRAND.ca) && LAUNCHPAD.name ? LAUNCHPAD.tokenUrl(BRAND.ca) : null;
}
