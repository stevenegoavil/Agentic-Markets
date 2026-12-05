import { schnorr } from "@noble/curves/secp256k1.js";
import { evmAddressFromPubKey } from "@tachibtc/tachi-sdk-ts";

const hex = process.env.PRIVATE_KEY;
if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) throw new Error("PRIVATE_KEY missing or not 64 hex chars");

const priv = Uint8Array.from(Buffer.from(hex, "hex"));
const pubKey = schnorr.getPublicKey(priv); // 32-byte x-only

console.log("pubKey (x-only):", Buffer.from(pubKey).toString("hex"));
console.log("EVM address:   ", evmAddressFromPubKey(pubKey));