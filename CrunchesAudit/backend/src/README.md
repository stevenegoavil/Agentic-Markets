# Tachi scripts: deploy and agent run

This folder holds the scripts that put CrunchesAudit on Tachi (Bitcoin Signet) and run the auditor agent against it. Everything here is TypeScript run with `tsx`.

| File | What it does |
|---|---|
| `common.ts` | RPC URL, mnemonic loading, local `state.json` helpers |
| `01-wallet.ts` to `04-deploy.ts` | Early setup: wallet, vault deposit, VTXO, first test deploy (Counter) |
| `lib.ts` | Tachi transaction helper: picks VTXOs, builds and signs deploy and call transactions, waits for receipts, reads via `evmCall` |
| `05-deploy-all.ts` | Deploys and wires the six contracts, writes `deployments/signet.json` |
| `06-run-agent.ts` | Runs the full flow once: bounty, audit, claim, commit, reveal, evaluate |

Contract ABIs and bytecode come from `../chain/out/` (built by `../chain/scripts/compile.js`). The audit step uses `../chain/agent/detect.py` and `../chain/agent/findings.js`.

## How to run

```
npx tsx --env-file=.env src/05-deploy-all.ts           # dry run: gas per deploy, sats needed
npx tsx --env-file=.env src/05-deploy-all.ts --send    # deploy and wire
npx tsx --env-file=.env src/06-run-agent.ts            # dry run: prints the two accounts
npx tsx --env-file=.env src/06-run-agent.ts --send     # run the full flow
```

Requirements: `MNEMONIC` in `.env`, spendable VTXOs for the deployer account (see `01` to `03`), and Slither on the PATH (`pip install slither-analyzer`, solc 0.8.24). Neither send script is safe to re-run after a partial failure: `05` would redeploy everything at new addresses, and `06` would open a second bounty.

## The flow

Two accounts, both derived from the one mnemonic: the poster (account 0, also the deployer and the evaluator owner) and the auditor (receive index 1). The escrow refuses self-audits, so one account is not enough.

1. **Post.** The poster mints reward tokens, approves the escrow and calls `createBounty(vault, 100 CRUNCH, 20 CRUNCH bond, window)`. In the first transaction the poster also sends 3,000 sats to the auditor as a second output, so the auditor can pay gas.
2. **Audit.** The agent runs Slither's compile plus `detect.py` against `VulnerableVault.sol`. The detector flags `emergencySweep(address)`: an externally callable function that moves tokens and never reads `msg.sender`. The agent builds the on-chain finding `(target, selector, severity 4, keccak256(description))` and a random 32-byte salt, and saves everything to `findings/<bountyId>.json`.
3. **Bond and claim.** The auditor mints and approves tokens, then calls `claim`, which takes the bond and moves the bounty to Claimed.
4. **Commit.** The commitment is `keccak256(abi.encode(chainid, FindingsCommitReveal, bountyId, auditor, target, selector, severity, descriptionHash, salt))`. The agent computes it offline and compares it with the contract's own `hashFinding` before sending. A mismatch aborts before any gas is spent.
5. **Wait one block.** `reveal` reverts with `SameBlockReveal` in the commit block. The script re-simulates the reveal every 5 seconds and sends it only once the simulation passes. Any other revert reason stops the script.
6. **Reveal and evaluate.** The auditor reveals the finding, description and salt. `Evaluator.evaluate` then checks that the finding names the bounty's target and a registered `(target, selector)` pair with severity at or above the registered minimum (3). Anyone may call it, and the agent does. A valid finding returns the bond and pays the reward.

## Result on Signet

One full run, bounty 1, status 5 (Paid). The `evaluate` transaction shows two token transfers to the auditor: 20 CRUNCH (bond returned) and 100 CRUNCH (reward). All 20 transaction hashes (10 for deploy and wiring, 10 for the run) are in `deployments/txs.json`, and the contract addresses are in `deployments/signet.json`. Search any hash on https://signet.tachibtcscan.com.

Gas per transaction (from the receipts):

