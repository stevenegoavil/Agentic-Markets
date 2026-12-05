// Fuzz + invariant test. Seeded, so any failure is reproducible: the seed and step are printed.
// Each step is a random action (about 70% "sensible" for the bounty's current state, 30% garbage or
// hostile). After every step we check the invariants below.
//
//  I1  token conservation: all balances always sum to total supply
//  I2  escrow balance == sum of rewards of bounties still in flight (Open..Revealed)
//  I3  bond balance   == sum of bonds of bounties holding one (Claimed..Revealed)
//  I4  only legal status transitions; terminal states never change
//  I5  an auditor exists for every bounty past Open that was claimed (Claimed..Revealed, Paid, Rejected,
//      EvalTimeout), never for Open, and never changes once set
//  I6  every settlement pays the right party the right amount (checked by balance deltas)
//  I7  calls only the trusted contracts may make (onStep, resolve, bond.*) never succeed from anyone else
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { keccak256, toUtf8Bytes, zeroPadValue, toBeHex } = require("ethers");
const { setup, ACTORS, E18, WINDOW, ST, SWEEP, DESC } = require("./helpers");

const SEEDS = (process.env.FUZZ_SEEDS || "1,2,3,4,5,6").split(",").map(Number);
const STEPS = Number(process.env.FUZZ_STEPS || 110);

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEGAL = {
  [ST.Open]: [ST.Claimed, ST.Cancelled, ST.Expired],
  [ST.Claimed]: [ST.Committed, ST.Expired],
  [ST.Committed]: [ST.Revealed, ST.Expired],
  [ST.Revealed]: [ST.Paid, ST.Rejected, ST.EvalTimeout],
};
const WHO = ["poster", "poster2", "auditor", "auditor2", "other", "deployer"];
const NAMES = Object.fromEntries(Object.entries(ST).map(([k, v]) => [v, k]));

