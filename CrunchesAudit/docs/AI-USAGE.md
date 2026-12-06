# AI usage

**Tool used:** Claude (claude.ai and Claude Code) for planning, code generation, debugging and review. No other AI tools were used.

**At runtime: no AI.** The auditor agent is rule-based (Slither plus a custom detector) and the evaluator checks findings against an on-chain registry. No LLM runs in the app, the agent or the contracts.

## Where AI was used

| Area | Files | AI role |
|---|---|---|
| Escrow contract | `backend/chain/contracts/BountyEscrow.sol` | Assisted |
| Commit-reveal contract | `backend/chain/contracts/FindingsCommitReveal.sol` | Assisted |
| Bond and slashing contract | `backend/chain/contracts/AuditorBond.sol` | Assisted |
| Vulnerable target contract | `backend/chain/contracts/VulnerableVault.sol` | Assisted |
| Evaluator role | `backend/chain/contracts/Evaluator.sol` | Assisted |
| Test token | `backend/chain/contracts/MockToken.sol` | Assisted |
| Tests | `backend/chain/test/` | Assisted |
| Auditor agent and scripts | `backend/src/` | Assisted |
| Frontend | `frontend/` | Generated with Claude, then run and tested by me; built on my pre-existing theme template |
| README, security note, build log | `README.md`, `docs/SECURITY.md`, `docs/build-log.md` | Drafted with Claude, reviewed and edited by me |

**Assisted** means Claude helped write, debug or review the code while I directed the work. **Generated** means Claude wrote the first version and I reviewed and tested it.

## What I did myself

I chose the project idea and architecture (bounty escrow, bonding, commit-reveal, evaluator-verified payout), made the design decisions, reviewed and edited the AI output, deployed to Tachi Signet and tested the full flow, including recording the demo.

## Pre-existing work

The frontend theme template was created before the hackathon. Everything else was started during the event, as the commit history shows.
