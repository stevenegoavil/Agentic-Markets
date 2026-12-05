# CrunchesAudit contract tests

59 tests run on an in-process Cancun EVM (`@ethereumjs/evm`), using Node's built-in test runner. No Tachi node, wallet or gas is needed to run them.

```
cd prototype/chain
npm install
npm test          # tests only (about 35 s, almost all of it the fuzz test)
npm run check     # compile + deploy-gas measurement + tests
```

Fuzz runs are seeded. To rerun a failing seed or go longer:

```
FUZZ_SEEDS=3 FUZZ_STEPS=300 npm test
```

## Layout

| File | Tests | What it covers |
|---|---|---|
| `helpers.js` | n/a | Shared fixture: deploys and wires all six contracts, funds six actors, helper calls (`post`, `claim`, `commit`, `reveal`, `toRevealed`) and `expectRevert` |
| `MockToken.test.js` | 2 | Mint, transfer, allowance, over-balance and over-allowance reverts |
| `AuditorBond.test.js` | 6 | Escrow-only `lock`/`release`/`slash`, one-time `setEscrow`, exact bond amounts, a bond settles once |
| `FindingsCommitReveal.test.js` | 12 | Auditor-only commit, empty and double commit, same-block reveal, tampered description/salt/severity/target/selector, replay across bounties, deadlines |
| `BountyEscrow.test.js` | 22 | Create/cancel, claim, phase control, resolve, every expiry path, isolation between bounties |
| `Evaluator.test.js` | 9 | Owner-only functions, severity threshold edges, unregistered selectors, wrong-target findings, manual override |
| `VulnerableVault.test.js` | 2 | Normal deposit/withdraw, and the planted bug (anyone can sweep) |
| `fuzz.test.js` | 1 (6 seeds x 110 steps) | Random action sequences with invariants checked after every step |

## Results

Last full run (Windows, Node 24): **59 passed, 0 failed, 35.9 s** (fuzz test 33.0 s).

Fuzz state transitions reached across the 6 seeds:

| Claimed | Committed | Revealed | Paid | Rejected | Expired | Cancelled | EvalTimeout |
|---|---|---|---|---|---|---|---|
| 41 | 34 | 30 | 8 | 19 | 15 | 4 | 1 |

The fuzz test fails if it never reaches Paid, Rejected, Cancelled, Expired or EvalTimeout. A run that never exercises a settlement path proves nothing about it.

### Fuzz invariants (checked after every step)

1. **Token conservation:** all balances always sum to total supply.
2. **Escrow balance** equals the sum of rewards of bounties still in flight (Open to Revealed).
3. **Bond balance** equals the sum of bonds of bounties currently holding one (Claimed to Revealed).
4. **Legal transitions only;** settled bounties never change.
5. **Auditor assignment:** present for every claimed bounty, absent for Open ones, never reassigned.
6. **Payouts are exact,** checked by balance deltas per settlement:
   - Paid: auditor receives reward + bond back.
   - Rejected: poster receives reward + the slashed bond.
   - Cancelled: poster receives the reward.
   - EvalTimeout: poster receives the reward, auditor gets the bond back.
   - Expired: poster receives the reward, plus the bond if one was locked.
7. **Trusted-only entry points** (`onStep`, `resolve`, `bond.lock/release/slash`) never succeed for any other caller.

### Do the tests catch bugs? (mutation check)

Seven bugs were planted one at a time in a scratch copy. Every one made the suite fail:

| Planted bug | Caught |
|---|---|
| Rejected verdict forgets to slash the bond | yes |
| Evaluator timeout slashes the auditor instead of returning the bond | yes |
| Poster can claim their own bounty | yes |
| Reveal allowed in the same block as the commit | yes |
| Severity check off by one (`>` instead of `>=`) | yes |
| Commitment hash no longer binds the auditor address | yes |
| Evaluator ignores which contract the finding names | yes |

This was a one-off manual run, not part of `npm test`.

