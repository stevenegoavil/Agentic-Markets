import { BitcoinCoreRpcClient, WalletAggregator } from "@tachibtc/taurus-wallet-aggregator";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

export const RPC_URL = "https://rpc-signet.tachibtc.com";
export const NETWORK = "signet" as const;
export const rpc = new BitcoinCoreRpcClient({ url: RPC_URL });

export function mnemonic(): string {
  const m = process.env.MNEMONIC;
  if (!m) throw new Error("MNEMONIC missing in .env (run 01-wallet.ts first)");
  return m;
}
export function p2wpkhWallet() {
  const aggregator = WalletAggregator.fromMnemonic(mnemonic(), {
    network: NETWORK,
    rpc,
    scanRetry: { attempts: 12, baseDelayMs: 3_000, maxDelayMs: 20_000 },
  });
  return aggregator.addAccount({ addressType: "p2wpkh" });
}

export function loadState(): Record<string, string> {
  return existsSync("state.json") ? JSON.parse(readFileSync("state.json", "utf8")) : {};
}
export function saveState(patch: Record<string, string>) {
  writeFileSync("state.json", JSON.stringify({ ...loadState(), ...patch }, null, 2));
}