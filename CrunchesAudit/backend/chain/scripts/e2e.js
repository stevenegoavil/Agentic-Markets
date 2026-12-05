// End-to-end check of the full lifecycle on an in-process Cancun EVM.
// Not the formal test suite: a fast sanity run that also prints per-call gas.
const assert = require("assert");
const { keccak256, toUtf8Bytes, AbiCoder, id: sel, zeroPadValue, toBeHex } = require("ethers");
const { Chain } = require("./evm-harness");

const A = (n) => "0x" + n.toString(16).padStart(40, "0");
const DEPLOYER = A(0x1001), POSTER = A(0x2001), AUDITOR = A(0x3001), ATTACKER = A(0x4001), EVAL_OWNER = DEPLOYER;
const E18 = 10n ** 18n, REWARD = 100n * E18, BOND = 20n * E18, WINDOW = 3600n;
const SALT = zeroPadValue("0x1234", 32);
const SWEEP = sel("emergencySweep(address)").slice(0, 10);
const DESC = "emergencySweep(address) has no access control: anyone can drain the vault";

async function setup() {
  const c = await Chain.create();
  for (const a of [DEPLOYER, POSTER, AUDITOR, ATTACKER]) await c.fund(a);
  const token = await c.deploy(DEPLOYER, "MockToken");
  const bond = await c.deploy(DEPLOYER, "AuditorBond", [token.address]);
  const cr = await c.deploy(DEPLOYER, "FindingsCommitReveal");
  const ev = await c.deploy(DEPLOYER, "Evaluator");
  const esc = await c.deploy(DEPLOYER, "BountyEscrow", [token.address, bond.address, cr.address, ev.address]);
  const vault = await c.deploy(DEPLOYER, "VulnerableVault", [token.address]);
  await c.send(DEPLOYER, bond.address, bond.iface, "setEscrow", [esc.address]);
  await c.send(DEPLOYER, cr.address, cr.iface, "setEscrow", [esc.address]);
  await c.send(DEPLOYER, ev.address, ev.iface, "setEscrow", [esc.address]);
  await c.send(DEPLOYER, ev.address, ev.iface, "registerVuln", [vault.address, SWEEP, 3]);
  for (const [who, amt] of [[POSTER, 1000n * E18], [AUDITOR, 1000n * E18]]) await c.send(who, token.address, token.iface, "mint", [who, amt]);
  await c.send(POSTER, token.address, token.iface, "approve", [esc.address, 2n ** 255n]);
  await c.send(AUDITOR, token.address, token.iface, "approve", [bond.address, 2n ** 255n]);
  await c.send(ATTACKER, token.address, token.iface, "mint", [ATTACKER, 1000n * E18]);
  await c.send(ATTACKER, token.address, token.iface, "approve", [bond.address, 2n ** 255n]);
  return { c, token, bond, cr, ev, esc, vault };
}

const finding = (vault, sev = 4) => [vault.address, SWEEP, sev, keccak256(toUtf8Bytes(DESC))];
const bal = (S, who) => S.c.call(DEPLOYER, S.token.address, S.token.iface, "balanceOf", [who]);
const status = async (S, id) => Number((await S.c.call(DEPLOYER, S.esc.address, S.esc.iface, "info", [id]))[3]);
const ST = { Open: 1, Claimed: 2, Committed: 3, Revealed: 4, Paid: 5, Rejected: 6, Cancelled: 7, Expired: 8, EvalTimeout: 9 };

