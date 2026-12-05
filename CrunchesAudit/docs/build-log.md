# Build log

The dated progress notes and schedule plan kept while building CrunchesAudit. The project folder was called `prototype/` while this was written and is now `backend/`; paths below are updated to match. For the current overview see the [root README](https://github.com/stevenegoavil/Agentic-Markets#readme).

---

# CrunchesAudit
###### Deadline: Sun Dec 6, 12:00pm ET 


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
1. Setup 
[x] Read Tachi docs and set up the wallet and Signet faucet
[x] Deploy a test contract to Signet to confirm the deploy path works
[x] Create the public GitHub repo and commit frequently, since judges review the code manually
2. Contracts 
[x] BountyEscrow
[x] FindingsCommitReveal
[x] AuditorBond
[x] Intentionally vulnerable target contract
[x] Evaluator role that verifies findings and triggers the payout
3. Tests 
[x] Unit tests for each contract
[x] Fuzz and invariant tests, if the toolchain allows
4. Auditor agent 
[x] A real tool run against the vulnerable target
[x] Structured findings output
[x] Hash commit first, then reveal
5. Frontend 
[x] Your existing theme template
[x] Wallet connect with the Signet network added (demo wallet, see the 5:20PM update)
[x] Flows for posting a bounty, bonding, commit, reveal and payout
[x] Read-only views that work without a wallet
6. Signet deployment and debugging 
[x] Deploy all contracts to Signet
[x] Collect successful transaction links on signet.tachibtcscan.com
7. Live deployment (not in your table)
[x] Host the frontend on Vercel, Netlify or Cloudflare Pages
[x] Add environment variables: RPC URL and contract addresses (none needed: addresses are bundled, RPC goes through a /rpc rewrite)
[x] Host the agent if it runs server-side (n/a: the agent runs from the CLI)
[x] Test the link in an incognito window
8. Docs 
[x] README: what the agent does autonomously, where Tachi is used, and what's mocked or off-chain
[ ] Security note: key custody, spending controls, trusted services and known limitations (the evaluator is trusted)
9. Demo video 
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
Updaed timelimit to reflect real time spent and no longer having contrants 
#
UPDATE 12/5/2026 5:20PM:

## Frontend and live deployment

The frontend is live at https://crunchesaudit.vercel.app/ and drove a full bounty (#2) from the browser: post, claim, commit, reveal, evaluate, payout. The evaluate transaction is [`3ff46bc3…`](https://signet.tachibtcscan.com/tx/3ff46bc3e881deab4378d1b6700e1d7cf68eeb0565a40164ca4bda0af5ef0c66). It was added in one commit (`c633548`) because it was built as a whole on top of an existing scaffold. Source and run instructions: [`frontend/README.md`](../frontend/README.md).

### Reused vs new
The project scaffold came from the Qwindow frontend built earlier for a previous hackathon project (QuantumPass on QoreChain), which is why the app looks the same.
- **Reused:** the Vite, Tailwind 4 and shadcn setup, the monochrome theme (`index.css`), the JetBrains Mono font, the `Card`, `Badge`, `Button` and `Tabs` components, and the page layout style.
- **New for CrunchesAudit:** the Tachi chain layer (`chain.js`), the demo wallet and transaction signing (`wallet.js`), the four pages (Bounties, Bounty detail with the phase actions, Contracts, Transactions), the `/rpc` proxy and `vercel.json`.

### Wallet decision
- Tachi has no MetaMask-style connection: the RPC has no `eth_*` methods, and EVM transactions spend VTXOs and are signed with BIP-340 Schnorr, not ECDSA. The EVM chain id is `0x54434849`.
- The Taurus Vault extension does manage keys, but a console check on a page (`Object.keys(window)` filtered for tachi, taurus, vault, btc, bitcoin, unisat, xverse) returned an empty array, so it injects nothing a website can use.
- So the app has a **demo wallet**: paste a Signet test mnemonic, derive the account with `@tachibtc/taurus-wallet-aggregator`, and sign in the page with `@tachibtc/tachi-sdk-ts`, mirroring `src/lib.ts`. The mnemonic stays in the tab's `sessionStorage`.

### Problems we ran into
- **CORS and the RPC.** A hosted page cannot assume the Tachi RPC allows cross-origin calls, so all RPC calls go through same-origin `/rpc` (a Vite proxy in dev, a rewrite in `vercel.json` in production).
- **The SDK ignored the `/rpc` prefix.** It builds URLs from the origin root, so the first run returned `POST /tachi_evmCall` 404. Fixed with a small `fetch` wrapper that adds the prefix.
- **Nested links.** The target address link sat inside the bounty card link, which React flagged as an invalid nested `<a>`. The list now shows plain text there and the link stays on the detail page.
- **Slow install on a mounted folder.** `npm install` timed out when run inside the synced project folder, so it was run on a local disk and only the source was copied back.
- **Browser Buffer.** The wallet libraries expect `Buffer`, so a `buffer` polyfill loads first.

### Verified
- Live reads on the hosted site in an incognito window (bounties #1 and #2 shown as Paid).
- Wallet connect derives the same poster address (`0xed2c…c6c2`) as the scripts.
- Bounty #2 end to end from the page, with the poster (account 0) posting and the auditor (account 1) doing the rest, as the escrow refuses self-audits.

UPDATE 12/5/2026 2:00PM:

## Auditor agent and Signet deployment

All six contracts are deployed on Tachi Signet and one full bounty ran end to end: post, claim, commit, reveal, evaluate, payout. Details and the problems hit along the way: [`src/README.md`](../backend/src/README.md).

### Deployed contracts

| Contract | Address |
|---|---|
| `MockToken` (CRUNCH) | [`0x7f086aba3100786be886ba1096cb4ac17df827a9`](https://signet.tachibtcscan.com/evm/contract/0x7f086aba3100786be886ba1096cb4ac17df827a9) |
| `AuditorBond` | [`0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b`](https://signet.tachibtcscan.com/evm/contract/0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b) |
| `FindingsCommitReveal` | [`0x1c1a311976b9fff98fc668d0e3297d0c48c648b1`](https://signet.tachibtcscan.com/evm/contract/0x1c1a311976b9fff98fc668d0e3297d0c48c648b1) |
| `Evaluator` | [`0x32ef8cee5e6ac95a5943494b04fadc2349b45524`](https://signet.tachibtcscan.com/evm/contract/0x32ef8cee5e6ac95a5943494b04fadc2349b45524) |
| `BountyEscrow` | [`0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f`](https://signet.tachibtcscan.com/evm/contract/0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f) |
| `VulnerableVault` | [`0x961d18d7bfa095059e167afd39493c3b573b7f2e`](https://signet.tachibtcscan.com/evm/contract/0x961d18d7bfa095059e167afd39493c3b573b7f2e) |

Poster / deployer: `0xed2cd7f86339f198d592e81f8540b1a06f4cc6c2`. Auditor: `0xd533059c5f93b8dedb26ca1b99172b69f32be6d7`. The full list is in `backend/deployments/signet.json`.

### What the agent does

1. Runs Slither plus a custom detector (`chain/agent/detect.py`) against `VulnerableVault`. Slither alone did not flag the missing access control, so the detector flags functions that move tokens without ever reading `msg.sender`. It finds `emergencySweep(address)`.
2. Builds the on-chain finding (target, selector, severity, description hash) and a random salt, and saves it to `findings/1.json`.
3. Bonds and claims the bounty, checks its offline commitment hash against the contract's own `hashFinding`, then commits.
4. Waits for a later block, reveals, and calls `evaluate`. The evaluator confirms the finding matches a registered bug, the bond comes back and the reward is paid.

Result: bounty 1 ended Paid. The auditor received 20 CRUNCH (bond returned) and 100 CRUNCH (reward).

### Transactions (all successful)

| # | Step | Tx |
|---|---|---|
| 1 | deploy MockToken | [`6a223eb4…`](https://signet.tachibtcscan.com/tx/6a223eb4244aaa387a91e177dce9a0b89274c255dc2f2862b922a48afa3e22d5) |
| 2 | deploy AuditorBond | [`ae29916b…`](https://signet.tachibtcscan.com/tx/ae29916b12aac776e26dc06a44ea945548333949c936b19eee756e2fcb22208e) |
| 3 | deploy FindingsCommitReveal | [`a720009f…`](https://signet.tachibtcscan.com/tx/a720009f427765ca54a03046b1beb4afc98a809db3be78fcda440af527a73bca) |
| 4 | deploy Evaluator | [`47117379…`](https://signet.tachibtcscan.com/tx/47117379218f199a04024c97fdbc13c35b19e603fd11fb8797778992e619e049) |
| 5 | deploy BountyEscrow | [`8c52084e…`](https://signet.tachibtcscan.com/tx/8c52084e909172d5a352b31d4615aeda9126c3fdf80ed907e12a81e6c77b3e1e) |
| 6 | deploy VulnerableVault | [`6ad548eb…`](https://signet.tachibtcscan.com/tx/6ad548ebbd6e185b90349f87f134efd7e0411dd9d948f2417312182de6f9ed40) |
| 7 | AuditorBond.setEscrow | [`11439433…`](https://signet.tachibtcscan.com/tx/1143943337ee152bbcf4aaddb3f27bd2938179ebcba743f0c3d48351bf3007e6) |
| 8 | FindingsCommitReveal.setEscrow | [`edfad8e2…`](https://signet.tachibtcscan.com/tx/edfad8e2f2a9f22fec55853b77041379718a3acd1ab4f20c0f0d77aec8055031) |
| 9 | Evaluator.setEscrow | [`f8d5b636…`](https://signet.tachibtcscan.com/tx/f8d5b636a55b3ab60aa7a486f9fb41b3a30f1c50ac4e8cfe2b74dbcf1e33f7d3) |
| 10 | Evaluator.registerVuln | [`a8da6bee…`](https://signet.tachibtcscan.com/tx/a8da6bee7d256cb540ea45ddf623a0017b78237e8d7f767c1194acfa009798eb) |
| 11 | poster mint | [`6759567c…`](https://signet.tachibtcscan.com/tx/6759567c547bf4e9bd8ae9710f424fa64f39bd48b762e5283e34266cb685320a) |
| 12 | poster approve | [`1c3ab130…`](https://signet.tachibtcscan.com/tx/1c3ab1308f6a2dafdf3a7886fcf202ce30450a6511a5a40f42a869a027569898) |
| 13 | poster createBounty | [`be08f47c…`](https://signet.tachibtcscan.com/tx/be08f47c090329a6dedbfe719cd9cda06de6d071f95ba9676329c8534d13b67a) |
| 14 | auditor mint | [`6c16fc43…`](https://signet.tachibtcscan.com/tx/6c16fc43ce19577c143dfeee80dacec8d80c0b7b94dd9bf54cebb39415989fc8) |
| 15 | auditor approve (escrow) | [`6a149534…`](https://signet.tachibtcscan.com/tx/6a1495341a1fd17971652cc27163eb871a959aa9dd77bbb7cdc7be03087ca1ad) |
| 16 | auditor approve (bond) | [`0c390c73…`](https://signet.tachibtcscan.com/tx/0c390c73609e7845670f2dd8d6df9d0c2a257e9fe886c948468601976654aca2) |
| 17 | auditor claim | [`43f9215b…`](https://signet.tachibtcscan.com/tx/43f9215bb8f579e42429ef83da92edb2d5c92aff10fc0d7ad121d63b147a57fb) |
| 18 | auditor commit | [`4c1113c1…`](https://signet.tachibtcscan.com/tx/4c1113c1d1f7fdf975256ea356977a6b1b06274a416299e995de984eeaf49e36) |
| 19 | auditor reveal | [`e799afb8…`](https://signet.tachibtcscan.com/tx/e799afb841dfa277709629a7a10800a86607b27f450e80943da563bad986f2a6) |
| 20 | evaluate (payout) | [`d4715708…`](https://signet.tachibtcscan.com/tx/d4715708772c0fa4e006729f442dd21c39b3afcda13c2a1ef9304846e42f03c6) |

Deploy and wiring cost about 3,145 sats; the agent run cost about 900 sats plus the 3,000 sats sent to the auditor for gas.

### Run it yourself

1. `cd backend && npm install`, with `MNEMONIC` in `.env` and Slither installed (`pip install slither-analyzer`, solc 0.8.24).
2. `npx tsx --env-file=.env src/05-deploy-all.ts` is a dry run; add `--send` to deploy and wire all contracts.
3. `npx tsx --env-file=.env src/06-run-agent.ts --send` runs the full flow once. Neither script is safe to re-run after a partial failure.
#
UPDATE 12/5/2026 12:50PM:

## Contracts and tests

All five contracts are written and tested locally in `backend/chain`. They are not yet deployed to Signet; addresses and transaction links will be added here after phase 6.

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
59 tests pass, including a seeded fuzz test that checks token conservation, escrow and bond accounting, legal state transitions and exact payouts after every step. Seven deliberately planted bugs were all caught. Full details and the problems hit along the way: [`chain/test/README.md`](../backend/chain/test/README.md).

### Run the tests
1. `cd backend/chain && npm install`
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

1. `cd backend && npm install`
2. Create `.env` with `MNEMONIC="..."`, or run `src/01-wallet.ts` once to generate one.
3. `npx tsx --env-file=.env src/01-wallet.ts` prints a Signet address; fund it at https://faucet.tachibtc.com/signet
4. `src/02-deposit.ts` creates the vault and deposits; `src/03-vtxo.ts` registers the VTXO (run once only).
5. `src/04-deploy.ts` is a dry run; add `--send` to deploy `contracts/Counter.sol`.

Keys live only in the gitignored `.env`; `state.json` is also gitignored.
