import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import ARTIFACTS from "./contracts/artifacts.json";
import { creationSha256 } from "./creationHash";

test("creationSha256 hashes the decoded bytes, not the hex text", () => {
  assert.equal(creationSha256("0x00ff"), createHash("sha256").update(Uint8Array.from([0x00, 0xff])).digest("hex"));
  assert.notEqual(creationSha256("0x00ff"), createHash("sha256").update("0x00ff").digest("hex"));
  assert.equal(creationSha256("0x"), createHash("sha256").update(Buffer.alloc(0)).digest("hex"));
  assert.throws(() => creationSha256("0xabc"));
  assert.throws(() => creationSha256("0xzz"));
});

for (const name of ["ElyquantBeacon", "ElyquantRaffle"] as const) {
  test(`${name}: creation hash in artifacts.json equals sha256 of the bytecode bytes`, () => {
    const c = ARTIFACTS.contracts[name];
    const expected = createHash("sha256").update(Buffer.from(c.creation.slice(2), "hex")).digest("hex");
    assert.equal(creationSha256(c.creation), expected);
    assert.equal(c.sha256, expected);
  });
}
