/*
 * The team's own contributors. The order asks for three, each with its own key on the owner's machine, run with
 * contributor/run.ts. Joining is open to anyone; these addresses are only labelled "team" on the site so visitors can tell
 * them apart. Empty until the owner runs `npm run contributor:keygen` three times and joins with each key.
 * Format: { address: "0x…40 hex", label: "team-1" }.
 */
export const TEAM_CONTRIBUTORS: { address: string; label: string }[] = [];

/** The team's first raffle (owner provides the prize and the entrant list). 0 = none yet. */
export const FIRST_TEAM_RAFFLE = 0;
