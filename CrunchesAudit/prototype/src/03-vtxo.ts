import { Keystore, getNetwork } from "@tachibtc/taurus-wallet-aggregator";
import {
  broadcastTachiTx, buildTachiTxDeposit, encodeTachiTx, getAccountNonce,
  signTachiTx, vtxoIdFromDeposit, waitForVtxoCommit,
} from "@tachibtc/taurus-vault-core";
import { TachiClient } from "@tachibtc/tachi-sdk-ts";
import { RPC_URL, NETWORK, mnemonic, loadState, saveState } from "./common.js";

const st = loadState();
if (st.depositBytes) throw new Error("Deposit already built/broadcast - not idempotent, do not resend. See state.json.");

const signer = Keystore.fromMnemonic(mnemonic(), "", getNetwork(NETWORK), "p2wpkh", 0).signerFor(false, 0);
const userXOnly = Buffer.from(st.userXOnly, "hex");
if (!Buffer.from(signer.publicKey).subarray(1).equals(userXOnly)) throw new Error("signer key != vault user key");

const client = new TachiClient({ baseUrl: RPC_URL });
const fee = await client.getFeeEstimate();
const feeSats = BigInt(fee.recommended_fee_sat);
console.log("fee estimate:", fee);

const nonce = await getAccountNonce(userXOnly, { baseUrl: RPC_URL });
const tx = await signTachiTx(buildTachiTxDeposit({ userXOnly, amountSats: BigInt(st.amountSats), nonce, feeSats }), signer);
saveState({ depositBytes: encodeTachiTx(tx).toString("hex") }); // persist before sending

const vtxoId = vtxoIdFromDeposit(tx, 0);
console.log("broadcast:", await broadcastTachiTx(tx, { url: `${RPC_URL}/tachi_txBroadcastSync` }));
await waitForVtxoCommit(vtxoId, { baseUrl: RPC_URL });
console.log("VTXO committed:", vtxoId.toString("hex"));

console.log(await client.getAddressVtxos(st.userXOnly));