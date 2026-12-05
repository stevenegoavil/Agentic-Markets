// Shared fixtures for the test suite. Runs on the in-process Cancun EVM harness.
const assert = require("node:assert/strict");
const { keccak256, toUtf8Bytes, id: sel, zeroPadValue } = require("ethers");
const { Chain } = require("../scripts/evm-harness");

const A = (n) => "0x" + n.toString(16).padStart(40, "0");
const ACTORS = { deployer: A(0x1001), poster: A(0x2001), auditor: A(0x3001), other: A(0x4001), poster2: A(0x2002), auditor2: A(0x3002) };
const E18 = 10n ** 18n;
const REWARD = 100n * E18, BOND = 20n * E18, WINDOW = 3600n, START = 1000n * E18;
const SALT = zeroPadValue("0x1234", 32);
const SWEEP = sel("emergencySweep(address)").slice(0, 10);
const DESC = "emergencySweep(address) has no access control: anyone can drain the vault";
const ST = { None: 0, Open: 1, Claimed: 2, Committed: 3, Revealed: 4, Paid: 5, Rejected: 6, Cancelled: 7, Expired: 8, EvalTimeout: 9 };
const MAXU = 2n ** 255n;

async function setup() {
  const c = await Chain.create();
  for (const a of Object.values(ACTORS)) await c.fund(a);
  const D = ACTORS.deployer;
  const token = await c.deploy(D, "MockToken");
  const bond = await c.deploy(D, "AuditorBond", [token.address]);
  const cr = await c.deploy(D, "FindingsCommitReveal");
  const ev = await c.deploy(D, "Evaluator");
  const esc = await c.deploy(D, "BountyEscrow", [token.address, bond.address, cr.address, ev.address]);
  const vault = await c.deploy(D, "VulnerableVault", [token.address]);
  const S = { c, token, bond, cr, ev, esc, vault };
  S.contracts = { token, bond, cr, ev, esc, vault };

  S.send = (who, name, fn, args = []) => c.send(ACTORS[who] || who, S.contracts[name].address, S.contracts[name].iface, fn, args);
  S.call = (name, fn, args = []) => c.call(D, S.contracts[name].address, S.contracts[name].iface, fn, args);
  S.bal = (who) => S.call("token", "balanceOf", [ACTORS[who] || who]);
  S.info = async (id) => {
    const r = await S.call("esc", "info", [id]);
    return { poster: r[0], target: r[1], auditor: r[2], status: Number(r[3]), deadline: r[4], reward: r[5], bondAmount: r[6] };
  };
  S.status = async (id) => (await S.info(id)).status;
  S.finding = (sev = 4, target = vault.address, selector = SWEEP, desc = DESC) => [target, selector, sev, keccak256(toUtf8Bytes(desc))];
  S.hash = (id, who, f, salt = SALT) => S.call("cr", "hashFinding", [id, ACTORS[who] || who, f, salt]);

  // wiring + funding, same order as the real deployment
  await S.send("deployer", "bond", "setEscrow", [esc.address]);
  await S.send("deployer", "cr", "setEscrow", [esc.address]);
  await S.send("deployer", "ev", "setEscrow", [esc.address]);
  await S.send("deployer", "ev", "registerVuln", [vault.address, SWEEP, 3]);
  for (const w of ["poster", "poster2", "auditor", "auditor2", "other"]) {
    await S.send(w, "token", "mint", [ACTORS[w], START]);
    await S.send(w, "token", "approve", [esc.address, MAXU]);
    await S.send(w, "token", "approve", [bond.address, MAXU]);
  }
  S.post = async (who = "poster", { reward = REWARD, bond: b = BOND, window = WINDOW, target = vault.address } = {}) => {
    await S.send(who, "esc", "createBounty", [target, reward, b, window]);
    return Number(await S.call("esc", "bountyCount"));
  };
  S.claim = (id, who = "auditor") => S.send(who, "esc", "claim", [id]);
  S.commit = async (id, who = "auditor", f = S.finding(), salt = SALT) => {
    await S.send(who, "cr", "commit", [id, await S.hash(id, who, f, salt)]);
    return f;
  };
  S.reveal = (id, who = "auditor", f = S.finding(), desc = DESC, salt = SALT) => S.send(who, "cr", "reveal", [id, f, desc, salt]);
  S.toRevealed = async (id, who = "auditor", f = S.finding()) => {
    await S.claim(id, who);
    await S.commit(id, who, f);
    c.advance(12, 1n);
    await S.reveal(id, who, f);
  };
  return S;
}

async function expectRevert(promise, name) {
  try {
    await promise;
  } catch (e) {
    assert.equal(e.reason, name, `expected revert ${name}, got ${e.reason || e.message}`);
    return;
  }
  assert.fail(`expected revert ${name}, but call succeeded`);
}

module.exports = { setup, expectRevert, ACTORS, A, E18, REWARD, BOND, WINDOW, START, SALT, SWEEP, DESC, ST, MAXU };