async function post(S) {
  const r = await S.c.send(POSTER, S.esc.address, S.esc.iface, "createBounty", [S.vault.address, REWARD, BOND, WINDOW]);
  S.gas.createBounty = r.gasUsed;
  return Number(await S.c.call(DEPLOYER, S.esc.address, S.esc.iface, "bountyCount"));
}
async function toRevealed(S, id, who = AUDITOR, f = finding(S.vault)) {
  S.gas.claim = (await S.c.send(who, S.esc.address, S.esc.iface, "claim", [id])).gasUsed;
  const h = await S.c.call(who, S.cr.address, S.cr.iface, "hashFinding", [id, who, f, SALT]);
  S.gas.commit = (await S.c.send(who, S.cr.address, S.cr.iface, "commit", [id, h])).gasUsed;
  S.c.advance(12, 1n); // reveal must be in a later block
  S.gas.reveal = (await S.c.send(who, S.cr.address, S.cr.iface, "reveal", [id, f, DESC, SALT])).gasUsed;
}
async function expectRevert(p, name) {
  try { await p; } catch (e) { assert.ok(e.reason === name || e.message.includes(name), `expected ${name}, got ${e.message}`); return; }
  assert.fail(`expected revert ${name}`);
}

(async () => {
  // 1. Happy path: valid finding -> reward paid, bond returned.
  let S = await setup(); S.gas = {};
  let id = await post(S);
  assert.equal(await bal(S, S.esc.address), REWARD);
  await toRevealed(S, id);
  assert.equal(await status(S, id), ST.Revealed);
  assert.equal(await bal(S, S.bond.address), BOND);
  S.gas.evaluate = (await S.c.send(ATTACKER, S.ev.address, S.ev.iface, "evaluate", [id])).gasUsed; // permissionless trigger
  assert.equal(await status(S, id), ST.Paid);
  assert.equal(await bal(S, AUDITOR), 1000n * E18 + REWARD);
  assert.equal(await bal(S, S.esc.address), 0n);
  assert.equal(await bal(S, S.bond.address), 0n);
  console.log("ok  happy path: auditor +reward, bond returned, escrow empty");
  console.log("    gas:", Object.entries(S.gas).map(([k, v]) => `${k}=${v}`).join(" "));

  // 2. Wrong finding -> rejected, bond slashed to poster, reward refunded.
  S = await setup(); S.gas = {}; id = await post(S);
  await toRevealed(S, id, AUDITOR, finding(S.vault, 1)); // severity below registered minimum
  await S.c.send(ATTACKER, S.ev.address, S.ev.iface, "evaluate", [id]);
  assert.equal(await status(S, id), ST.Rejected);
  assert.equal(await bal(S, POSTER), 1000n * E18 + BOND); // refunded reward + slashed bond
  assert.equal(await bal(S, AUDITOR), 1000n * E18 - BOND);
  console.log("ok  invalid finding: bond slashed to poster, reward refunded");

  // 3. Front-running: attacker copies the committed hash, cannot use it.
  S = await setup(); S.gas = {}; id = await post(S);
  await S.c.send(AUDITOR, S.esc.address, S.esc.iface, "claim", [id]);
  const f = finding(S.vault);
  const h = await S.c.call(AUDITOR, S.cr.address, S.cr.iface, "hashFinding", [id, AUDITOR, f, SALT]);
  await expectRevert(S.c.send(ATTACKER, S.cr.address, S.cr.iface, "commit", [id, h]), "NotAllowed"); // not the assigned auditor
  await S.c.send(AUDITOR, S.cr.address, S.cr.iface, "commit", [id, h]);
  S.c.advance(12, 1n);
  await expectRevert(S.c.send(ATTACKER, S.cr.address, S.cr.iface, "reveal", [id, f, DESC, SALT]), "HashMismatch"); // hash binds the auditor, so even with the exact args an attacker's reveal fails
  await expectRevert(S.c.send(AUDITOR, S.cr.address, S.cr.iface, "reveal", [id, f, DESC + "!", SALT]), "HashMismatch");
  await expectRevert(S.c.send(AUDITOR, S.cr.address, S.cr.iface, "reveal", [id, finding(S.vault, 3), DESC, SALT]), "HashMismatch");
  console.log("ok  commit-reveal: copied hash unusable, tampered reveal rejected");

  // 4. Same-block reveal blocked.
  S = await setup(); S.gas = {}; id = await post(S);
  await S.c.send(AUDITOR, S.esc.address, S.esc.iface, "claim", [id]);
  const h4 = await S.c.call(AUDITOR, S.cr.address, S.cr.iface, "hashFinding", [id, AUDITOR, f, SALT]);
  await S.c.send(AUDITOR, S.cr.address, S.cr.iface, "commit", [id, h4]);
  await expectRevert(S.c.send(AUDITOR, S.cr.address, S.cr.iface, "reveal", [id, f, DESC, SALT]), "SameBlockReveal");
  console.log("ok  reveal in the commit block is rejected");

  // 5. Auditor goes silent after claiming: anyone expires, bond slashed to poster.
  S = await setup(); S.gas = {}; id = await post(S);
  await S.c.send(AUDITOR, S.esc.address, S.esc.iface, "claim", [id]);
  await expectRevert(S.c.send(ATTACKER, S.esc.address, S.esc.iface, "expire", [id]), "NotExpired");
  S.c.advance(WINDOW + 1n);
  await S.c.send(ATTACKER, S.esc.address, S.esc.iface, "expire", [id]);
  assert.equal(await status(S, id), ST.Expired);
  assert.equal(await bal(S, POSTER), 1000n * E18 + BOND);
  console.log("ok  silent auditor: bond slashed, reward refunded");

  // 6. Evaluator goes silent: bond back to auditor, reward back to poster.
  S = await setup(); S.gas = {}; id = await post(S);
  await toRevealed(S, id);
  S.c.advance(WINDOW + 1n);
  await expectRevert(S.c.send(ATTACKER, S.ev.address, S.ev.iface, "evaluate", [id]), "PastDeadline");
  await S.c.send(ATTACKER, S.esc.address, S.esc.iface, "expire", [id]);
  assert.equal(await status(S, id), ST.EvalTimeout);
  assert.equal(await bal(S, AUDITOR), 1000n * E18);
  assert.equal(await bal(S, POSTER), 1000n * E18);
  console.log("ok  silent evaluator: both sides made whole");

  // 7. Cancel and unclaimed expiry; access control on resolve.
  S = await setup(); S.gas = {}; id = await post(S);
  await expectRevert(S.c.send(ATTACKER, S.esc.address, S.esc.iface, "cancel", [id]), "NotAllowed");
  await S.c.send(POSTER, S.esc.address, S.esc.iface, "cancel", [id]);
  assert.equal(await status(S, id), ST.Cancelled);
  assert.equal(await bal(S, POSTER), 1000n * E18);
  id = await post(S);
  await expectRevert(S.c.send(ATTACKER, S.esc.address, S.esc.iface, "resolve", [id, true]), "NotAllowed");
  await expectRevert(S.c.send(POSTER, S.esc.address, S.esc.iface, "claim", [id]), "NotAllowed"); // no self-audit
  S.c.advance(WINDOW + 1n);
  await expectRevert(S.c.send(AUDITOR, S.esc.address, S.esc.iface, "claim", [id]), "NotAllowed"); // claim window closed
  await S.c.send(ATTACKER, S.esc.address, S.esc.iface, "expire", [id]);
  assert.equal(await status(S, id), ST.Expired);
  console.log("ok  cancel, unclaimed expiry, resolve/self-audit access control");

  // 8. The demo bug is real: anyone can sweep the vault.
  S = await setup();
  await S.c.send(POSTER, S.token.address, S.token.iface, "approve", [S.vault.address, 2n ** 255n]);
  await S.c.send(POSTER, S.vault.address, S.vault.iface, "deposit", [50n * E18]);
  const before = await bal(S, ATTACKER);
  await S.c.send(ATTACKER, S.vault.address, S.vault.iface, "emergencySweep", [ATTACKER]);
  assert.equal(await bal(S, ATTACKER), before + 50n * E18);
  console.log("ok  VulnerableVault.emergencySweep is exploitable by anyone");
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
