// Measures deploy gas for every contract against Tachi's 1,000,000 gas/tx cap.
const { Chain } = require("./evm-harness");

const DEPLOYER = "0x1111111111111111111111111111111111111111";
const CAP = 1_000_000n;

(async () => {
  const chain = await Chain.create();
  await chain.fund(DEPLOYER);

  const token = await chain.deploy(DEPLOYER, "MockToken");
  const bond = await chain.deploy(DEPLOYER, "AuditorBond", [token.address]);
  const cr = await chain.deploy(DEPLOYER, "FindingsCommitReveal");
  const ev = await chain.deploy(DEPLOYER, "Evaluator");
  const escrow = await chain.deploy(DEPLOYER, "BountyEscrow", [token.address, bond.address, cr.address, ev.address]);
  const vault = await chain.deploy(DEPLOYER, "VulnerableVault", [token.address]);

  const rows = { MockToken: token, AuditorBond: bond, FindingsCommitReveal: cr, Evaluator: ev, BountyEscrow: escrow, VulnerableVault: vault };
  for (const [n, d] of Object.entries(rows)) {
    const pct = Number((d.gasUsed * 100n) / CAP);
    console.log(`${n.padEnd(22)} ${String(d.gasUsed).padStart(8)} gas  ${String(pct).padStart(3)}% of cap`);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
