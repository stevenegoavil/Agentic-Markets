//this is for generating a random secp256k1 key
import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";

if (existsSync(".env")) {
  console.error(".env already exists, not overwriting");
  process.exit(1);
}
const key = randomBytes(32).toString("hex");
writeFileSync(".env", `PRIVATE_KEY=${key}\n`, { flag: "wx" });
console.log(".env created");