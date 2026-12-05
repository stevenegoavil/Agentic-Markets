const fs = require("node:fs");
const { Wallet, id } = require("ethers");
const { connect, deploy, send } = require("../agent/chain");

(async () => {
  const provider = await connect();
  const D = new Wallet(process.env.DEPLOYER_KEY, provider);
  console.log("deployer", D.address, "balance", (await provider.getBalance(D.address)).toString());
  const token = await deploy(D, "MockToken");
  const t = await token.getAddress();
  const bond = await deploy(D, "AuditorBond", [t]);
  const cr = await deploy(D, "FindingsCommitReveal");
  const ev = await deploy(D, "Evaluator");
  const esc = await deploy(D, "BountyEscrow", [t, await bond.getAddress(), await cr.getAddress(), await ev.getAddress()]);
  const vault = await deploy(D, "VulnerableVault", [t]);
  const e = await esc.getAddress();
  await send("bond.setEscrow", bond.setEscrow(e));
  await send("cr.setEscrow", cr.setEscrow(e));
  await send("ev.setEscrow", ev.setEscrow(e));
  await send("ev.registerVuln", ev.registerVuln(await vault.getAddress(), id("emergencySweep(address)").slice(0, 10), 3));
  fs.mkdirSync("deployments", { recursive: true });
  fs.writeFileSync("deployments/signet.json", JSON.stringify({
    MockToken: t, AuditorBond: await bond.getAddress(), FindingsCommitReveal: await cr.getAddress(),
    Evaluator: await ev.getAddress(), BountyEscrow: e, VulnerableVault: await vault.getAddress(),
  }, null, 2));
  console.log("wrote deployments/signet.json");
})().catch((e) => { console.error(e); process.exit(1); });