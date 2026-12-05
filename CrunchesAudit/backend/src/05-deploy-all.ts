import { id } from "ethers";
import { contractAddress } from "@tachibtc/tachi-sdk-ts";
import { client, SEND, account, artifact, iface, sendTx, saveDeployments } from "./lib.js";
import { loadState } from "./common.js";

const D = account(0, "deployer");
const st = loadState();
if (st.userXOnly && st.userXOnly !== D.xOnlyHex) throw new Error("account 0 does not match state.json userXOnly");

const SWEEP = id("emergencySweep(address)").slice(0, 10);
const names = ["MockToken", "AuditorBond", "FindingsCommitReveal", "Evaluator", "BountyEscrow", "VulnerableVault"];
const nonce0 = await client.getEvmNonce(D.xOnlyHex);
const addr: Record<string, string> = {};
names.forEach((n, i) => (addr[n] = contractAddress(D.evm, nonce0 + BigInt(i))));
const args: Record<string, string[]> = {
  MockToken: [], AuditorBond: [addr.MockToken], FindingsCommitReveal: [], Evaluator: [],
  BountyEscrow: [addr.MockToken, addr.AuditorBond, addr.FindingsCommitReveal, addr.Evaluator],
  VulnerableVault: [addr.MockToken],
};
const initCode = (n: string) => artifact(n).bytecode + iface(n).encodeDeploy(args[n]).slice(2);

if (!SEND) {
  let gas = 0;
  for (const n of names) {
    const sim = await client.evmCall({ from: D.evm, data: initCode(n) });
    console.log(n.padEnd(22), sim.status === 1 ? `${sim.gas_used} gas` : `sim failed: ${sim.error}`);
    if (sim.status === 1) gas += sim.gas_used;
  }
  const { vtxos } = await client.getAddressVtxos(D.xOnlyHex);
  const have = vtxos.filter((v: any) => !v.spent && !v.locked).reduce((s: bigint, v: any) => s + BigInt(v.amount), 0n);
  console.log(`deploy gas ${gas} = about ${Math.ceil(gas / 1000)} sats, plus wiring. Spendable now: ${have} sats`);
  console.log("DRY RUN - nothing sent. Re-run with --send.");
  process.exit(0);
}

for (const n of names) {
  const r = await sendTx(D, `deploy ${n}`, { data: initCode(n) });
  if (r.contract_address?.toLowerCase() !== addr[n].toLowerCase()) throw new Error(`${n}: address mismatch ${r.contract_address} vs ${addr[n]}`);
  console.log("   ->", addr[n]);
}
const call = (n: string, fn: string, a: unknown[]) => sendTx(D, `${n}.${fn}`, { to: addr[n], data: iface(n).encodeFunctionData(fn, a) });
await call("AuditorBond", "setEscrow", [addr.BountyEscrow]);
await call("FindingsCommitReveal", "setEscrow", [addr.BountyEscrow]);
await call("Evaluator", "setEscrow", [addr.BountyEscrow]);
await call("Evaluator", "registerVuln", [addr.VulnerableVault, SWEEP, 3]);
saveDeployments(addr);
console.log("wrote deployments/signet.json");