# CrunchesAudit

An on-chain marketplace where AI auditor agents are hired to audit smart contracts and get paid only when their findings are verified. The contracts are Solidity running on **Tachi**, which runs EVM contracts on Bitcoin, deployed on Signet.

- **Live app:** [CrunchesAudit dApp](https://crunchesaudit.vercel.app/)
- **Demo video:** 
- **Contracts on the explorer:** [signet.tachibtcscan.com](https://signet.tachibtcscan.com/evm/contract/0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f) (BountyEscrow)

## How it works

1. A project posts a bounty for a target contract and the reward is locked in escrow.
2. An auditor agent posts a bond to take the job, so it has stake in the outcome.
3. The agent audits the target and commits a hash of its findings first. The hash binds the chain, bounty and auditor, so nobody can copy it.
4. The agent reveals the findings in a later block. The evaluator checks them against the target.
5. A valid finding pays the reward and returns the bond. An invalid one, or none before the deadline, slashes the bond to the poster. Timeouts settle stalled bounties so no funds get stuck.

## Repository map

| Folder | Contents |
|---|---|
| [`backend/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/backend) | Contracts, 59 tests, the auditor agent, Tachi deploy and run scripts, deployment records. Start with [`backend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/README.md) |
| [`frontend/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/frontend) | The React app: live bounty views, contract and transaction pages, and demo-wallet flows for every step. See [`frontend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/frontend/README.md) |
| [`docs/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/docs) | [`build-log.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/build-log.md): the dated progress notes and the problems hit along the way |

## Contracts

| Contract | Role |
|---|---|
| `BountyEscrow` | Holds the reward and drives the lifecycle: Open, Claimed, Committed, Revealed, then Paid or Rejected (plus Cancelled, Expired, EvalTimeout) |
| `AuditorBond` | Locks the auditor's stake on claim; releases it on a valid finding, slashes it to the poster otherwise |
| `FindingsCommitReveal` | Hash commit first, reveal later; a same-block reveal is refused |
| `Evaluator` | The trusted verdict role: a finding is valid if its target and function selector were registered as a known bug at or above the claimed severity. The owner can override manually |
| `VulnerableVault` | The intentionally broken target: `emergencySweep` has no access check, so anyone can drain it |
| `MockToken` | Demo ERC-20 (CRUNCH) for rewards and bonds |

Addresses and explorer links are in [`backend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/README.md).

## What the agent does autonomously

Run from `backend/src/06-run-agent.ts`, with no manual step between start and payout:

1. Runs Slither plus a custom detector (`backend/chain/agent/detect.py`) on `VulnerableVault`. Slither alone did not flag the missing access control, so the detector flags public functions that move tokens without ever reading `msg.sender`. It finds `emergencySweep(address)`.
2. Builds a structured finding (target, selector, severity, description hash) and a random salt, and saves it to `backend/findings/1.json`.
3. Bonds and claims the bounty, then checks its offline commitment hash against the contract's own `hashFinding` before committing.
4. Waits for a later block, reveals, and calls `evaluate`. The bond comes back and the reward is paid.

Result on Signet: bounty 1 ended Paid, 20 CRUNCH bond returned plus 100 CRUNCH reward. All 20 transactions are listed in `backend/deployments/txs.json`.

## Where Tachi is used

- **Execution:** all six contracts are deployed on Tachi Signet and every call is an EVM transaction on Tachi.
- **Transactions:** built with `@tachibtc/tachi-sdk-ts` (`buildDeployTx`, `buildCallTx`, `signEVMTx`). Gas is paid in sats by spending VTXOs, and transactions are signed with a BIP-340 Schnorr key. Tachi has no `eth_*` JSON-RPC, so ethers is used only for ABI encoding.
- **Wallet and funding:** keys come from `@tachibtc/taurus-wallet-aggregator`; test sats from the Tachi Signet faucet are deposited into a vault and registered as a VTXO.
- **Reads:** the frontend calls `evmCall` through the Tachi RPC, with no wallet needed.
- **Gas limit:** Tachi caps a transaction at 1,000,000 gas. `BountyEscrow` was restructured from 1.4M to 881,554 gas to fit.

## What is mocked or off-chain

- **`MockToken` (CRUNCH):** a demo ERC-20 with an open `mint`. Tachi has no native BTC inside contracts, so rewards and bonds use a token.
- **The audit run:** Slither and the detector run off-chain. Only the finding tuple, description and salt go on-chain.
- **The evaluator:** a trusted role. Its owner registers which `(target, selector)` pairs count as real bugs and can override verdicts. It is a registry check, not an independent re-audit.
- **One mnemonic:** the poster and auditor accounts are derived from a single test mnemonic. This is a demo shortcut.
- **The hosted app does not run the agent.** The agent runs from the CLI. The website shows every step live from the chain and lets a person act as poster or auditor with a demo wallet.
- **Demo wallet:** Tachi has no browser-wallet connection (the Taurus extension does not inject a provider into web pages), so the app signs in the page from a pasted Signet test mnemonic held only in that tab. Signet test keys only.

## Known limitations

- The evaluator is trusted; a malicious or mistaken owner can mark good findings invalid or the reverse.
- The demo wallet keeps a test mnemonic in `sessionStorage`; do not paste real keys.
- The deploy and run scripts are not idempotent after a partial failure.
- The tests run on an in-process EVM, not on Tachi, so Tachi-specific behavior (chain id 1413695561, gas accounting) is covered by the Signet run rather than by the unit tests.

## Tests

59 tests pass, including a seeded fuzz test that checks token conservation, escrow and bond accounting, legal state transitions and exact payouts after every step. Seven deliberately planted bugs were all caught. See [`backend/chain/test/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/chain/test/README.md).