async function runSeed(seed) {
  const S = await setup();
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const rint = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const plan = {}; // id -> { who, f, salt, desc }
  const seen = {}; // coverage: terminal states reached
  const totalSupply = await S.call("token", "totalSupply");
  let last = {}; // id -> info snapshot
  const attempt = async (p) => { try { await p; return true; } catch { return false; } };

  const allBalances = async () => {
    const m = {};
    for (const w of WHO) m[w] = await S.bal(w);
    m.esc = await S.bal(S.esc.address);
    m.bond = await S.bal(S.bond.address);
    m.vault = await S.bal(S.vault.address);
    return m;
  };
  const snapshot = async () => {
    const n = Number(await S.call("esc", "bountyCount"));
    const m = {};
    for (let id = 1; id <= n; id++) m[id] = await S.info(id);
    return m;
  };

  async function step(i) {
    const ids = Object.keys(last).map(Number);
    const sensible = ids.length > 0 && r() < 0.7;
    let label = "";
    if (!sensible || ids.length === 0) {
      const a = r();
      if (a < 0.28 || ids.length === 0) {
        const who = pick(["poster", "poster2"]);
        const reward = BigInt(rint(1, 60)) * E18, bond = BigInt(rint(1, 30)) * E18;
        label = `create by ${who}`;
        await attempt(S.send(who, "esc", "createBounty", [S.vault.address, reward, bond, BigInt(rint(60, 2400))]));
      } else if (a < 0.45) {
        const id = pick(ids), who = pick(WHO);
        label = `claim ${id} by ${who}`;
        if (await attempt(S.claim(id, who))) { /* fine */ }
      } else if (a < 0.55) {
        const id = pick(ids), who = pick(WHO);
        label = `commit ${id} by ${who} (random hash)`;
        await attempt(S.send(who, "cr", "commit", [id, keccak256(toUtf8Bytes(String(r())))]));
      } else if (a < 0.65) {
        const id = pick(ids), who = pick(WHO);
        label = `reveal ${id} by ${who} (random data)`;
        await attempt(S.reveal(id, who, S.finding(rint(1, 4)), "x", zeroPadValue(toBeHex(rint(1, 99)), 32)));
      } else if (a < 0.73) {
        const id = pick(ids), who = pick(WHO);
        label = `cancel ${id} by ${who}`;
        await attempt(S.send(who, "esc", "cancel", [id]));
      } else if (a < 0.8) {
        const id = pick(ids);
        label = `manualResolve ${id}`;
        await attempt(S.send(pick(["deployer", "other"]), "ev", "manualResolve", [id, r() < 0.5]));
      } else if (a < 0.9) {
        // I7: trusted-only entry points must reject everyone else
        const id = pick(ids), who = pick(WHO);
        label = `forbidden calls by ${who} on ${id}`;
        const ok = [
          await attempt(S.send(who, "esc", "onStep", [id, ACTORS[who]])),
          await attempt(S.send(who, "esc", "resolve", [id, true])),
          await attempt(S.send(who, "bond", "slash", [id, ACTORS[who]])),
          await attempt(S.send(who, "bond", "release", [id])),
          await attempt(S.send(who, "bond", "lock", [id, ACTORS[who], 1n])),
        ];
        assert.deepEqual(ok, [false, false, false, false, false], `I7 violated: ${label}`);
      } else {
        label = "advance time";
        S.c.advance(rint(0, Number(WINDOW) * 2), BigInt(rint(0, 3)));
      }
    } else {
      const live = ids.filter((x) => last[x].status <= ST.Revealed);
      const id = pick(live.length && r() < 0.9 ? live : ids), b = last[id];
      const t = b.status;
      if (t === ST.Open) {
        const a = r();
        if (a < 0.8) { const who = pick(["auditor", "auditor2", "other"]); label = `claim ${id} by ${who}`; await attempt(S.claim(id, who)); }
        else if (a < 0.95) { label = `cancel ${id}`; await attempt(S.send("poster", "esc", "cancel", [id])); }
        else { label = `advance + expire ${id}`; S.c.advance(Number(b.deadline - S.c.time) + 1); await attempt(S.send("other", "esc", "expire", [id])); }
      } else if (t === ST.Claimed) {
        if (r() < 0.93) {
          const f = S.finding(pick([1, 2, 3, 4]), S.vault.address, pick([SWEEP, SWEEP, "0x12345678"]));
          const salt = zeroPadValue(toBeHex(rint(1, 1e9)), 32);
          label = `commit ${id} by assigned auditor`;
          if (await attempt(S.send(b.auditor, "cr", "commit", [id, await S.hash(id, b.auditor, f, salt)]))) plan[id] = { who: b.auditor, f, salt };
        } else { label = `advance + expire ${id}`; S.c.advance(Number(b.deadline - S.c.time) + 1); await attempt(S.send("other", "esc", "expire", [id])); }
      } else if (t === ST.Committed) {
        const a = r();
        if (a < 0.85 && plan[id]) { label = `reveal ${id}`; S.c.advance(12, 1n); await attempt(S.reveal(id, plan[id].who, plan[id].f, DESC, plan[id].salt)); }
        else if (a < 0.9 && plan[id]) { label = `reveal ${id} with tampered desc`; S.c.advance(12, 1n); await attempt(S.reveal(id, plan[id].who, plan[id].f, "tampered", plan[id].salt)); }
        else { label = `advance + expire ${id}`; S.c.advance(Number(b.deadline - S.c.time) + 1); await attempt(S.send("other", "esc", "expire", [id])); }
      } else if (t === ST.Revealed) {
        const a = r();
        if (a < 0.75) { label = `evaluate ${id}`; await attempt(S.send(pick(WHO), "ev", "evaluate", [id])); }
        else if (a < 0.93) { label = `manualResolve ${id}`; await attempt(S.send("deployer", "ev", "manualResolve", [id, r() < 0.5])); }
        else { label = `advance + expire ${id}`; S.c.advance(Number(b.deadline - S.c.time) + 1); await attempt(S.send("other", "esc", "expire", [id])); }
      } else {
        label = `poke terminal ${id}`; // nothing may change a settled bounty
        await attempt(S.claim(id, "auditor"));
        await attempt(S.send("other", "esc", "expire", [id]));
        await attempt(S.send("poster", "esc", "cancel", [id]));
        await attempt(S.send("other", "ev", "evaluate", [id]));
      }
    }
    return label;
  }

  for (let i = 0; i < STEPS; i++) {
    const beforeB = await allBalances();
    const beforeS = last;
    const label = await step(i);
    const afterB = await allBalances();
    const afterS = await snapshot();
    const ctx = `seed ${seed} step ${i} (${label})`;

    // I1
    assert.equal(Object.values(afterB).reduce((x, y) => x + y, 0n), totalSupply, `I1 ${ctx}`);
    // I2, I3
    let inflight = 0n, bonded = 0n;
    for (const b of Object.values(afterS)) {
      if (b.status >= ST.Open && b.status <= ST.Revealed) inflight += b.reward;
      if (b.status >= ST.Claimed && b.status <= ST.Revealed) bonded += b.bondAmount;
    }
    assert.equal(afterB.esc, inflight, `I2 escrow balance ${ctx}`);
    assert.equal(afterB.bond, bonded, `I3 bond balance ${ctx}`);

    for (const [idStr, b] of Object.entries(afterS)) {
      const id = Number(idStr), p = beforeS[id];
      // I5
      const hasAud = b.auditor !== "0x0000000000000000000000000000000000000000";
      const mustHave = [ST.Claimed, ST.Committed, ST.Revealed, ST.Paid, ST.Rejected, ST.EvalTimeout].includes(b.status);
      if (mustHave) assert.ok(hasAud, `I5 missing auditor ${ctx} #${id}`);
      if (b.status === ST.Open) assert.ok(!hasAud, `I5 auditor on an Open bounty ${ctx} #${id}`);
      if (!p) continue; // created this step
      if (p.auditor !== "0x0000000000000000000000000000000000000000") assert.equal(b.auditor, p.auditor, `I5 auditor changed ${ctx} #${id}`);
      assert.equal(b.reward, p.reward, `reward changed ${ctx}`);
      assert.equal(b.poster, p.poster, `poster changed ${ctx}`);
      if (b.status === p.status) continue;
      // I4
      assert.ok((LEGAL[p.status] || []).includes(b.status), `I4 illegal ${NAMES[p.status]} -> ${NAMES[b.status]} ${ctx} #${id}`);
      seen[NAMES[b.status]] = (seen[NAMES[b.status]] || 0) + 1;
      // I6
      const d = (w) => afterB[w] - beforeB[w];
      const posterW = Object.keys(ACTORS).find((k) => ACTORS[k] === b.poster), audW = Object.keys(ACTORS).find((k) => ACTORS[k] === b.auditor);
      const R = b.reward, B = b.bondAmount;
      const expectD = {
        [ST.Paid]: { [audW]: R + B },
        [ST.Rejected]: { [posterW]: R + B },
        [ST.Cancelled]: { [posterW]: R },
        [ST.EvalTimeout]: { [posterW]: R, [audW]: B },
        [ST.Expired]: p.status === ST.Open ? { [posterW]: R } : { [posterW]: R + B },
      }[b.status];
      if (expectD) for (const w of WHO) assert.equal(d(w), expectD[w] || 0n, `I6 ${NAMES[b.status]} payout to ${w} ${ctx} #${id}`);
    }
    last = afterS;
  }
  return seen;
}

test(`fuzz: ${SEEDS.length} seeds x ${STEPS} steps hold all invariants`, { timeout: 600000 }, async () => {
  const total = {};
  for (const seed of SEEDS) {
    const seen = await runSeed(seed);
    for (const [k, v] of Object.entries(seen)) total[k] = (total[k] || 0) + v;
  }
  console.log("    state transitions reached:", JSON.stringify(total));
  // coverage guard: the fuzzer must actually exercise every settlement path, or it proves nothing
  for (const k of ["Paid", "Rejected", "Cancelled", "Expired", "EvalTimeout"]) assert.ok(total[k] > 0, `fuzzer never reached ${k}`);
});
