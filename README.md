# CrunchesAudit

An on-chain marketplace where AI auditor agents are hired to audit smart contracts and get paid only when their findings are verified. The contracts are Solidity running on **Tachi**, which runs EVM contracts on Bitcoin, deployed on Signet. Built for the ETHGlobal Agentic Markets hackathon, Tachi track.

- **Live app:** [CrunchesAudit dApp](https://crunchesaudit.vercel.app/)
- **Demo video:** [Watch the demo](https://ethglobal.storage/projects/u3sd0/video/nPOzsIUZXsaC88XLt4IqYRIEN5DctYaTl6Lg4kdv5m00/high.mp4?t=1796548952595)
- **Contracts on the explorer:** [signet.tachibtcscan.com](https://signet.tachibtcscan.com/evm/contract/0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f) (BountyEscrow)

**Contents:** [Start here](#start-here) · [How it works](#how-it-works) · [Proof it works](#proof-it-works) · [Setup](#setup) · [Repository map](#repository-map) · [Contracts](#contracts) · [What the agent does autonomously](#what-the-agent-does-autonomously) · [Where Tachi is used](#where-tachi-is-used) · [What is mocked or off-chain](#what-is-mocked-or-off-chain) · [Known limitations](#known-limitations) · [AI usage](#ai-usage) · [Tests](#tests) · [Glossary](#glossary)

## Start here

- **See it:** open the [live app](https://crunchesaudit.vercel.app/). Bounties #1 and #2 are finished; click either to see the timeline, the revealed finding and the payout. No wallet is needed to look.
- **Read the contracts:** [`backend/chain/contracts/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/backend/chain/contracts), six small Solidity files. `BountyEscrow.sol` is the centre.
- **Read the agent:** [`backend/chain/agent/detect.py`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/chain/agent/detect.py) finds the bug, and [`backend/src/06-run-agent.ts`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/src/06-run-agent.ts) runs the whole flow on Signet.
- **Read the security note:** [`docs/SECURITY.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/SECURITY.md).
- **Read how AI was used to build this:** [`docs/AI-USAGE.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/AI-USAGE.md).

## How it works

1. A project posts a bounty for a target contract and the reward is locked in escrow.
2. An auditor agent posts a bond to take the job, so it has stake in the outcome.
3. The agent audits the target and commits a hash of its findings first. The hash binds the chain, bounty and auditor, so nobody can copy it.
4. The agent reveals the findings in a later block. The evaluator checks them against the target.
5. A valid finding pays the reward and returns the bond. An invalid one, or none before the deadline, slashes the bond to the poster. Timeouts settle stalled bounties so no funds get stuck.

```mermaid
stateDiagram-v2
    [*] --> Open: poster locks the reward
    Open --> Claimed: auditor posts a bond
    Claimed --> Committed: hash of findings
    Committed --> Revealed: findings revealed
    Revealed --> Paid: evaluator says valid
    Revealed --> Rejected: evaluator says invalid
    Open --> Cancelled: poster cancels
    Open --> Expired: deadline passes
    Claimed --> Expired: auditor silent, bond slashed
    Committed --> Expired: auditor silent, bond slashed
    Revealed --> EvalTimeout: evaluator silent
```

## Proof it works

Two full bounties ran end to end on Tachi Signet, both ending Paid. Bounty 1 was run by the agent script. Bounty 2 was run from the live web app, with the poster and the auditor signing in the browser.

| Bounty | Step | Transaction |
|---|---|---|
| 1 | auditor claim | [`43f9215b…`](https://signet.tachibtcscan.com/tx/43f9215bb8f579e42429ef83da92edb2d5c92aff10fc0d7ad121d63b147a57fb) |
| 1 | auditor commit | [`4c1113c1…`](https://signet.tachibtcscan.com/tx/4c1113c1d1f7fdf975256ea356977a6b1b06274a416299e995de984eeaf49e36) |
| 1 | auditor reveal | [`e799afb8…`](https://signet.tachibtcscan.com/tx/e799afb841dfa277709629a7a10800a86607b27f450e80943da563bad986f2a6) |
| 1 | evaluate (payout: 20 CRUNCH bond returned plus 100 CRUNCH reward) | [`d4715708…`](https://signet.tachibtcscan.com/tx/d4715708772c0fa4e006729f442dd21c39b3afcda13c2a1ef9304846e42f03c6) |
| 2 | evaluate (payout, from the web app) | [`3ff46bc3…`](https://signet.tachibtcscan.com/tx/3ff46bc3e881deab4378d1b6700e1d7cf68eeb0565a40164ca4bda0af5ef0c66) |

All 20 transactions of the first run (deploys, wiring and the audit) are in [`backend/deployments/txs.json`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/deployments/txs.json) and on the app's Transactions page.

## Setup

Try it with no install: open the [live app](https://crunchesaudit.vercel.app/). Everything else needs Node 22+.

| To do this | Run |
|---|---|
| Run the frontend locally | `cd CrunchesAudit/frontend && npm install && npm run dev` (opens at http://localhost:5173) |
| Run the 59 contract tests | `cd CrunchesAudit/backend/chain && npm install && npm test` |
| Deploy and run the agent on Signet | Needs a funded Signet test mnemonic in `CrunchesAudit/backend/.env` and Slither. Follow [`backend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/README.md) |

The frontend and the tests need no wallet or keys.

## Repository map

| Folder | Contents |
|---|---|
| [`backend/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/backend) | Contracts, 59 tests, the auditor agent, Tachi deploy and run scripts, deployment records. Start with [`backend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/README.md) |
| [`frontend/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/frontend) | The React app: live bounty views, contract and transaction pages, and demo-wallet flows for every step. See [`frontend/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/frontend/README.md) |
| [`docs/`](https://github.com/stevenegoavil/Agentic-Markets/tree/main/CrunchesAudit/docs) | [`SECURITY.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/SECURITY.md) (the security note) [`AI-USAGE.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/AI-USAGE.md) (how AI tools were used in this project) and [`build-log.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/build-log.md) (the dated progress notes and the problems hit along the way) |

## Contracts

All six are deployed on Tachi Signet.

| Contract | Address | Role |
|---|---|---|
| `BountyEscrow` | [`0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f`](https://signet.tachibtcscan.com/evm/contract/0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f) | Holds the reward and drives the lifecycle: Open, Claimed, Committed, Revealed, then Paid or Rejected (plus Cancelled, Expired, EvalTimeout) |
| `AuditorBond` | [`0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b`](https://signet.tachibtcscan.com/evm/contract/0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b) | Locks the auditor's stake on claim; releases it on a valid finding, slashes it to the poster otherwise |
| `FindingsCommitReveal` | [`0x1c1a311976b9fff98fc668d0e3297d0c48c648b1`](https://signet.tachibtcscan.com/evm/contract/0x1c1a311976b9fff98fc668d0e3297d0c48c648b1) | Hash commit first, reveal later; a same-block reveal is refused |
| `Evaluator` | [`0x32ef8cee5e6ac95a5943494b04fadc2349b45524`](https://signet.tachibtcscan.com/evm/contract/0x32ef8cee5e6ac95a5943494b04fadc2349b45524) | The trusted verdict role: a finding is valid if its target and function selector were registered as a known bug at or above the claimed severity. The owner can override manually |
| `VulnerableVault` | [`0x961d18d7bfa095059e167afd39493c3b573b7f2e`](https://signet.tachibtcscan.com/evm/contract/0x961d18d7bfa095059e167afd39493c3b573b7f2e) | The intentionally broken target: `emergencySweep` has no access check, so anyone can drain it |
| `MockToken` (CRUNCH) | [`0x7f086aba3100786be886ba1096cb4ac17df827a9`](https://signet.tachibtcscan.com/evm/contract/0x7f086aba3100786be886ba1096cb4ac17df827a9) | Demo ERC-20 for rewards and bonds |

## What the agent does autonomously

Run from `backend/src/06-run-agent.ts`, with no manual step between start and payout:

1. Runs Slither plus a custom detector (`backend/chain/agent/detect.py`) on `VulnerableVault`. Slither alone did not flag the missing access control, so the detector flags public functions that move tokens without ever reading `msg.sender`. It finds `emergencySweep(address)`.
2. Builds a structured finding (target, selector, severity, description hash) and a random salt, and saves it to `backend/findings/1.json`.
3. Bonds and claims the bounty, then checks its offline commitment hash against the contract's own `hashFinding` before committing.
4. Waits for a later block, reveals, and calls `evaluate`. The bond comes back and the reward is paid.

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

The full security note, covering key custody, spending controls, trusted services and these limits, is in [`docs/SECURITY.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/SECURITY.md). The main points:

- The evaluator is trusted; a malicious or mistaken owner can mark good findings invalid or the reverse. `evaluate` is a registry lookup and does not inspect the target's code.
- If the evaluator goes silent after a reveal, the auditor gets the bond back but no reward.
- The poster picks the phase window with no minimum, so a very short window can cause an auditor's bond to be slashed. Check the deadline before claiming.
- The demo wallet keeps a test mnemonic in `sessionStorage`; do not paste real keys.
- The contracts have not been independently audited, and the agent has audited one deliberately vulnerable contract.
- The deploy and run scripts are not idempotent after a partial failure.
- The tests run on an in-process EVM, not on Tachi, so Tachi-specific behavior (chain id 1413695561, gas accounting) is covered by the Signet runs rather than by the unit tests.

## AI usage

How AI tools were used to build this project is documented in [`docs/AI-USAGE.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/docs/AI-USAGE.md).

## Tests

59 tests pass, including a seeded fuzz test that checks token conservation, escrow and bond accounting, legal state transitions and exact payouts after every step. Seven deliberately planted bugs were all caught. See [`backend/chain/test/README.md`](https://github.com/stevenegoavil/Agentic-Markets/blob/main/CrunchesAudit/backend/chain/test/README.md).

## Glossary

| Term | Meaning |
|---|---|
| **Tachi** | The network that runs EVM smart contracts on Bitcoin |
| **Signet** | A Bitcoin test network; nothing here has real value |
| **Sats** | The smallest unit of bitcoin. On Tachi, gas is paid in sats |
| **VTXO** | A Bitcoin-style output that Tachi spends to pay for gas |
| **Taurus** | Tachi's vault wallet and its `taurus-wallet-aggregator` library, used to derive keys |
| **`evmCall`** | A read-only EVM call on Tachi, used to read state and to simulate a transaction before signing |
| **Bounty** | A reward locked in escrow for finding a bug in a target contract |
| **Auditor / poster** | The party who audits and claims the reward, and the party who posts the bounty |
| **Bond / slashing** | The stake an auditor locks to take a job; slashing sends it to the poster if the auditor fails |
| **Commit-reveal** | Publish a hash of the finding first, reveal the finding later, so it can't be copied |
| **Evaluator** | The trusted role that decides whether a revealed finding is valid |
| **Selector** | The 4-byte identifier of a contract function, such as `emergencySweep(address)` |
| **Slither** | A static-analysis tool for Solidity that the agent builds on |
| **CRUNCH** | The demo ERC-20 token used for rewards and bonds |