| Step | Gas |
|---|---|
| Deploys: MockToken, AuditorBond, FindingsCommitReveal, Evaluator, BountyEscrow, VulnerableVault | 348,027 / 417,240 / 531,121 / 461,461 / 881,554 / 327,014 |
| Wiring: 3x setEscrow, registerVuln | 43,870 / 43,912 / 43,985 / 46,234 |
| Poster: mint, approve, createBounty | 68,190 / 45,874 / 213,871 |
| Auditor: mint, approve x2, claim | 51,090 / 45,874 / 45,874 / 126,023 |
| Auditor: commit, reveal, evaluate | 84,502 / 98,690 / 124,441 |

At Tachi's minimum gas price (1 millisat per gas) the whole deploy cost about 3,145 sats and the agent run about 330 sats (poster) plus 580 sats (auditor), plus the 3,000 sats sent to the auditor.

## Problems we ran into

**Slither did not find the bug.** Out of the box it compiled the vault and reported `reentrancy-events` on `emergencySweep` (the wrong finding), noise on `SafeToken.safeTransferFrom`, and an `owner` that should be immutable. It has no generic missing-access-control detector, so a token sweep with no check goes unreported. We wrote `detect.py` on top of Slither's Python API: it flags public or external functions that move tokens, are not protected, and never read `msg.sender`. On the vault it returns exactly one finding, `emergencySweep`; `deposit` and `withdraw` read `msg.sender` and are not flagged.

**Tachi is not plain Ethereum JSON-RPC.** Our first plan used an ethers wallet and `JsonRpcProvider`. That does not fit: an EVM deploy or call on Tachi is a transaction that spends VTXOs (Bitcoin-style outputs) to pay gas, signed with a BIP-340 Schnorr key, and the change comes back as new VTXOs plus a gas-refund VTXO. We rebuilt the scripts on `@tachibtc/tachi-sdk-ts` (`buildDeployTx`, `buildCallTx`, `signEVMTx`) and use ethers only for ABI encoding. The first working transaction, the Counter deploy in `04-deploy.ts`, was the template.

**Chain id.** `block.chainid` on Tachi is 1413695561. The local test harness reports 1, which is what the unit tests use. The agent uses the Tachi value for the offline commitment hash and checks it against the contract.

**Funding is on the Bitcoin side.** The Signet faucet pays a Bitcoin address, requires a post on X, and caps each account at 0.0005 BTC per 24 hours. Those sats must be deposited into a vault and committed as a VTXO (`02-deposit.ts`, `03-vtxo.ts`) before any EVM transaction can pay gas. The deployer started at 8,000 sats, which is why `05` has a dry run that prints the sats needed before sending anything.

**Gas limits.** One transaction may use at most 1,000,000 gas. `BountyEscrow` is the largest deploy at 881,554. Each transaction reserves its full gas limit up front and gets the unused part back, so the sender needs a VTXO at least as large as that reserve. We simulate every transaction first (`evmCall`) and set the limit to 1.2x the simulated gas plus 25,000, capped at 1,000,000.

**A second funded account.** The escrow blocks self-audits, so the auditor needs its own key and its own VTXOs. The poster's first transaction carries an extra output that pays the auditor 3,000 sats.

**Same-block reveal.** The contract rejects a reveal in the block of the commit. The script re-simulates the reveal until `SameBlockReveal` clears.

**Hash binding.** The commitment covers the chain id, the contract address, the bounty, the auditor, the finding and the salt, so a copied hash cannot be reused by another auditor or on another bounty. The salt and the exact description must be stored before the commit, because a reveal with any changed byte fails with `HashMismatch`.

## What runs autonomously, and what is mocked

Runs without manual steps once started: the Slither and `detect.py` analysis, building the finding and salt, the hash check, bonding and claiming, the commit, the wait for a later block, the reveal, and the call to `evaluate`.

Mocked or off-chain:
- `MockToken` (CRUNCH) has an open `mint` and stands in for a real reward token.
- The audit tool run and the findings JSON happen off-chain; only the finding tuple, description and salt go on-chain.
- Both accounts come from one mnemonic in `.env`, which is a demo shortcut.

Trust and known limits:
- The evaluator is a trusted role. Its owner decides which `(target, selector)` pairs count as real vulnerabilities by calling `registerVuln`, and can override with `manualResolve`.
- The agent only calls the six contracts recorded in `deployments/signet.json`, and every transaction is simulated before it is signed and capped at 1,000,000 gas.
- The scripts are not idempotent after a partial failure (see "How to run").
