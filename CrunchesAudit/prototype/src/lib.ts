import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Interface } from "ethers";
import { schnorr } from "@noble/curves/secp256k1.js";
import { Keystore, getNetwork } from "@tachibtc/taurus-wallet-aggregator";
import {
  TachiClient, buildDeployTx, buildCallTx, signEVMTx, evmTxHash,
  evmAddressFromPubKey, maxGasFeeSats, EVM_CHAIN_ID,
} from "@tachibtc/tachi-sdk-ts";
import { RPC_URL, NETWORK, mnemonic } from "./common.js";

export { EVM_CHAIN_ID };
export const SEND = process.argv.includes("--send");
export const client = new TachiClient({ baseUrl: RPC_URL });
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GAS_PRICE = 1n; // millisats per gas (the minimum)
export const CHAIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "chain");

export const artifact = (n: string) => JSON.parse(readFileSync(path.join(CHAIN_DIR, "out", `${n}.json`), "utf8"));
export const iface = (n: string) => new Interface(artifact(n).abi);

export type Acct = { name: string; priv: Uint8Array; xOnly: Uint8Array; xOnlyHex: string; evm: string };
export function account(index: number, name: string): Acct {
  const signer = Keystore.fromMnemonic(mnemonic(), "", getNetwork(NETWORK), "p2wpkh", 0).signerFor(false, index);
  if (!signer.privateKey) throw new Error("no private key from keystore");
  const xOnly = Uint8Array.from(signer.publicKey).slice(1);
  return { name, priv: signer.privateKey, xOnly, xOnlyHex: Buffer.from(xOnly).toString("hex"), evm: evmAddressFromPubKey(xOnly) };
}

const TXLOG = "deployments/txs.json";
function logTx(label: string, hash: string) {
  mkdirSync("deployments", { recursive: true });
  const log = existsSync(TXLOG) ? JSON.parse(readFileSync(TXLOG, "utf8")) : {};
  log[`${Object.keys(log).length + 1} ${label}`] = hash;
  writeFileSync(TXLOG, JSON.stringify(log, null, 2));
}
export const saveDeployments = (d: Record<string, string>) => {
  mkdirSync("deployments", { recursive: true });
  writeFileSync("deployments/signet.json", JSON.stringify(d, null, 2));
};
export const loadDeployments = () => JSON.parse(readFileSync("deployments/signet.json", "utf8"));

export type Out = { owner: Uint8Array; amount: bigint };
export async function sendTx(a: Acct, label: string, opts: { to?: string; data: string; extra?: Out[] }) {
  const sim = await client.evmCall({ from: a.evm, to: opts.to, data: opts.data });
  if (sim.status !== 1) throw new Error(`${label}: simulation failed, nothing spent (${sim.error ?? sim.return_data})`);
  const gasLimit = BigInt(Math.min(Math.ceil(sim.gas_used * 1.2) + 25_000, 1_000_000));
  const reserve = maxGasFeeSats({ gasLimit, gasPrice: GAS_PRICE });
  const extra = opts.extra ?? [];
  const need = reserve + extra.reduce((s, o) => s + o.amount, 0n);

  let inputs: string[] = [], total = 0n;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { vtxos } = await client.getAddressVtxos(a.xOnlyHex);
    const spendable = vtxos.filter((v: any) => !v.spent && !v.locked).sort((x: any, y: any) => (BigInt(y.amount) > BigInt(x.amount) ? 1 : -1));
    inputs = []; total = 0n;
    for (const v of spendable) { inputs.push(v.id); total += BigInt(v.amount); if (total >= need) break; }
    if (total >= need) break;
    await sleep(3000);
  }
  if (total < need) throw new Error(`${label}: ${a.name} needs ${need} sats, has ${total}`);

  const change = total - need;
  const outputs = [...extra, ...(change > 0n ? [{ owner: a.xOnly, amount: change }] : [])];
  const nonce = await client.getEvmNonce(a.xOnlyHex);
  const common = { inputs, outputs, pubKey: a.xOnly, nonce, gasLimit, gasPrice: GAS_PRICE };
  const unsigned = opts.to ? buildCallTx({ ...common, to: opts.to, data: opts.data }) : buildDeployTx({ ...common, initCode: opts.data });
  const tx = await signEVMTx(unsigned, (h) => schnorr.sign(h, a.priv));
  const hash = await evmTxHash(tx);

  await client.sendEvmTx(tx);
  logTx(label, hash);
  let receipt: any;
  for (let i = 0; i < 90 && !receipt; i++) {
    try { receipt = await client.getEvmReceipt(hash); } catch { await sleep(2000); }
  }
  if (!receipt) throw new Error(`${label}: no receipt after 3 min, check the explorer for ${hash}`);
  if (receipt.status !== 1) throw new Error(`${label}: reverted (${receipt.error ?? receipt.return_data}) ${hash}`);
  console.log(`${label.padEnd(32)} gas ${String(receipt.gas_used).padStart(7)}  ${hash}`);
  return receipt;
}

export async function view(i: Interface, to: string, fn: string, args: unknown[], from?: string) {
  const r = await client.evmCall({ from, to, data: i.encodeFunctionData(fn, args) });
  if (r.status !== 1) throw new Error(`${fn}: view failed (${r.error ?? r.return_data})`);
  const d = i.decodeFunctionResult(fn, "0x" + (r.return_data ?? "").replace(/^0x/, ""));
  return d.length === 1 ? d[0] : d;
}