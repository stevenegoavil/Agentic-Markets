const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { setup, expectRevert, ACTORS, REWARD, BOND, WINDOW, START, ST, A } = require("./helpers");

describe("BountyEscrow: create / cancel", () => {
  test("createBounty escrows exactly the reward and records the terms", async () => {
    const S = await setup();
    const id = await S.post();
    assert.equal(id, 1);
    assert.equal(await S.bal(S.esc.address), REWARD);
    assert.equal(await S.bal("poster"), START - REWARD);
    const b = await S.info(id);
    assert.equal(b.poster, ACTORS.poster);
    assert.equal(b.target, S.vault.address);
    assert.equal(b.reward, REWARD);
    assert.equal(b.bondAmount, BOND);
    assert.equal(b.status, ST.Open);
    assert.equal(b.deadline, S.c.time + WINDOW);
  });

  test("createBounty rejects zero reward, zero bond, zero window", async () => {
    const S = await setup();
    await expectRevert(S.send("poster", "esc", "createBounty", [S.vault.address, 0n, BOND, WINDOW]), "BadParams");
    await expectRevert(S.send("poster", "esc", "createBounty", [S.vault.address, REWARD, 0n, WINDOW]), "BadParams");
    await expectRevert(S.send("poster", "esc", "createBounty", [S.vault.address, REWARD, BOND, 0n]), "BadParams");
    assert.equal(Number(await S.call("esc", "bountyCount")), 0);
  });

  test("createBounty without allowance or balance reverts and changes nothing", async () => {
    const S = await setup();
    await S.send("poster", "token", "approve", [S.esc.address, 0n]);
    await assert.rejects(S.send("poster", "esc", "createBounty", [S.vault.address, REWARD, BOND, WINDOW]), /reverted/);
    assert.equal(Number(await S.call("esc", "bountyCount")), 0);
    assert.equal(await S.bal(S.esc.address), 0n);
  });

  test("ids increment per bounty", async () => {
    const S = await setup();
    assert.equal(await S.post(), 1);
    assert.equal(await S.post("poster2"), 2);
    assert.equal((await S.info(2)).poster, ACTORS.poster2);
  });

  test("cancel: poster only, Open only, full refund", async () => {
    const S = await setup();
    const id = await S.post();
    await expectRevert(S.send("other", "esc", "cancel", [id]), "NotAllowed");
    await S.send("poster", "esc", "cancel", [id]);
    assert.equal(await S.status(id), ST.Cancelled);
    assert.equal(await S.bal("poster"), START);
    assert.equal(await S.bal(S.esc.address), 0n);
    await expectRevert(S.send("poster", "esc", "cancel", [id]), "BadStatus"); // no double refund
  });

  test("cancel after a claim is rejected", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    await expectRevert(S.send("poster", "esc", "cancel", [id]), "BadStatus");
  });
});

describe("BountyEscrow: claim", () => {
  test("claim assigns the auditor, locks the bond, restarts the clock", async () => {
    const S = await setup();
    const id = await S.post();
    S.c.advance(600n);
    await S.claim(id);
    const b = await S.info(id);
    assert.equal(b.status, ST.Claimed);
    assert.equal(b.auditor, ACTORS.auditor);
    assert.equal(b.deadline, S.c.time + WINDOW);
    assert.equal(await S.bal(S.bond.address), BOND);
  });

  test("claim: second auditor cannot take a claimed bounty", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    await expectRevert(S.claim(id, "auditor2"), "BadStatus");
  });

  test("claim: poster cannot audit their own bounty; unknown id reverts; late claim reverts", async () => {
    const S = await setup();
    const id = await S.post();
    await expectRevert(S.claim(id, "poster"), "NotAllowed");
    await expectRevert(S.claim(99), "BadStatus");
    S.c.advance(WINDOW + 1n);
    await expectRevert(S.claim(id), "NotAllowed");
  });

  test("claim exactly at the deadline still works; one second later does not", async () => {
    const S = await setup();
    const id = await S.post();
    S.c.advance(WINDOW);
    await S.claim(id);
    const id2 = await S.post();
    S.c.advance(WINDOW + 1n);
    await expectRevert(S.claim(id2), "NotAllowed");
  });
});

describe("BountyEscrow: phase control", () => {
  test("onStep is callable only by FindingsCommitReveal", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    for (const who of ["auditor", "poster", "deployer", "other"]) await expectRevert(S.send(who, "esc", "onStep", [id, ACTORS.auditor]), "NotAllowed");
  });

  test("full lifecycle moves through every status with a fresh window each time", async () => {
    const S = await setup();
    const id = await S.post();
    assert.equal(await S.status(id), ST.Open);
    await S.claim(id);
    assert.equal(await S.status(id), ST.Claimed);
    S.c.advance(100n);
    const f = await S.commit(id);
    let b = await S.info(id);
    assert.equal(b.status, ST.Committed);
    assert.equal(b.deadline, S.c.time + WINDOW);
    S.c.advance(100n, 1n);
    await S.reveal(id, "auditor", f);
    b = await S.info(id);
    assert.equal(b.status, ST.Revealed);
    assert.equal(b.deadline, S.c.time + WINDOW);
  });
});

