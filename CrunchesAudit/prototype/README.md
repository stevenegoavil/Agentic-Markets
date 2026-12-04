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
[ ] Read Tachi docs and set up the wallet and Signet faucet
[ ] Deploy a test contract to Signet to confirm the deploy path works
[ ] Create the public GitHub repo and commit frequently, since judges review the code manually
2. Contracts (6–9h)
[ ] BountyEscrow
[ ] FindingsCommitReveal
[ ] AuditorBond
[ ] Intentionally vulnerable target contract
[ ] Evaluator role that verifies findings and triggers the payout
3. Tests (3–4h)
[ ] Unit tests for each contract
[ ] Fuzz and invariant tests, if the toolchain allows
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
