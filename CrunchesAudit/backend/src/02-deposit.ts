import { createVault, depositToVault, verifyVaultP2tr } from "@tachibtc/taurus-vault-core";
import { RPC_URL, NETWORK, rpc, p2wpkhWallet, saveState } from "./common.js";

const userWallet = p2wpkhWallet();
await userWallet.sync();
console.log("balance (sats):", userWallet.balance);

const vault = await createVault({
  network: NETWORK,
  userWallet,
  validators: { endpoint: `${RPC_URL}/tachi_validators` },
});
verifyVaultP2tr(vault.p2tr);
console.log("vault address:", vault.p2tr.address);

const amountSats = 8_000n;
const deposit = await depositToVault({ vault, userWallet, rpc, amountSats, feeRateSatVb: 2 });
console.log("L1 deposit txid:", deposit.txid);

saveState({
  depositTxid: deposit.txid,
  vaultAddress: vault.p2tr.address,
  userXOnly: Buffer.from(vault.userKey.xOnly).toString("hex"),
  amountSats: amountSats.toString(),
});