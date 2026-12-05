const fs = require("node:fs");
const path = require("node:path");
const { JsonRpcProvider, Contract, ContractFactory } = require("ethers");

const EXPLORER_TX = process.env.EXPLORER_TX_URL || "https://signet.tachibtcscan.com/tx/";
const link = (h) => EXPLORER_TX + h;
const artifact = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "out", `${n}.json`), "utf8"));

async function connect() {
  const provider = new JsonRpcProvider(process.env.RPC_URL);
  const net = await provider.getNetwork();
  if (net.chainId !== BigInt(process.env.CHAIN_ID)) throw new Error(`chain id ${net.chainId} != CHAIN_ID ${process.env.CHAIN_ID}`);
  return provider;
}
async function deploy(wallet, name, args = []) {
  const a = artifact(name);
  const c = await new ContractFactory(a.abi, a.bytecode, wallet).deploy(...args);
  const rc = await c.deploymentTransaction().wait();
  console.log(`${name.padEnd(22)} ${await c.getAddress()}  ${link(rc.hash)}`);
  return c;
}
const attach = (wallet, name, addr) => new Contract(addr, artifact(name).abi, wallet);
async function send(label, txPromise) {
  const rc = await (await txPromise).wait();
  console.log(`${label.padEnd(20)} ${link(rc.hash)}`);
  return rc;
}
module.exports = { connect, deploy, attach, send, link };