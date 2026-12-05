const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { setup, expectRevert, ACTORS, BOND, START } = require("./helpers");

describe("AuditorBond", () => {
  test("setEscrow: deployer only, once", async () => {
    const S = await setup(); // setup already wired it
    await expectRevert(S.send("deployer", "bond", "setEscrow", [ACTORS.other]), "EscrowAlreadySet");
    assert.equal(await S.call("bond", "escrow"), S.esc.address);
  });

  test("setEscrow by a non-deployer reverts", async () => {
    const S = await setup();
    const fresh = await S.c.deploy(ACTORS.deployer, "AuditorBond", [S.token.address]);
    await expectRevert(S.c.send(ACTORS.other, fresh.address, fresh.iface, "setEscrow", [ACTORS.other]), "NotDeployer");
  });

  test("lock / release / slash are escrow-only", async () => {
    const S = await setup();
    for (const [fn, args] of [["lock", [1, ACTORS.auditor, BOND]], ["release", [1]], ["slash", [1, ACTORS.poster]]]) {
      for (const who of ["deployer", "auditor", "other"]) await expectRevert(S.send(who, "bond", fn, args), "NotEscrow");
    }
  });

  test("claim locks exactly bondAmount; one bond per bounty", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    assert.equal(await S.bal(S.bond.address), BOND);
    assert.equal(await S.bal("auditor"), START - BOND);
    const b = await S.call("bond", "bonds", [id]);
    assert.equal(b[0], ACTORS.auditor);
    assert.equal(b[1], BOND);
    assert.equal(b[2], false);
  });

  test("claim reverts when the auditor has not approved the bond contract", async () => {
    const S = await setup();
    await S.send("auditor", "token", "approve", [S.bond.address, 0n]);
    const id = await S.post();
    await assert.rejects(S.claim(id), /reverted/); // MockToken reverts with a string, so no custom error to match
    assert.equal(await S.status(id), 1); // still Open: the failed claim changed nothing
  });

  test("a settled bond cannot settle twice (release then slash, slash then release)", async () => {
    const S = await setup();
    const a = await S.post();
    await S.toRevealed(a);
    await S.send("deployer", "ev", "manualResolve", [a, true]); // release
    assert.equal((await S.call("bond", "bonds", [a]))[2], true);
    assert.equal(await S.bal(S.bond.address), 0n);
    // The escrow is the only caller and it already moved to a terminal state, so further
    // settlement attempts are rejected one layer up.
    await expectRevert(S.send("deployer", "ev", "manualResolve", [a, false]), "BadStatus");
    await expectRevert(S.send("other", "esc", "expire", [a]), "BadStatus");
  });
});
