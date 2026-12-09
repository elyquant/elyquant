import { test } from "node:test";
import assert from "node:assert/strict";
import { BEACON_PARAMS } from "../config/params.ts";
import { fieldsFrom, parseDeployFields, sameArgs } from "./deployParams.ts";

test("the /deploy fields start at params.ts (1 HYPE stake, 0.05 HYPE slash) and parse back to the same values", () => {
  const f = fieldsFrom(BEACON_PARAMS);
  assert.deepEqual(f, { minStake: "1", slashAmount: "0.05", revealWindow: "600", minReveals: "2" });
  const r = parseDeployFields(f);
  assert.ok(r.ok);
  assert.ok(sameArgs(r.args, BEACON_PARAMS));
});

test("/deploy refuses values the constructor would revert on", () => {
  const base = fieldsFrom(BEACON_PARAMS);
  for (const bad of [
    { minStake: "0" },
    { minStake: "abc" },
    { slashAmount: "0" },
    { slashAmount: "2" },
    { revealWindow: "29" },
    { revealWindow: "86401" },
    { revealWindow: "60.5" },
    { minReveals: "0" },
    { minReveals: "17" },
  ]) {
    assert.equal(parseDeployFields({ ...base, ...bad }).ok, false, JSON.stringify(bad));
  }
  const edited = parseDeployFields({ ...base, minStake: "0.5", slashAmount: "0.02" });
  assert.ok(edited.ok);
  assert.equal(edited.args.minStake, 5n * 10n ** 17n);
  assert.equal(sameArgs(edited.args, BEACON_PARAMS), false);
});
