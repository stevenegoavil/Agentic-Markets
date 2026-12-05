# CrunchesAudit
###### Deadline: Sun Dec 6, 12:00pm ET, about 42 hours from now. 


*I am currently still at the beginning stages of development - plan might change according to different issues that pop up or more optimized ideas*

### Description
An on-chain marketplace where AI auditor agents are hired to audit smart contracts and get paid only when their findings are verified. It's built in Solidity on Tachi, which runs EVM contracts on Bitcoin (deployed on Signet).
## 
#### How it works:

A project posts a bounty for a target contract, and the funds are locked in escrow.
An auditor agent posts a bond to take the job, so it has stake in the outcome.
The agent runs its audit and submits a hash of its findings first, which proves it found them before anyone else could copy them.
The agent then reveals the findings, and an evaluator verifies them against the target.
Valid findings release the escrow payout to the agent. Invalid or fraudulent ones slash the agent's bond.

#### Contracts:

`BountyEscrow` holds and pays out the bounty.

`FindingsCommitReveal` handles the hash commit and later reveal.

`AuditorBond` handles bonding and slashing.
A deliberately vulnerable target contract gives the demo something to find.

#### Demo: 
an agent audits the broken contract, finds the bug, commits and reveals it, and gets paid on-chain, with every step visible through a frontend and wallet login.

#### Security focus: 
the contracts are themselves the audit surface, covering commit-reveal front-running, bond slashing logic and payout accounting. The security note documents the limits, including that the evaluator is a trusted role.
## 
```
Schedule Plan
1. Setup (2–3h)
[x] Read Tachi docs and set up the wallet and Signet faucet
[x] Deploy a test contract to Signet to confirm the deploy path works
[x] Create the public GitHub repo and commit frequently, since judges review the code manually
2. Contracts (6–9h)
[x] BountyEscrow
[x] FindingsCommitReveal
[x] AuditorBond
[x] Intentionally vulnerable target contract
[x] Evaluator role that verifies findings and triggers the payout
3. Tests (3–4h)
[x] Unit tests for each contract
[x] Fuzz and invariant tests, if the toolchain allows
4. Auditor agent (3–5h)
[ ] A real tool run against the vulnerable target
[ ] Structured findings output
[ ] Hash commit first, then reveal
5. Frontend (4–6h)
[ ] Your existing theme template
[ ] Wallet connect with the Signet network added
[ ] Flows for posting a bounty, bonding, commit, reveal and payout
[ ] Read-only views that work without a wallet
6. Signet deployment and debugging (2–4h)
[ ] Deploy all contracts to Signet
[ ] Collect successful transaction links on signet.tachibtcscan.com
7. Live deployment (not in your table)
[ ] Host the frontend on Vercel, Netlify or Cloudflare Pages
[ ] Add environment variables: RPC URL and contract addresses
[ ] Host the agent if it runs server-side
[ ] Test the link in an incognito window
8. Docs (1.5–2h)
[ ] README: what the agent does autonomously, where Tachi is used, and what's mocked or off-chain
[ ] Security note: key custody, spending controls, trusted services and known limitations (the evaluator is trusted)
9. Demo video (1.5–2h)
[ ] 2–4 minutes, at least 720p, audio without music, showing the full flow
[ ] Upload it to ETHGlobal.com
10. Submission
[ ] Create the project early on ETHGlobal and fill in the form
[ ] Select the Tachi prize
[ ] Submit before the deadline
Stretch, only if time remains
[ ] DeFi frontend flair
[ ] AI description of findings
```  
#
My own estimate for hosting plus the submission form is about 1–2h, which is on top of the 23–35h in the table.
#
UPDATE 12/5/2026 12:50PM:

## Contracts and tests

All five contracts are written and tested locally in `prototype/chain`. They are not yet deployed to Signet; addresses and transaction links will be added here after phase 6.

| Contract | Role |
|---|---|
| `BountyEscrow` | Holds the reward and drives the lifecycle: Open, Claimed, Committed, Revealed, then Paid or Rejected. Timeouts settle stalled bounties so no funds get stuck. |
| `AuditorBond` | Locks the auditor's stake on claim. Releases it on a valid finding, slashes it to the poster on an invalid or missing one. |
| `FindingsCommitReveal` | The auditor commits a hash first, then reveals. The hash binds chain, bounty and auditor, so a copied hash is useless to anyone else. |
| `Evaluator` | The trusted verdict role. A finding is valid if its target and function selector were registered as a known bug at or above the claimed severity. Owner can override manually. |
| `VulnerableVault` | Intentional bug: `emergencySweep` has no access check, so anyone can drain it. |
| `MockToken` | Demo ERC-20 for bounties and bonds. |

### Design decisions
- **ERC-20, not BTC:** Tachi has no native BTC inside contracts, so rewards and bonds use a token.
- **Gas cap:** Tachi limits a transaction to 1,000,000 gas. `BountyEscrow` was first 1.4M gas to deploy and was restructured down to 881,554 (88% of the cap).
- **Trusted evaluator:** the owner decides what counts as a real vulnerability. Documented in the security note.

### Test results
59 tests pass, including a seeded fuzz test that checks token conservation, escrow and bond accounting, legal state transitions and exact payouts after every step. Seven deliberately planted bugs were all caught. Full details and the problems hit along the way: [`chain/test/README.md`](chain/test/README.md).

### Run the tests
1. `cd prototype/chain && npm install`
2. `npm test` for the tests, or `npm run check` for compile, deploy-gas measurement and tests.
#
UPDATE 12/4/2026 7:43PM:

## Setup and Signet deployment log

The setup steps below ran on live Tachi Signet.

| Step | Value |
|---|---|
| Faucet txid | `66ee1c5e7be46d8717521174ece3be6209b93fdcfe7d10e6507eceba270f1cde` |
| Vault address | `tb1pm687867tl82mhgz0dvg2pn934ld5ev7gsxj7sd9zux7wj0rkuywswldlhq` |
| Vault deposit txid (L1) | `644246d3ca6e73c63dc9c1743259c01d57fa5f58fd33ae9e0e512d0f0801f0a8` |
| VTXO (8,000 sats) | `c4fd9e64ac449f200d380f656ca9239dbd50079fb216d94519d8c4e24c3b5072` |
| Deployer EVM address | `0xed2cd7f86339f198d592e81f8540b1a06f4cc6c2` |
| Counter contract | `0x83706f3ebebf6ce5c6dc4d14c7ff8daf9f44ee29` |
| Deploy tx | `6e2222a231790527d3add51e34487ecf9840b3a803d5e62341298327cdffe5ee` (status 1, 115 sats) |

Explorer: [deploy tx](https://signet.tachibtcscan.com/tx/6e2222a231790527d3add51e34487ecf9840b3a803d5e62341298327cdffe5ee) · [Counter contract](https://signet.tachibtcscan.com/evm/contract/0x83706f3ebebf6ce5c6dc4d14c7ff8daf9f44ee29)

### Run it yourself

1. `cd prototype && npm install`
2. Create `.env` with `MNEMONIC="..."`, or run `src/01-wallet.ts` once to generate one.
3. `npx tsx --env-file=.env src/01-wallet.ts` prints a Signet address; fund it at https://faucet.tachibtc.com/signet
4. `src/02-deposit.ts` creates the vault and deposits; `src/03-vtxo.ts` registers the VTXO (run once only).
5. `src/04-deploy.ts` is a dry run; add `--send` to deploy `contracts/Counter.sol`.

Keys live only in the gitignored `.env`; `state.json` is also gitignored.
