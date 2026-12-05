# CrunchesAudit backend

Solidity contracts, tests, the auditor agent, and the Tachi Signet deploy and run scripts. The hosted UI is in [`../frontend`](../frontend); the project overview is in the [root README](https://github.com/stevenegoavil/Agentic-Markets#readme); the dated build history is in [`../docs/build-log.md`](../docs/build-log.md).

## Layout

| Path | What it is |
|---|---|
| `chain/contracts/` | The six Solidity contracts (`BountyEscrow`, `AuditorBond`, `FindingsCommitReveal`, `Evaluator`, `VulnerableVault`, `MockToken`) |
| `chain/test/` | 59 unit, fuzz and invariant tests. Details: [`chain/test/README.md`](chain/test/README.md) |
| `chain/agent/` | The auditor agent's tooling: `detect.py` (Slither plus a custom missing-access-control detector) and `findings.js` (finding builder and commitment hash) |
| `chain/scripts/` | Compile script (solc, Cancun) and deploy-gas measurement against Tachi's 1M gas cap |
| `chain/out/` | Compiled ABIs and bytecode |
| `src/` | Tachi scripts: wallet setup, deploy all contracts, run the full agent flow. Details: [`src/README.md`](src/README.md) |
| `deployments/` | `signet.json` (contract addresses) and `txs.json` (the 20 recorded transaction hashes) |
| `findings/` | The structured findings the agent wrote (`1.json` is bounty 1) |

## Deployed on Tachi Signet

| Contract | Address |
|---|---|
| `MockToken` (CRUNCH) | [`0x7f086aba3100786be886ba1096cb4ac17df827a9`](https://signet.tachibtcscan.com/evm/contract/0x7f086aba3100786be886ba1096cb4ac17df827a9) |
| `AuditorBond` | [`0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b`](https://signet.tachibtcscan.com/evm/contract/0x74ea4cd62b5c1496a6884a9735e77e6c4c98dc4b) |
| `FindingsCommitReveal` | [`0x1c1a311976b9fff98fc668d0e3297d0c48c648b1`](https://signet.tachibtcscan.com/evm/contract/0x1c1a311976b9fff98fc668d0e3297d0c48c648b1) |
| `Evaluator` | [`0x32ef8cee5e6ac95a5943494b04fadc2349b45524`](https://signet.tachibtcscan.com/evm/contract/0x32ef8cee5e6ac95a5943494b04fadc2349b45524) |
| `BountyEscrow` | [`0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f`](https://signet.tachibtcscan.com/evm/contract/0x652e2e2f9e83912ebdc05c7bb1bdc6ac95047c1f) |
| `VulnerableVault` | [`0x961d18d7bfa095059e167afd39493c3b573b7f2e`](https://signet.tachibtcscan.com/evm/contract/0x961d18d7bfa095059e167afd39493c3b573b7f2e) |

Poster and deployer: `0xed2cd7f86339f198d592e81f8540b1a06f4cc6c2`. Auditor: `0xd533059c5f93b8dedb26ca1b99172b69f32be6d7`.

## Run it

Requirements: Node 22+, a `MNEMONIC` in `backend/.env` (never commit it), Signet sats deposited as a VTXO for the deployer (`src/01` to `src/03`), and for the agent run Slither on the PATH (`pip install slither-analyzer`, solc 0.8.24).

Tests (no network or wallet needed):

```
cd backend/chain
npm install
npm test           # 59 tests
npm run check      # compile, deploy-gas measurement, tests
```

Deploy and run on Signet:

```
cd backend
npm install
npx tsx --env-file=.env src/05-deploy-all.ts            # dry run
npx tsx --env-file=.env src/05-deploy-all.ts --send     # deploy and wire all contracts
npx tsx --env-file=.env src/06-run-agent.ts --send      # run one full bounty
```

Neither send script is safe to re-run after a partial failure: `05` would redeploy at new addresses and `06` would open a second bounty.

## Result

One full bounty ran end to end on Signet (post, claim, commit, reveal, evaluate, payout) and ended Paid: the auditor received 20 CRUNCH (bond returned) and 100 CRUNCH (reward). Transaction links are in [`deployments/txs.json`](deployments/txs.json) and on the [Transactions page](../frontend) of the app.

Keys live only in the gitignored `.env`; `state.json` is also gitignored.
