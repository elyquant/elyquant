import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keccak256 } from "viem";
import { checkFile, keysConfigured, loadChain, parseSeedFile } from "./keys.ts";
import { writeSeedFile } from "./keygen.ts";

const dir = mkdtempSync(join(tmpdir(), "elyquant-keys-"));

test("without env the contributor reports 'not configured' instead of crashing", () => {
  const s = keysConfigured({} as NodeJS.ProcessEnv);
  assert.equal(s.ok, false);
  assert.match((s as { reason: string }).reason, /ELYQUANT_CONTRIBUTOR_SEED_PATH is not set/);
});

test("files readable by others are refused", () => {
  const p = join(dir, "loose.seed");
  writeFileSync(p, "x");
  chmodSync(p, 0o644);
  assert.match(checkFile(p, "X") ?? "", /chmod 600/);
  chmodSync(p, 0o600);
  assert.equal(checkFile(p, "X"), null);
  assert.match(checkFile(join(dir, "missing"), "X") ?? "", /does not exist/);
});

test("seed file format is checked", () => {
  assert.throws(() => parseSeedFile("0x12\n100"), /64 hex/);
  assert.throws(() => parseSeedFile(`0x${"a".repeat(64)}\nabc`), /chain length/);
  assert.deepEqual(parseSeedFile(`0x${"a".repeat(64)}\n100\n`), { seed: `0x${"a".repeat(64)}`, length: 100 });
});

test("keygen writes a 600 file, never overwrites, and its chain links back to the tip", () => {
  const p = join(dir, "c1.seed");
  const out = writeSeedFile(p, 50);
  assert.equal(checkFile(p, "seed"), null);
  assert.throws(() => writeSeedFile(p, 50), /EEXIST/);
  const chain = loadChain(p);
  assert.equal(chain.tip, out.tip);
  // reveal 1 hashes to the tip, reveal 2 hashes to reveal 1.
  assert.equal(keccak256(chain.reveal(1)), chain.tip);
  assert.equal(keccak256(chain.reveal(2)), chain.reveal(1));
  assert.throws(() => chain.reveal(50), /outside this chain/);
});

test("keygen's join hint follows the minimum stake (twice it), never a hard-coded amount", async () => {
  const { joinHint } = await import("./keygen.ts");
  const { BEACON_PARAMS } = await import("../src/config/params.ts");
  assert.match(joinHint(), /--join 2 \(minimum stake 1 HYPE\)$/);
  assert.equal(BEACON_PARAMS.minStake, 10n ** 18n);
  assert.match(joinHint(5n * 10n ** 17n), /--join 1 \(minimum stake 0\.5 HYPE\)$/);
});
