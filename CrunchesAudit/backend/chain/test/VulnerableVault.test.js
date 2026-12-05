const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setup, ACTORS, E18, START } = require("./helpers");

test("VulnerableVault: normal deposit and withdraw work", async () => {
  const S = await setup();
  await S.send("poster", "token", "approve", [S.vault.address, 2n ** 255n]);
  await S.send("poster", "vault", "deposit", [10n * E18]);
  assert.equal(await S.call("vault", "deposits", [ACTORS.poster]), 10n * E18);
  await S.send("poster", "vault", "withdraw", [4n * E18]);
  assert.equal(await S.bal("poster"), START - 6n * E18);
  await assert.rejects(S.send("other", "vault", "withdraw", [1n]), /reverted/); // cannot withdraw what you did not deposit
});

test("VulnerableVault: the planted bug. Any account can sweep every deposit", async () => {
  const S = await setup();
  await S.send("poster", "token", "approve", [S.vault.address, 2n ** 255n]);
  await S.send("poster", "vault", "deposit", [30n * E18]);
  await S.send("auditor2", "token", "approve", [S.vault.address, 2n ** 255n]);
  await S.send("auditor2", "vault", "deposit", [20n * E18]);
  assert.equal(await S.call("vault", "owner"), ACTORS.deployer); // the owner exists but is never checked
  await S.send("other", "vault", "emergencySweep", [ACTORS.other]);
  assert.equal(await S.bal("other"), START + 50n * E18);
  assert.equal(await S.bal(S.vault.address), 0n);
});
