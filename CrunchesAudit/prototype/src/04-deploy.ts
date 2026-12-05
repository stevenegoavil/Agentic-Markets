import { readFileSync } from "node:fs";
import solc from "solc";
import { schnorr } from "@noble/curves/secp256k1.js";
import { Keystore, getNetwork } from "@tachibtc/taurus-wallet-aggregator";
import {
  TachiClient, buildDeployTx, signEVMTx, evmTxHex, evmTxHash,
  evmAddressFromPubKey, contractAddress, maxGasFeeSats,
} from "@tachibtc/tachi-sdk-ts";
import { RPC_URL, NETWORK, mnemonic, loadState, saveState } from "./common.js";

const SEND = process.argv.includes("--send");
const EXPLORER = "https://signet.tachibtcscan.com";

// 1. Compile (free) - Cancun is required; solc 0.8.30+ defaults to Prague.
const out = JSON.parse(solc.compile(JSON.stringify({
  language: "Solidity",
  sources: { "Counter.sol": { content: readFileSync("contracts/Counter.sol", "utf8") } },
  settings: { evmVersion: "cancun", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
})));
for (const e of out.errors ?? []) console.log(e.severity, e.formattedMessage);
if ((out.errors ?? []).some((e: { severity: string }) => e.severity === "error")) process.exit(1);
const initCode = "0x" + out.contracts["Counter.sol"].Counter.evm.bytecode.object;

// 2. Keys and client
const st = loadState();
const priv = Keystore.fromMnemonic(mnemonic(), "", getNetwork(NETWORK), "p2wpkh", 0).signerFor(false, 0).privateKey;
if (!priv) throw new Error("no private key from keystore");
const pubKey = Uint8Array.from(Buffer.from(st.userXOnly, "hex"));
const me = evmAddressFromPubKey(pubKey);
const client = new TachiClient({ baseUrl: RPC_URL });
console.log("deployer EVM address:", me);

// 3. Simulate the deploy (free, commits nothing) and stop if it would fail
const sim = await client.evmCall({ from: me, data: initCode });
console.log("simulation:", { status: sim.status, gas_used: sim.gas_used, error: sim.error });
if (sim.status !== 1) throw new Error("simulation failed - nothing was spent");

const gasLimit = BigInt(Math.min(Math.ceil(sim.gas_used * 1.2), 1_000_000));
const gasPrice = 1n;
const reserve = maxGasFeeSats({ gasLimit, gasPrice });
console.log("gasLimit:", gasLimit, "| max gas reserve (sats):", reserve);

// 4. Pick a spendable VTXO that covers the reserve; send the rest back as change
const { vtxos } = await client.getAddressVtxos(st.userXOnly);
const spendable = vtxos.filter((v) => !v.spent && !v.locked && BigInt(v.amount) > reserve);
if (spendable.length === 0) throw new Error("no spendable VTXO large enough for the gas reserve");
const input = spendable.sort((a, b) => b.amount - a.amount)[0];
const change = BigInt(input.amount) - reserve;
console.log("input VTXO:", input.id, `(${input.amount} sats) | change back to you:`, change);

// 5. Build + sign locally, then ask the daemon to validate (free)
const nonce = await client.getEvmNonce(st.userXOnly);
const tx = await signEVMTx(
  buildDeployTx({
    inputs: [input.id],
    outputs: [{ owner: pubKey, amount: change }],
    pubKey, nonce, gasLimit, gasPrice, initCode,
  }),
  (h) => schnorr.sign(h, priv),
);
const expected = contractAddress(me, nonce);
const hash = await evmTxHash(tx);
console.log("tx hash:", hash, "| expected contract address:", expected);
console.log("validate:", await client.validateTransaction(evmTxHex(tx)));

if (!SEND) {
  console.log("\nDRY RUN - nothing broadcast. Re-run with --send to deploy.");
  process.exit(0);
}

// 6. Broadcast and wait for the receipt. code 0 only means "entered the mempool".
const sent = await client.sendEvmTx(tx);
console.log("sendEvmTx:", sent);
saveState({ deployTxHash: hash }); // so a crash here never loses the hash

let receipt;
for (let i = 0; i < 60 && !receipt; i++) {
  try { receipt = await client.getEvmReceipt(hash); } catch { await new Promise((r) => setTimeout(r, 2000)); }
}
if (!receipt) throw new Error(`no receipt after 2 min - check ${EXPLORER} for ${hash}`);
console.log("receipt:", receipt);
if (receipt.status !== 1) throw new Error("deploy reverted (gas and nonce were still spent)");

saveState({ counterAddress: receipt.contract_address ?? expected });
console.log("deployed at:", receipt.contract_address, "| code:", (await client.getEvmCode(receipt.contract_address!)).code.slice(0, 12) + "...");
console.log(`Explorer: ${EXPLORER} (search the tx hash / contract address)`);