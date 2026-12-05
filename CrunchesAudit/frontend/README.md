# CrunchesAudit frontend

A small React app for the CrunchesAudit bounty marketplace on Tachi Signet. It shows every step of the audit flow live from the chain and lets you drive each step with a demo wallet.

## Origins

The scaffold (Vite, Tailwind 4, shadcn-style components, the monochrome theme and JetBrains Mono) is reused from the Qwindow frontend from an earlier hackathon project, so the look matches. The Tachi chain layer, demo wallet, pages and deployment config are new for this project. The full story is in [`docs/build-log.md`](../docs/build-log.md).

## Pages

| Route | What it shows |
|---|---|
| `/` | All bounties with status, reward and bond. Form to post a new bounty. |
| `/bounty/:id` | Status timeline, poster/auditor, commitment hash, the revealed finding, and the next action for the current phase (claim, commit, reveal, evaluate). |
| `/contracts` | The six deployed contracts with explorer links. |
| `/transactions` | The recorded deploy and end-to-end run, linked to signet.tachibtcscan.com. |

Reading needs no wallet. The bounty list and detail pages query the contracts directly through `evmCall`.

## Wallet

Tachi does not expose a MetaMask-style browser wallet. Its EVM transactions are built from VTXO inputs and signed with BIP-340 Schnorr, and the Tachi RPC has no `eth_*` methods. The Taurus extension does not inject a provider into web pages (checked in the browser console), so a standard wallet connection is not possible.

Instead, **Connect demo wallet** takes a Signet test mnemonic, derives a Tachi account (index 0 = poster, 1 = auditor) with `@tachibtc/taurus-wallet-aggregator`, and signs in the page with `@tachibtc/tachi-sdk-ts`. The mnemonic is kept in the tab's `sessionStorage` only and is never sent anywhere. Use Signet test keys only.

Each action mirrors what `backend/src/06-run-agent.ts` does:

- **Post bounty:** mint CRUNCH if needed, approve the escrow, `createBounty`.
- **Claim:** mint and approve the bond, `claim` (locks the bond).
- **Commit:** builds the finding, checks the offline hash against the contract's `hashFinding`, saves the finding and salt in this browser, then `commit`.
- **Reveal:** `reveal` with the saved finding, retrying until it lands in a later block than the commit.
- **Evaluate:** anyone can call `evaluate`; the trusted evaluator checks the finding against the registered bug and pays out or slashes.

## Run locally

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173
```

The dev server proxies `/rpc/*` to `https://rpc-signet.tachibtc.com`, so the browser never makes a cross-origin call.

## Deploy

Host on Vercel, Netlify or Cloudflare Pages with `frontend/` as the project root.

- Build command `npm run build`, output directory `dist`.
- `vercel.json` rewrites `/rpc/*` to the Tachi RPC and falls back to `index.html` for client-side routes. On another host, add the equivalent proxy rule.
- No environment variables are needed: contract addresses come from `src/deployments.json` and ABIs from `src/abi/`, both copied from `backend/` (`deployments/signet.json`, `chain/out/`).

If the contracts are redeployed, copy the new `signet.json`, `txs.json` and ABIs into `src/`.

## Stack

Vite, React 19, React Router, Tailwind CSS 4 with shadcn-style components, JetBrains Mono, `ethers` (ABI encoding), `@tachibtc/tachi-sdk-ts`, `@tachibtc/taurus-wallet-aggregator`, `@noble/curves`.
