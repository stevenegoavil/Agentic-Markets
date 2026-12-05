import { Keystore, getNetwork } from '@tachibtc/taurus-wallet-aggregator';
import { schnorr } from '@noble/curves/secp256k1';
import { buildCallTx, signEVMTx, evmTxHash, evmAddressFromPubKey, maxGasFeeSats } from '@tachibtc/tachi-sdk-ts';
import { client, deployments, encode } from '@/lib/chain';

const GAS_PRICE = 1n; // millisats per gas, the network minimum
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');

// Demo wallet: derives a Tachi account from a Signet test mnemonic held only in this tab.
export function accountFromMnemonic(mnemonic, index = 0) {
  const signer = Keystore.fromMnemonic(mnemonic.trim(), '', getNetwork('signet'), 'p2wpkh', 0).signerFor(false, index);
  if (!signer.privateKey) throw new Error('No private key derived from that mnemonic');
  const xOnly = Uint8Array.from(signer.publicKey).slice(1);
  return { index, priv: signer.privateKey, xOnly, xOnlyHex: hex(xOnly), evm: evmAddressFromPubKey(xOnly) };
}

export async function sendTx(acct, label, { to, data }, log = () => {}) {
  log(`${label}: simulating`);
  const sim = await client.evmCall({ from: acct.evm, to, data });
  if (sim.status !== 1) throw new Error(`${label}: simulation failed, nothing spent (${sim.error ?? sim.return_data})`);
  const gasLimit = BigInt(Math.min(Math.ceil(sim.gas_used * 1.2) + 25_000, 1_000_000));
  const need = maxGasFeeSats({ gasLimit, gasPrice: GAS_PRICE });

  let inputs = [];
  let total = 0n;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { vtxos } = await client.getAddressVtxos(acct.xOnlyHex);
    const spendable = vtxos.filter((v) => !v.spent && !v.locked).sort((x, y) => (BigInt(y.amount) > BigInt(x.amount) ? 1 : -1));
    inputs = []; total = 0n;
    for (const v of spendable) { inputs.push(v.id); total += BigInt(v.amount); if (total >= need) break; }
    if (total >= need) break;
    await sleep(3000);
  }
  if (total < need) throw new Error(`${label}: this account needs ${need} sats for gas but has ${total}. Fund it from the Signet faucet.`);

  const change = total - need;
  const outputs = change > 0n ? [{ owner: acct.xOnly, amount: change }] : [];
  const nonce = await client.getEvmNonce(acct.xOnlyHex);
  const unsigned = buildCallTx({ inputs, outputs, pubKey: acct.xOnly, nonce, gasLimit, gasPrice: GAS_PRICE, to, data });
  const tx = await signEVMTx(unsigned, (h) => schnorr.sign(h, acct.priv));
  const hash = await evmTxHash(tx);

  log(`${label}: broadcasting`);
  await client.sendEvmTx(tx);
  let receipt;
  for (let i = 0; i < 90 && !receipt; i++) {
    try { receipt = await client.getEvmReceipt(hash); } catch { await sleep(2000); }
  }
  if (!receipt) throw new Error(`${label}: no receipt after 3 min, check the explorer for ${hash}`);
  if (receipt.status !== 1) throw new Error(`${label}: reverted (${receipt.error ?? receipt.return_data}) ${hash}`);
  log(`${label}: confirmed`, hash);
  return { hash, receipt };
}

export const callContract = (acct, name, fn, args, log) =>
  sendTx(acct, `${name}.${fn}`, { to: deployments[name], data: encode(name, fn, args) }, log);
