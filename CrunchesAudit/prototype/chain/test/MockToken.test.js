const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setup, expectRevert, ACTORS, E18, START } = require("./helpers");

test("MockToken: mint, transfer, allowance", async () => {
  const S = await setup();
  assert.equal(await S.bal("poster"), START);
  await S.send("poster", "token", "transfer", [ACTORS.other, 5n * E18]);
  assert.equal(await S.bal("other"), START + 5n * E18);
  assert.equal(await S.bal("poster"), START - 5n * E18);
});

test("MockToken: transfer above balance and transferFrom above allowance revert", async () => {
  const S = await setup();
  await assert.rejects(S.send("poster", "token", "transfer", [ACTORS.other, START + 1n]), /reverted/);
  await S.send("poster", "token", "approve", [ACTORS.other, 10n]);
  await assert.rejects(S.send("other", "token", "transferFrom", [ACTORS.poster, ACTORS.other, 11n]), /reverted/);
  await S.send("other", "token", "transferFrom", [ACTORS.poster, ACTORS.other, 10n]);
  assert.equal(await S.call("token", "allowance", [ACTORS.poster, ACTORS.other]), 0n);
});
