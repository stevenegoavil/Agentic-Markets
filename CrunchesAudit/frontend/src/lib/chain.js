import { TachiClient, EVM_CHAIN_ID } from '@tachibtc/tachi-sdk-ts';
import { Interface, AbiCoder, keccak256, toUtf8Bytes, id as sel, formatUnits } from 'ethers';
import deployments from '@/deployments.json';
import txs from '@/txs.json';
import MockToken from '@/abi/MockToken.json';
import AuditorBond from '@/abi/AuditorBond.json';
import FindingsCommitReveal from '@/abi/FindingsCommitReveal.json';
import Evaluator from '@/abi/Evaluator.json';
import BountyEscrow from '@/abi/BountyEscrow.json';
import VulnerableVault from '@/abi/VulnerableVault.json';

export { EVM_CHAIN_ID, deployments, txs };
export const EXPLORER = 'https://signet.tachibtcscan.com';
// The SDK resolves routes from the origin root, so prefix them with /rpc (proxied to the Tachi daemon).
const rpcFetch = (input, init) => {
  const req = typeof input === 'string' ? null : input;
  const u = new URL(req ? req.url : input);
  const url = `${window.location.origin}/rpc${u.pathname}${u.search}`;
  return req ? fetch(new Request(url, req), init) : fetch(url, init);
};
export const client = new TachiClient({ baseUrl: window.location.origin, fetch: rpcFetch });

export const ifaces = {
  MockToken: new Interface(MockToken),
  AuditorBond: new Interface(AuditorBond),
  FindingsCommitReveal: new Interface(FindingsCommitReveal),
  Evaluator: new Interface(Evaluator),
  BountyEscrow: new Interface(BountyEscrow),
  VulnerableVault: new Interface(VulnerableVault),
};

export const STATUS = ['None', 'Open', 'Claimed', 'Committed', 'Revealed', 'Paid', 'Rejected', 'Cancelled', 'Expired', 'Eval timeout'];
export const FLOW = ['Open', 'Claimed', 'Committed', 'Revealed', 'Paid'];

export const short = (a, n = 6) => (a ? `${a.slice(0, n + 2)}…${a.slice(-4)}` : '');
export const fmt = (v) => Number(formatUnits(v, 18)).toLocaleString(undefined, { maximumFractionDigits: 4 });
export const txUrl = (h) => `${EXPLORER}/tx/${h}`;
export const contractUrl = (a) => `${EXPLORER}/evm/contract/${a}`;

export function encode(name, fn, args) {
  return ifaces[name].encodeFunctionData(fn, args);
}

export async function view(name, fn, args = [], from) {
  const i = ifaces[name];
  const r = await client.evmCall({ from, to: deployments[name], data: i.encodeFunctionData(fn, args) });
  if (r.status !== 1) throw new Error(`${fn}: ${r.error ?? r.return_data ?? 'call failed'}`);
  const d = i.decodeFunctionResult(fn, '0x' + (r.return_data ?? '').replace(/^0x/, ''));
  return d.length === 1 ? d[0] : d;
}

export async function loadBounty(idNum) {
  const b = await view('BountyEscrow', 'info', [idNum]);
  const out = {
    id: Number(idNum),
    poster: b[0], target: b[1], auditor: b[2],
    status: Number(b[3]), deadline: Number(b[4]),
    reward: b[5], bondAmount: b[6],
  };
  if (out.status >= 3) {
    try {
      const c = await view('FindingsCommitReveal', 'commitments', [idNum]);
      out.commit = { hash: c[0], block: Number(c[1]), revealed: c[2] };
    } catch { /* not committed */ }
  }
  if (out.status >= 4) {
    try {
      const f = await view('FindingsCommitReveal', 'getFinding', [idNum]);
      out.finding = { target: f[0], selector: f[1], severity: Number(f[2]), descriptionHash: f[3] };
    } catch { /* not revealed */ }
  }
  return out;
}

export async function loadAllBounties() {
  const n = Number(await view('BountyEscrow', 'bountyCount'));
  const ids = Array.from({ length: n }, (_, i) => n - i);
  return Promise.all(ids.map(loadBounty));
}

export function buildFinding({ target, signature, severity, description }) {
  const selector = sel(signature).slice(0, 10);
  const finding = [target, selector, Number(severity), keccak256(toUtf8Bytes(description))];
  const salt = '0x' + Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  return { finding, description, salt };
}

export const commitHashOffline = ({ bountyId, auditor, finding, salt }) =>
  keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ['uint256', 'address', 'uint256', 'address', 'address', 'bytes4', 'uint8', 'bytes32', 'bytes32'],
      [EVM_CHAIN_ID, deployments.FindingsCommitReveal, bountyId, auditor, ...finding, salt],
    ),
  );
