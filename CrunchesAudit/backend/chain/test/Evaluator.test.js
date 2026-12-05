const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { setup, expectRevert, ACTORS, ST, SWEEP, REWARD, START, BOND } = require("./helpers");

describe("Evaluator", () => {
  test("owner-only: registerVuln, manualResolve; setEscrow once", async () => {
    const S = await setup();
    await expectRevert(S.send("other", "ev", "registerVuln", [S.vault.address, SWEEP, 1]), "NotOwner");
    await expectRevert(S.send("other", "ev", "manualResolve", [1, true]), "NotOwner");
    await expectRevert(S.send("deployer", "ev", "setEscrow", [ACTORS.other]), "EscrowAlreadySet");
    const fresh = await S.c.deploy(ACTORS.deployer, "Evaluator");
    await expectRevert(S.c.send(ACTORS.other, fresh.address, fresh.iface, "setEscrow", [ACTORS.other]), "NotOwner");
  });

  test("registry stores the minimum severity per (target, selector)", async () => {
    const S = await setup();
    assert.equal(Number(await S.call("ev", "knownVuln", [S.vault.address, SWEEP])), 3);
    assert.equal(Number(await S.call("ev", "knownVuln", [S.vault.address, "0x12345678"])), 0);
  });

  test("evaluate: severity at the minimum is valid, above is valid, below is not", async () => {
    for (const [sev, paid] of [[3, true], [4, true], [2, false], [1, false]]) {
      const S = await setup();
      const id = await S.post();
      await S.toRevealed(id, "auditor", S.finding(sev));
      await S.send("other", "ev", "evaluate", [id]);
      assert.equal(await S.status(id), paid ? ST.Paid : ST.Rejected, `severity ${sev}`);
    }
  });

  test("evaluate: a selector that is not registered is rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id, "auditor", S.finding(4, S.vault.address, "0x12345678"));
    await S.send("other", "ev", "evaluate", [id]);
    assert.equal(await S.status(id), ST.Rejected);
  });

  test("evaluate: a finding about a different contract than the bounty's target is rejected", async () => {
    const S = await setup();
    // register the same bug on a second contract; a finding naming it must not pay a bounty for the vault
    await S.send("deployer", "ev", "registerVuln", [ACTORS.other, SWEEP, 1]);
    const id = await S.post();
    await S.toRevealed(id, "auditor", S.finding(4, ACTORS.other));
    await S.send("other", "ev", "evaluate", [id]);
    assert.equal(await S.status(id), ST.Rejected);
  });

  test("evaluate: refuses bounties that are not in Revealed", async () => {
    const S = await setup();
    const id = await S.post();
    await expectRevert(S.send("other", "ev", "evaluate", [id]), "WrongStatus"); // Open
    await S.claim(id);
    await expectRevert(S.send("other", "ev", "evaluate", [id]), "WrongStatus"); // Claimed
    await expectRevert(S.send("other", "ev", "evaluate", [77]), "WrongStatus"); // nonexistent
  });

  test("evaluate can be triggered by anyone and the verdict does not depend on the caller", async () => {
    for (const caller of ["auditor", "poster", "other", "deployer"]) {
      const S = await setup();
      const id = await S.post();
      await S.toRevealed(id);
      await S.send(caller, "ev", "evaluate", [id]);
      assert.equal(await S.status(id), ST.Paid, caller);
    }
  });

  test("a vulnerability registered after the reveal still applies at evaluation time", async () => {
    const S = await setup();
    const sel2 = "0xaabbccdd";
    await S.send("deployer", "ev", "registerVuln", [S.vault.address, sel2, 2]);
    const id = await S.post();
    await S.toRevealed(id, "auditor", S.finding(2, S.vault.address, sel2));
    await S.send("other", "ev", "evaluate", [id]);
    assert.equal(await S.status(id), ST.Paid);
  });

  test("manualResolve: owner can pay a finding outside the registry, or reject a registered one", async () => {
    let S = await setup();
    let id = await S.post();
    await S.toRevealed(id, "auditor", S.finding(4, S.vault.address, "0x12345678"));
    await S.send("deployer", "ev", "manualResolve", [id, true]);
    assert.equal(await S.status(id), ST.Paid);
    assert.equal(await S.bal("auditor"), START + REWARD);

    S = await setup();
    id = await S.post();
    await S.toRevealed(id);
    await S.send("deployer", "ev", "manualResolve", [id, false]);
    assert.equal(await S.status(id), ST.Rejected);
    assert.equal(await S.bal("poster"), START + BOND);
  });
});
