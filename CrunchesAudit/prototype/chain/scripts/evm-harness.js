// Tiny in-process EVM (Cancun) for gas measurement and tests.
// Each call is its own "block" so timestamp / block number can be controlled.
const fs = require("fs");
const path = require("path");
const { Interface, getAddress } = require("ethers");
const { createEVM } = require("@ethereumjs/evm");
const { MerkleStateManager } = require("@ethereumjs/statemanager");
const { Common, Mainnet, Hardfork } = require("@ethereumjs/common");
const { Address, hexToBytes, bytesToHex, createAddressFromString, createAccount } = require("@ethereumjs/util");

const OUT = path.join(__dirname, "..", "out");
// selector -> custom error name, across every compiled contract (reverts bubble through callers)
const ERRORS = {};
for (const f of fs.readdirSync(OUT).filter((f) => f.endsWith(".json"))) {
  const abi = JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8")).abi;
  const i = new Interface(abi);
  i.forEachError((e) => (ERRORS[e.selector] = e.name));
}
const artifact = (name) => JSON.parse(fs.readFileSync(path.join(OUT, `${name}.json`), "utf8"));

class Chain {
  static async create() {
    const common = new Common({ chain: Mainnet, hardfork: Hardfork.Cancun });
    const stateManager = new MerkleStateManager({ common });
    const evm = await createEVM({ common, stateManager });
    const c = new Chain(evm, stateManager);
    return c;
  }
  constructor(evm, sm) {
    this.evm = evm;
    this.sm = sm;
    this.time = 1_800_000_000n;
    this.number = 100n;
    this.nonces = new Map();
  }
  advance(seconds, blocks = 1n) {
    this.time += BigInt(seconds);
    this.number += BigInt(blocks);
  }
  async fund(addr) {
    const a = createAddressFromString(addr);
    await this.sm.putAccount(a, createAccount({ balance: 10n ** 20n }));
  }
  _block() {
    return { header: { timestamp: this.time, number: this.number, baseFeePerGas: 0n, gasLimit: 30_000_000n, coinbase: createAddressFromString("0x" + "00".repeat(20)), difficulty: 0n, prevRandao: new Uint8Array(32) } };
  }
  async _run({ from, to, data, gas = 1_000_000n }) {
    const caller = createAddressFromString(from);
    const res = await this.evm.runCall({
      caller,
      to: to ? createAddressFromString(to) : undefined,
      data: hexToBytes(data),
      gasLimit: gas,
      block: this._block(),
    });
    return res;
  }
  async deploy(from, name, args = [], gas = 1_000_000n) {
    const art = artifact(name);
    const iface = new Interface(art.abi);
    const data = art.bytecode + iface.encodeDeploy(args).slice(2);
    // EVM-level cost excludes the 21000 intrinsic + calldata gas; add them for a realistic total.
    const res = await this._run({ from, data, gas: gas - intrinsic(data, true) });
    if (res.execResult.exceptionError) throw new Error(`deploy ${name} failed: ${res.execResult.exceptionError.error}`);
    const addr = res.createdAddress.toString();
    // next-nonce bookkeeping handled by the EVM state manager
    return { address: getAddress(addr), gasUsed: res.execResult.executionGasUsed + intrinsic(data, true), iface };
  }
  async send(from, to, iface, fn, args = [], gas = 1_000_000n) {
    const data = iface.encodeFunctionData(fn, args);
    const res = await this._run({ from, to, data, gas });
    const err = res.execResult.exceptionError;
    const out = bytesToHex(res.execResult.returnValue);
    if (err) {
      let reason = err.error;
      if (out.length >= 10 && ERRORS[out.slice(0, 10)]) reason = ERRORS[out.slice(0, 10)];
      const e = new Error(`${fn} reverted: ${reason}`);
      e.reason = reason;
      throw e;
    }
    return { gasUsed: res.execResult.executionGasUsed + intrinsic(data, false), out, decode: () => iface.decodeFunctionResult(fn, out) };
  }
  async call(from, to, iface, fn, args = []) {
    const r = await this.send(from, to, iface, fn, args);
    const d = r.decode();
    return d.length === 1 ? d[0] : d;
  }
}

function intrinsic(dataHex, create) {
  const b = hexToBytes(dataHex);
  let g = create ? 53000n : 21000n;
  for (const x of b) g += x === 0 ? 4n : 16n;
  if (create) g += 2n * BigInt(Math.ceil(b.length / 32)); // initcode word cost
  return g;
}

module.exports = { Chain, artifact };
