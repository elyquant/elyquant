import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MARK_V, TILE_V } from "../config/brandAssets";
import { OG_V } from "./seo";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sha8 = (f: string) => createHash("sha256").update(readFileSync(path.join(root, f))).digest("hex").slice(0, 8);

test("?v= versions match the brand files they point at", () => {
  assert.equal(OG_V, sha8("src/app/opengraph-image.jpg"));
  assert.equal(MARK_V, sha8("public/brand/mark.webp"));
  assert.equal(TILE_V, sha8("public/brand/mark-tile.webp"));
});

test("share images are the same file and the old placeholder share art is gone", () => {
  assert.equal(sha8("src/app/twitter-image.jpg"), sha8("src/app/opengraph-image.jpg"));
  assert.equal(existsSync(path.join(root, "public/brand/share.webp")), false);
});

test("favicon.ico carries 16, 32 and 48 px PNG entries", () => {
  const ico = readFileSync(path.join(root, "src/app/favicon.ico"));
  assert.equal(ico.readUInt16LE(2), 1);
  const n = ico.readUInt16LE(4);
  const sizes = Array.from({ length: n }, (_, i) => ico.readUInt8(6 + 16 * i));
  assert.deepEqual(sizes, [16, 32, 48]);
  for (let i = 0; i < n; i++) {
    const off = ico.readUInt32LE(6 + 16 * i + 12);
    assert.equal(ico.subarray(off + 1, off + 4).toString("latin1"), "PNG");
  }
});
