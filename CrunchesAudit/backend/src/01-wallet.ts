import { appendFileSync } from "node:fs";
import { generateMnemonic } from "@tachibtc/taurus-wallet-aggregator";
import { p2wpkhWallet } from "./common.js";

if (!process.env.MNEMONIC) {
  appendFileSync(".env", `\nMNEMONIC="${generateMnemonic()}"\n`); // never printed
  console.log("MNEMONIC written to .env - back it up somewhere private, then re-run.");
  process.exit(0);
}
const wallet = p2wpkhWallet();
console.log("Faucet address (signet p2wpkh):", wallet.receiveAddress);