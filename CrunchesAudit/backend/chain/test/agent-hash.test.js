const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setup, ACTORS } = require("./helpers");
const { runDetector, buildFinding, commitHash } = require("../agent/findings");

const CHAIN_ID = 1n; // replace with the harness chain id, see below

test("agent commitHash matches FindingsCommitReveal.hashFinding, and the full flow pays out", async () => {
  const S = await setup();
  const id = await S.post();
  const det = runDetector("contracts/VulnerableVault.sol")[0];
  const { finding, description, salt } = buildFinding(det, S.vault.address);

  const offline = commitHash({ chainId: CHAIN_ID, cr: S.cr.address, bountyId: BigInt(id), auditor: ACTORS.auditor, finding, salt });
  const onchain = await S.hash(id, "auditor", finding, salt);
  assert.equal(offline.toLowerCase(), onchain.toLowerCase());

  await S.claim(id);
  await S.send("auditor", "cr", "commit", [id, onchain]);
  S.c.advance(12, 1n);
  await S.reveal(id, "auditor", finding, description, salt);
  assert.equal(await S.status(id), 4); // Revealed
  await S.send("other", "ev", "evaluate", [id]);
  assert.equal(await S.status(id), 5); // Paid
});