const fs = require("node:fs");
const { Wallet, MaxUint256 } = require("ethers");
const { connect, attach, send } = require("./chain");
const { runDetector, buildFinding, commitHash } = require("./findings");

const E18 = 10n ** 18n, REWARD = 100n * E18, BOND = 20n * E18;
const WINDOW = BigInt(process.env.WINDOW || 3600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const provider = await connect();
  const chainId = (await provider.getNetwork()).chainId;
  const dep = JSON.parse(fs.readFileSync("deployments/signet.json", "utf8"));
  const poster = new Wallet(process.env.DEPLOYER_KEY, provider);
  const auditor = new Wallet(process.env.AUDITOR_KEY, provider);
  const tokP = attach(poster, "MockToken", dep.MockToken), tokA = attach(auditor, "MockToken", dep.MockToken);
  const escP = attach(poster, "BountyEscrow", dep.BountyEscrow), escA = attach(auditor, "BountyEscrow", dep.BountyEscrow);
  const crA = attach(auditor, "FindingsCommitReveal", dep.FindingsCommitReveal);
  const evA = attach(auditor, "Evaluator", dep.Evaluator);

  // poster side: fund and post the bounty
  await send("poster mint", tokP.mint(poster.address, REWARD));
  await send("poster approve esc", tokP.approve(dep.BountyEscrow, MaxUint256));
  await send("createBounty", escP.createBounty(dep.VulnerableVault, REWARD, BOND, WINDOW));
  const bountyId = await escP.bountyCount();

  // auditor side: analyse, then bond and claim
  const det = runDetector("contracts/VulnerableVault.sol")[0];
  if (!det) throw new Error("detector found nothing");
  const { finding, description, salt } = buildFinding(det, dep.VulnerableVault);
  fs.mkdirSync("findings", { recursive: true });
  fs.writeFileSync(`findings/${bountyId}.json`, JSON.stringify({ bountyId: bountyId.toString(), detection: det, finding, description, salt }, null, 2));

  await send("auditor mint", tokA.mint(auditor.address, BOND));
  await send("auditor approve esc", tokA.approve(dep.BountyEscrow, MaxUint256));
  await send("auditor approve bond", tokA.approve(dep.AuditorBond, MaxUint256));
  await send("claim", escA.claim(bountyId));

  // commit, checking the hash against the contract first
  const offline = commitHash({ chainId, cr: dep.FindingsCommitReveal, bountyId, auditor: auditor.address, finding, salt });
  const onchain = await crA.hashFinding(bountyId, auditor.address, finding, salt);
  if (offline !== onchain) throw new Error(`hash mismatch ${offline} vs ${onchain}`);
  const rc = await send("commit", crA.commit(bountyId, offline));

  // wait for a later block, then reveal and trigger the payout
  while ((await provider.getBlockNumber()) <= rc.blockNumber) await sleep(5000);
  await send("reveal", crA.reveal(bountyId, finding, description, salt));
  await send("evaluate", evA.evaluate(bountyId));
  console.log("final status:", Number((await escA.info(bountyId))[3]), "(5 = Paid)");
})().catch((e) => { console.error(e); process.exit(1); });