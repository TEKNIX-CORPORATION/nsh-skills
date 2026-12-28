import assert from "node:assert/strict";
import { test } from "node:test";
import { satisfies } from "../../skills/nsh-app/scripts/core/version.mjs";

const CASES = [
  // [range, version, expected] — the answers Cargo's semver gives.
  [">=0.10, <0.11", "0.11.1", false],
  [">=0.10, <0.11", "0.10.9", true],
  [">=0.10.1, <0.11", "0.10.0", false],
  ["0.11", "0.11.9", true],
  ["0.11", "0.12.0", false],
  ["^0.11.1", "0.11.0", false],
  ["^1", "1.99.0", true],
  ["^0", "0.99.0", true],
  ["^0.0", "0.0.7", true],
  ["^0.0.3", "0.0.4", false],
  ["~0.11.1", "0.11.4", true],
  ["~0.11", "0.12.0", false],
  ["~1", "1.8.0", true],
  ["=0.11", "0.11.7", true],
  ["=0.11.1", "0.11.2", false],
  [">0.10", "0.10.5", false],
  [">0.10", "0.11.0", true],
  ["<=0.10", "0.10.99", true],
  ["<0.10", "0.10.0", false],
  ["*", "3.2.1", true],
  ["0.*", "0.45.0", true],
  ["0.11.*", "0.12.0", false],
  [">=0.10,<0.12", "0.9.10", false],
  [">=0.11", "0.11.1-nightly.4", true],
  // Not requirements: npm's syntax, empty text, junk.
  ["", "0.11.1", null],
  [">=0.10 <0.11", "0.10.1", null],
  ["^0.10 || ^0.11", "0.11.1", null],
  ["latest", "0.11.1", null],
  ["0.1.2.3", "0.11.1", null],
  [">=0.10,", "0.11.1", null],
  ["00.11", "0.11.1", null],
  [null, "0.11.1", null],
  [{ min: 1 }, "0.11.1", null],
  [">=0.11", "banana", null],
];

for (const [range, version, expected] of CASES) {
  test(`${JSON.stringify(range)} takes ${version}: ${expected}`, () => {
    assert.equal(satisfies(range, version), expected);
  });
}