describe("BountyEscrow: resolve", () => {
  test("only the evaluator contract can resolve (not the poster, auditor or owner EOA)", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    for (const who of ["poster", "auditor", "deployer", "other"]) await expectRevert(S.send(who, "esc", "resolve", [id, true]), "NotAllowed");
    assert.equal(await S.status(id), ST.Revealed);
  });

  test("valid verdict: auditor gets reward plus bond back; escrow and bond empty", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    await S.send("other", "ev", "evaluate", [id]);
    assert.equal(await S.status(id), ST.Paid);
    assert.equal(await S.bal("auditor"), START + REWARD);
    assert.equal(await S.bal("poster"), START - REWARD);
    assert.equal(await S.bal(S.esc.address), 0n);
    assert.equal(await S.bal(S.bond.address), 0n);
  });

  test("invalid verdict: poster gets reward back plus the slashed bond", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id, "auditor", S.finding(1)); // below registered minimum severity
    await S.send("other", "ev", "evaluate", [id]);
    assert.equal(await S.status(id), ST.Rejected);
    assert.equal(await S.bal("poster"), START + BOND);
    assert.equal(await S.bal("auditor"), START - BOND);
    assert.equal(await S.bal(S.esc.address), 0n);
    assert.equal(await S.bal(S.bond.address), 0n);
  });

  test("a bounty pays out once: no second verdict, no expiry after payment", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    await S.send("other", "ev", "evaluate", [id]);
    await expectRevert(S.send("other", "ev", "evaluate", [id]), "WrongStatus");
    await expectRevert(S.send("deployer", "ev", "manualResolve", [id, true]), "BadStatus");
    S.c.advance(WINDOW * 10n);
    await expectRevert(S.send("other", "esc", "expire", [id]), "BadStatus");
    assert.equal(await S.bal("auditor"), START + REWARD);
  });

  test("a late verdict is refused; the bounty must go through expire", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    S.c.advance(WINDOW + 1n);
    await expectRevert(S.send("other", "ev", "evaluate", [id]), "PastDeadline");
    await expectRevert(S.send("deployer", "ev", "manualResolve", [id, true]), "PastDeadline");
  });

  test("resolve before reveal is refused", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    await expectRevert(S.send("deployer", "ev", "manualResolve", [id, true]), "BadStatus");
  });
});

describe("BountyEscrow: expire", () => {
  test("unknown or terminal bounties cannot be expired", async () => {
    const S = await setup();
    await expectRevert(S.send("other", "esc", "expire", [1]), "BadStatus");
    const id = await S.post();
    await S.send("poster", "esc", "cancel", [id]);
    S.c.advance(WINDOW * 5n);
    await expectRevert(S.send("other", "esc", "expire", [id]), "BadStatus");
  });

  test("expire is refused until the deadline has strictly passed", async () => {
    const S = await setup();
    const id = await S.post();
    await expectRevert(S.send("other", "esc", "expire", [id]), "NotExpired");
    S.c.advance(WINDOW); // exactly at the deadline
    await expectRevert(S.send("other", "esc", "expire", [id]), "NotExpired");
    S.c.advance(1n);
    await S.send("other", "esc", "expire", [id]);
    assert.equal(await S.status(id), ST.Expired);
  });

  test("Open: poster refunded, no bond involved", async () => {
    const S = await setup();
    const id = await S.post();
    S.c.advance(WINDOW + 1n);
    await S.send("other", "esc", "expire", [id]);
    assert.equal(await S.bal("poster"), START);
    assert.equal(await S.bal(S.esc.address), 0n);
  });

  test("Claimed (auditor never committed): bond slashed to poster, reward refunded", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    S.c.advance(WINDOW + 1n);
    await S.send("other", "esc", "expire", [id]);
    assert.equal(await S.status(id), ST.Expired);
    assert.equal(await S.bal("poster"), START + BOND);
    assert.equal(await S.bal("auditor"), START - BOND);
    assert.equal(await S.bal(S.bond.address), 0n);
    assert.equal(await S.bal(S.esc.address), 0n);
  });

  test("Committed (auditor never revealed): bond slashed, and the late reveal is refused", async () => {
    const S = await setup();
    const id = await S.post();
    await S.claim(id);
    const f = await S.commit(id);
    S.c.advance(WINDOW + 1n, 1n);
    await expectRevert(S.reveal(id, "auditor", f), "PastDeadline");
    await S.send("other", "esc", "expire", [id]);
    assert.equal(await S.bal("poster"), START + BOND);
    assert.equal(await S.bal("auditor"), START - BOND);
  });

  test("Revealed (evaluator silent): bond back to auditor, reward back to poster, nobody loses", async () => {
    const S = await setup();
    const id = await S.post();
    await S.toRevealed(id);
    S.c.advance(WINDOW + 1n);
    await S.send("other", "esc", "expire", [id]);
    assert.equal(await S.status(id), ST.EvalTimeout);
    assert.equal(await S.bal("poster"), START);
    assert.equal(await S.bal("auditor"), START);
    assert.equal(await S.bal(S.esc.address), 0n);
    assert.equal(await S.bal(S.bond.address), 0n);
  });

  test("an expired bounty cannot be claimed, resolved or expired again", async () => {
    const S = await setup();
    const id = await S.post();
    S.c.advance(WINDOW + 1n);
    await S.send("other", "esc", "expire", [id]);
    await expectRevert(S.claim(id), "BadStatus");
    await expectRevert(S.send("other", "esc", "expire", [id]), "BadStatus");
  });
});

describe("BountyEscrow: isolation between bounties", () => {
  test("settling one bounty does not touch another's funds", async () => {
    const S = await setup();
    const a = await S.post(), b = await S.post("poster2");
    await S.toRevealed(a);
    await S.claim(b, "auditor2");
    await S.send("other", "ev", "evaluate", [a]);
    assert.equal(await S.bal(S.esc.address), REWARD);   // only b's reward remains
    assert.equal(await S.bal(S.bond.address), BOND);    // only b's bond remains
    assert.equal((await S.info(b)).status, ST.Claimed);
  });

  test("one auditor can hold bonds on several bounties at once", async () => {
    const S = await setup();
    const a = await S.post(), b = await S.post("poster2");
    await S.claim(a); await S.claim(b);
    assert.equal(await S.bal(S.bond.address), BOND * 2n);
  });
});