### Deploy gas (Tachi cap: 1,000,000 per transaction)

| Contract | Gas | % of cap |
|---|---|---|
| MockToken | 348,027 | 34% |
| AuditorBond | 417,252 | 41% |
| FindingsCommitReveal | 531,121 | 53% |
| Evaluator | 461,461 | 46% |
| BountyEscrow | 881,554 | 88% |
| VulnerableVault | 327,026 | 32% |

Per-call gas in the happy path: `createBounty` 212k, `claim` 112k, `commit` 76k, `reveal` 85k, `evaluate` 73k. These come from the in-process EVM and may differ slightly from Tachi's own accounting.

## Problems we ran into

**1. The first `BountyEscrow` could not be deployed.** Tachi caps a transaction at 1,000,000 gas, and deploying costs about 200 gas per byte of runtime code. The first version was 6,822 bytes, roughly 1.4M gas. It compiled and passed, and would still have failed on-chain, costing real sats because a reverted transaction still spends its inputs. Fixes, in order of impact:
- The auditor now calls `FindingsCommitReveal` directly, and it tells the escrow to advance the bounty. This removed the struct and string encoding from the escrow.
- One `window` for every phase instead of three separate windows plus a claim deadline.
- Merged `onCommit` and `onReveal` into a single `onStep`.
- Smaller `info()` view, parameterless custom errors, and a counter that starts at zero.
- viaIR with low optimizer runs, and a simpler `SafeToken`.

Result: 6,822 to 3,825 bytes, 98% to 88% of the cap. The cost is that `SafeToken` no longer supports tokens that return nothing on transfer (e.g. USDT).

**2. No native BTC inside Tachi contracts.** Balances read zero and any call that sends value fails. Bounties and bonds are therefore ERC-20, with a demo `MockToken`.

**3. Error decoding in the test harness.** A revert raised in `BountyEscrow` and bubbled through `FindingsCommitReveal` showed up as a bare `revert`, because the harness only knew the called contract's errors. The harness now decodes custom errors from every compiled contract.

**4. Test mistakes (not contract bugs), found by running them:**
- A commit on an unclaimed bounty reverts with `NotAllowed` (no assigned auditor yet), not `BadStatus`. Both revert; the expectation was wrong.
- An attacker replaying a copied hash with the exact arguments fails with `HashMismatch`, not `NotAllowed`, because the hash binds the auditor address. This is the behavior we want.
- Invariant 5 first said an auditor exists exactly when status is at least Claimed. That is wrong for bounties cancelled or expired while still Open.

**5. The fuzz test was proving less than it looked.** An early run passed its invariants but never reached Revealed or Paid, because the fuzzer revealed with the wrong description and every reveal hit `HashMismatch`. A coverage guard (fail if any settlement state is never reached) caught it. A later version reached Paid but not Rejected. The cause was a fuzzer artifact: its "advance and expire" branches jumped the shared clock three windows ahead and killed every other in-flight bounty before it could be evaluated. Fixed by advancing only to just past the target bounty's deadline and preferring in-flight bounties.

**6. Environment.**
- Node's test runner needs a quoted glob (`"test/*.test.js"`); passing the folder name fails on Node 22.
- Run the npm scripts from `prototype/chain`, not `prototype`. The two folders have separate `package.json` files, and only `chain` defines `test` and `check`.
- `npm audit` reports 4 high-severity warnings, all in dev dependencies. Do not run `npm audit fix --force`; it can change package versions and break the harness.

## Known gaps

- The tests run on `@ethereumjs/evm`, not on Tachi. Real-chain behavior is confirmed only when the contracts are deployed to Signet.
- The fuzz test is randomized, not exhaustive, and uses one target contract and a handful of actors.
- No formal verification or third-party review. The evaluator is a trusted role by design: its owner decides what counts as a real vulnerability.
- Tokens with fees on transfer, rebasing balances or no return value are unsupported.
