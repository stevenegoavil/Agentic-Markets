# Security note

CrunchesAudit is a hackathon demo on Tachi Signet. It handles test tokens and test sats only. This note covers key custody, spending controls, trusted services and known limitations, based on the code in this repo. The contracts have **not** been independently audited.

## Key custody

- **Backend keys.** One Signet test mnemonic lives in `backend/.env`, which is gitignored (as is `backend/state.json`). The poster (account 0, also the deployer and the evaluator owner) and the auditor (account 1) are both derived from it. Signing happens locally in the scripts; keys are never sent anywhere.
- **Hosted app.** The Vercel site holds no secrets and has no environment variables. Contract addresses and ABIs are public and bundled into the build.
- **Demo wallet.** Tachi has no browser-wallet connection, so the app signs in the page. A mnemonic pasted into it is kept in that tab's `sessionStorage` only, is cleared when the tab closes or on Disconnect, and is never sent to a server. The page runs only bundled code, but any script injected into it could read the mnemonic. Use Signet test keys only.
- **Single point of compromise.** In the demo one mnemonic controls every role. Anyone holding it can act as poster, auditor and evaluator owner.

## Spending controls

- **Simulate first.** Every transaction is run through `evmCall` before signing. If the simulation fails nothing is spent.
- **Gas cap.** The gas limit is the simulated gas times 1.2 plus 25,000, capped at Tachi's 1,000,000 limit, at the network's minimum gas price. The whole deploy cost about 3,145 sats and the agent run about 900 sats.
- **Fixed call surface.** The agent calls only the six contracts recorded in `backend/deployments/signet.json`. It has no function that sends funds to an arbitrary address. The one native transfer is the 3,000 sats the poster sends to the auditor for gas.
- **Fixed amounts.** The run script posts a 100 CRUNCH reward with a 20 CRUNCH bond. Both are demo-token amounts.
- **Contract-side limits.** Funds move only through the escrow state machine. Only the escrow can lock, release or slash a bond, and each bond settles once. Only `FindingsCommitReveal` can advance a bounty through commit and reveal. Every phase has a deadline, and anyone can call `expire` on a stalled bounty, so funds cannot be stuck. The escrow refuses self-audits.
- **Allowances are unlimited.** The scripts and the app approve a very large CRUNCH allowance (2^255) to `BountyEscrow` and `AuditorBond`. That is acceptable for a worthless test token. With a real token, approve exact amounts.

## Trusted services

- **The evaluator.** `Evaluator.owner` decides which `(target, selector)` pairs count as real vulnerabilities (`registerVuln`) and can override any verdict (`manualResolve`). `evaluate` is a registry lookup that checks the finding's target, selector and severity. It does not read the description or inspect the target's code. In the demo the poster, deployer and evaluator owner are the same key.
- **Tachi daemon RPC** (`rpc-signet.tachibtc.com`). It serves all reads and broadcasts all transactions. The hosted app reaches it through a plain Vercel rewrite (`/rpc`) that holds no keys.
- **Explorer and faucet** (`signet.tachibtcscan.com`, the Tachi faucet). Used for display and funding only.
- **Analysis tools.** Slither and the custom detector run off-chain, and their output is taken as given. The detector only flags public functions that move tokens without reading `msg.sender`. It misses other bug classes.

## Known limitations

- **Trusted evaluator.** A malicious or mistaken owner can pay out bad findings or reject good ones. Real use would need an independent or decentralised evaluation step.
- **If the evaluator goes silent** after a reveal, the bounty ends as `EvalTimeout`: the auditor gets the bond back but no reward, and the reward returns to the poster. The auditor carries that risk.
- **Poster-chosen windows.** The poster sets one window for every phase and there is no minimum. A poster can set a very short window so an auditor who claims cannot finish in time, which slashes the bond to the poster. Auditors should check the deadline before claiming.
- **Commit-reveal.** The commitment binds chain id, contract, bounty id and auditor, and `reveal` uses the caller as the auditor, so a copied hash or a front-run reveal cannot be used by anyone else. Claiming an open bounty is first-come, first-served.
- **Token assumptions.** `SafeToken` expects a standard ERC-20 that returns a bool. Tokens that return nothing (such as USDT) or that call back into the caller on transfer are not supported or tested. State is updated before token transfers, but there is no reentrancy guard.
- **`MockToken` has an open `mint`.** It is a demo token and has no value.
- **Test coverage.** The 59 tests (including a seeded fuzz test and seven planted bugs that were all caught) run on an in-process EVM, not on Tachi. Tachi-specific behavior such as the chain id and gas accounting was checked by the live Signet runs.
- **Scripts are not idempotent.** Re-running `05-deploy-all.ts` or `06-run-agent.ts` after a partial failure redeploys or opens a second bounty.
- **Single run.** The agent has audited one deliberately vulnerable contract, not arbitrary targets.
