const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { setup, expectRevert, ACTORS, SALT, DESC, SWEEP, ST, WINDOW } = require("./helpers");
const { zeroPadValue } = require("ethers");

describe("FindingsCommitReveal", () => {
  test("setEscrow: once only", async () => {
    const S = await setup();
    await expectRevert(S.send("deployer", "cr", "setEscrow", [ACTORS.other]), "EscrowAlreadySet");
  });

  test("setEscrow by a non-deployer reverts", async () => {
    const S = await setup();
    const fresh = await S.c.deploy(ACTORS.deployer, "FindingsCommitReveal");
    await expectRevert(S.c.send(ACTORS.other, fresh.address, fresh.iface, "setEscrow", [ACTORS.other]), "NotDeployer");
  });

  test("commit: only the assigned auditor, only while Claimed", async () => {
    const S = await setup();
    const id = await S.post();
    const f = S.finding();
    const h = await S.hash(id, "auditor", f);
    await expectRevert(S.send("auditor", "cr", "commit", [id, h]), "NotAllowed"); // still Open: nobody is the assigned auditor yet
    await S.claim(id);
    await expectRevert(S.send("other", "cr", "commit", [id, await S.hash(id, "other", f)]), "NotAllowed");
    await S.send("auditor", "cr", "commit", [id, h]);
    assert.equal(await S.status(id), ST.Committed);
  });

  test("commit: empty hash and double commit are rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    await expectRevert(S.send("auditor", "cr", "commit", [id, zeroPadValue("0x", 32)]), "EmptyCommitment");
    await S.commit(id);
    await expectRevert(S.send("auditor", "cr", "commit", [id, SALT]), "AlreadyCommitted");
  });

  test("commit after the commit window is rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    S.c.advance(WINDOW + 1n);
    await expectRevert(S.send("auditor", "cr", "commit", [id, await S.hash(id, "auditor", S.finding())]), "PastDeadline");
  });

  test("reveal: needs a commit, a later block, exact data", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    await expectRevert(S.reveal(id), "NothingCommitted");
    const f = await S.commit(id);
    await expectRevert(S.reveal(id, "auditor", f), "SameBlockReveal");
    S.c.advance(12, 1n);
    await expectRevert(S.reveal(id, "auditor", f, DESC + "x"), "HashMismatch");              // description changed
    await expectRevert(S.reveal(id, "auditor", f, DESC, zeroPadValue("0x99", 32)), "HashMismatch"); // wrong salt
    await expectRevert(S.reveal(id, "auditor", S.finding(3)), "HashMismatch");               // severity changed
    await expectRevert(S.reveal(id, "auditor", S.finding(4, ACTORS.other)), "HashMismatch"); // target changed
    await expectRevert(S.reveal(id, "auditor", S.finding(4, S.vault.address, "0xdeadbeef")), "HashMismatch"); // selector changed
    await S.reveal(id, "auditor", f);
    assert.equal(await S.status(id), ST.Revealed);
  });

  test("reveal twice is rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    await expectRevert(S.reveal(id), "AlreadyRevealed");
  });

  test("reveal after the reveal window is rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    const f = await S.commit(id);
    S.c.advance(WINDOW + 1n, 1n);
    await expectRevert(S.reveal(id, "auditor", f), "PastDeadline");
  });

  test("hash binds the auditor: same finding, different auditor, different hash", async () => {
    const S = await setup();
    const id = await S.post();
    const f = S.finding();
    assert.notEqual(await S.hash(id, "auditor", f), await S.hash(id, "auditor2", f));
  });

  test("hash binds the bounty: a commitment cannot be replayed on another bounty", async () => {
    const S = await setup();
    const a = await S.post(), b = await S.post();
    const f = S.finding();
    assert.notEqual(await S.hash(a, "auditor", f), await S.hash(b, "auditor", f));
    await S.claim(a); await S.claim(b);
    const ha = await S.hash(a, "auditor", f);
    await S.send("auditor", "cr", "commit", [b, ha]); // commits bounty a's hash on bounty b
    S.c.advance(12, 1n);
    await expectRevert(S.reveal(b, "auditor", f), "HashMismatch");
  });

  test("hash binds the salt: unsalted guesses cannot be verified without it", async () => {
    const S = await setup();
    const id = await S.post();
    const f = S.finding();
    assert.notEqual(await S.hash(id, "auditor", f, SALT), await S.hash(id, "auditor", f, zeroPadValue("0x01", 32)));
  });

  test("revealed finding is stored and readable", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    const f = await S.call("cr", "getFinding", [id]);
    assert.equal(f[0], S.vault.address);
    assert.equal(f[1], SWEEP);
    assert.equal(Number(f[2]), 4);
  });
});
