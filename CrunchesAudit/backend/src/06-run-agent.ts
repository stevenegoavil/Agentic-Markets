import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { id as sel } from "ethers";
import { client, SEND, EVM_CHAIN_ID, CHAIN_DIR, sleep, account, iface, sendTx, view, loadDeployments } from "./lib.js";

const require = createRequire(import.meta.url);
const { buildFinding, commitHash } = require("../chain/agent/findings.js");

const E18 = 10n ** 18n, REWARD = 100n * E18, BOND = 20n * E18, MAXU = 2n ** 255n;
const WINDOW = BigInt(process.env.WINDOW ?? 3600);
const FUND = BigInt(process.env.AUDITOR_FUND_SATS ?? 3000);
const dep = loadDeployments();
const poster = account(0, "poster");
const auditor = account(1, "auditor");
console.log("poster ", poster.evm, "\nauditor", auditor.evm);
if (!SEND) { console.log("DRY RUN - nothing sent. Re-run with --send."); process.exit(0); }

const call = (a: typeof poster, n: string, fn: string, args: unknown[], extra?: { owner: Uint8Array; amount: bigint }[]) =>
  sendTx(a, `${a.name} ${fn}`, { to: dep[n], data: iface(n).encodeFunctionData(fn, args), extra });
const esc = iface("BountyEscrow"), cr = iface("FindingsCommitReveal");

// poster: fund (and give the auditor gas sats in the same tx), approve, post the bounty
await call(poster, "MockToken", "mint", [poster.evm, REWARD], [{ owner: auditor.xOnly, amount: FUND }]);
await call(poster, "MockToken", "approve", [dep.BountyEscrow, MAXU]);
await call(poster, "BountyEscrow", "createBounty", [dep.VulnerableVault, REWARD, BOND, WINDOW]);
const bountyId = BigInt(await view(esc, dep.BountyEscrow, "bountyCount", []));
console.log("bountyId", bountyId);

// auditor: real tool run, then bond and claim
const venvPy = path.join(CHAIN_DIR, ".venv", "Scripts", "python.exe");
const det = JSON.parse(execFileSync(existsSync(venvPy) ? venvPy : "python",
  [path.join(CHAIN_DIR, "agent", "detect.py"), "contracts/VulnerableVault.sol"], { cwd: CHAIN_DIR, encoding: "utf8" }))[0];
if (!det) throw new Error("detector found nothing");
const { finding, description, salt } = buildFinding(det, dep.VulnerableVault);
mkdirSync("findings", { recursive: true });
writeFileSync(`findings/${bountyId}.json`, JSON.stringify({ bountyId: String(bountyId), detection: det, finding, description, salt }, null, 2));

await call(auditor, "MockToken", "mint", [auditor.evm, BOND]);
await call(auditor, "MockToken", "approve", [dep.BountyEscrow, MAXU]);
await call(auditor, "MockToken", "approve", [dep.AuditorBond, MAXU]);
await call(auditor, "BountyEscrow", "claim", [bountyId]);

// commit: offline hash must equal the contract's own hashFinding
const offline = commitHash({ chainId: EVM_CHAIN_ID, cr: dep.FindingsCommitReveal, bountyId, auditor: auditor.evm, finding, salt });
const onchain = await view(cr, dep.FindingsCommitReveal, "hashFinding", [bountyId, auditor.evm, finding, salt], auditor.evm);
if (offline.toLowerCase() !== String(onchain).toLowerCase()) throw new Error(`hash mismatch ${offline} vs ${onchain}`);
await call(auditor, "FindingsCommitReveal", "commit", [bountyId, offline]);

// reveal must land in a later block: retry the simulation until SameBlockReveal clears
const revealData = cr.encodeFunctionData("reveal", [bountyId, finding, description, salt]);
const SAME = sel("SameBlockReveal()").slice(0, 10);
for (let i = 0; ; i++) {
  const s = await client.evmCall({ from: auditor.evm, to: dep.FindingsCommitReveal, data: revealData });
  if (s.status === 1) break;
  if (!String(s.return_data ?? "").startsWith(SAME)) throw new Error(`reveal would fail: ${s.error ?? s.return_data}`);
  if (i > 120) throw new Error("still the same block after 10 min");
  await sleep(5000);
}
await call(auditor, "FindingsCommitReveal", "reveal", [bountyId, finding, description, salt]);
await call(auditor, "Evaluator", "evaluate", [bountyId]);

const info = await view(esc, dep.BountyEscrow, "info", [bountyId]);
console.log("final status:", Number(info[3]), "(5 = Paid)");