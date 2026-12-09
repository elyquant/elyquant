import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/*
 * Words this project never uses (patterns are written with [x] classes so this file does not contain them itself) in anything a visitor, a reader of the source or a holder sees: site copy, metadata,
 * llms.txt, the daemon's messages and the contracts' comments.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIRS = ["src", "contributor", "scripts", "contracts/src", "contracts/test"];
const BANNED: [RegExp, string][] = [
  [/\b[A][I]\b/, "the two-letter acronym for machine intelligence"],
  [/\ba[u]dit(ed|s|ing)?\b|\buna[u]dited\b/i, "review-claim word family"],
  [/m[e]me ?coin/i, "banned token wording"],
  [/p[l]anned use/i, "banned roadmap wording"],
  [/c[o]mmunity token/i, "banned token wording"],
  [/quantum[- ](proof|safe)|unbreakable|q-day/i, "quantum overclaim"],
  [/\bguarantee(d|s)?\b/i, "guarantee"],
  [/\bsafe\b|\bsafely\b|secure your/i, "safe/secure claim"],
  [/\bAPY\b|\bAPR\b|\bprofit|price target/i, "returns language"],
  [/q[n]tm|q[n]tum/i, "named competitor"],
  [/\bsimulat|\bpractice\b|\bdemo\b|test credits/i, "simulation wording"],
  [/c[l]one|d[u]plicat/i, "forbidden repo word"],
];

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|mjs|sol|css)$/.test(name) && !name.endsWith(".test.ts") && name !== "copy-claims.test.ts") yield p;
  }
}

test("no banned words in source, copy or comments", () => {
  const hits: string[] = [];
  for (const d of DIRS)
    for (const f of files(path.join(root, d))) {
      const text = readFileSync(f, "utf8");
      text.split("\n").forEach((line, i) => {
        // The JSON-RPC block tag "safe" is a protocol keyword, not a claim.
        const checked = line.replace(/\|safe\|/g, "|");
        for (const [re, why] of BANNED) if (re.test(checked)) hits.push(`${path.relative(root, f)}:${i + 1} [${why}] ${line.trim().slice(0, 120)}`);
      });
    }
  assert.deepEqual(hits, []);
});
