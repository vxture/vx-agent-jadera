import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canonical, digest } from "../dist/execution/contracts.js";
import { retryDelay } from "../dist/execution/worker.js";

test("persisted fingerprints retain ordinal key order across locales and nested inputs", () => {
  const input = { "中": 1, "ä": { z: 2, A: 3 }, Z: [4, { b: 5, a: 6 }], a: 7 };
  const expected = '{"Z":[4,{"a":6,"b":5}],"a":7,"ä":{"A":3,"z":2},"中":1}';
  assert.equal(canonical(input), expected);
  assert.equal(digest(input), createHash("sha256").update(expected).digest("hex"));
  assert.equal(digest({ a: 7, Z: [4, { a: 6, b: 5 }], "ä": { A: 3, z: 2 }, "中": 1 }), digest(input));
  assert.notEqual(digest({ ...input, a: 8 }), digest(input));
});

test("retry scheduling honors exponential bounds, provider delay and the one hour ceiling", () => {
  for (const base of [1, 3, 10, 1000]) {
    for (const attempt of [1, 2, 7, 32]) {
      const minimum = base * 2 ** Math.min(attempt - 1, 6);
      for (let sample = 0; sample < 16; sample++) {
        const delay = retryDelay(attempt, base);
        assert(Number.isInteger(delay));
        assert(delay >= minimum && delay < minimum + Math.ceil(base / 4));
      }
    }
  }
  assert.equal(retryDelay(1, 1000, 10000), 10000);
  assert.equal(retryDelay(32, 3600000), 3600000);
  assert.equal(retryDelay(1, 1000, 7200000), 3600000);
});
