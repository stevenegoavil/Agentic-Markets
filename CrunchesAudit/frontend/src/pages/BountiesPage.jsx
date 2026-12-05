import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { parseUnits } from 'ethers';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge, ErrorCard, RunLog } from '@/components/bits';
import { loadAllBounties, view, deployments, fmt, short } from '@/lib/chain';
import { callContract } from '@/lib/wallet';
import { useWallet } from '@/lib/wallet-context';
import { useRunner } from '@/lib/use-runner';

const MAXU = 2n ** 255n;

function PostBounty({ onPosted }) {
  const { account } = useWallet();
  const [target, setTarget] = useState(deployments.VulnerableVault);
  const [reward, setReward] = useState('100');
  const [bond, setBond] = useState('20');
  const [win, setWin] = useState('3600');
  const runner = useRunner(onPosted);

  const submit = (e) => {
    e.preventDefault();
    runner.run(async (log) => {
      const r = parseUnits(reward, 18);
      const bal = await view('MockToken', 'balanceOf', [account.evm]);
      if (bal < r) await callContract(account, 'MockToken', 'mint', [account.evm, r - bal], log);
      const allowance = await view('MockToken', 'allowance', [account.evm, deployments.BountyEscrow]);
      if (allowance < r) await callContract(account, 'MockToken', 'approve', [deployments.BountyEscrow, MAXU], log);
      await callContract(account, 'BountyEscrow', 'createBounty', [target, r, parseUnits(bond, 18), BigInt(win)], log);
    });
  };

  const input = 'w-full text-xs px-3 py-2 border font-mono bg-background';
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Post a bounty</CardTitle>
        <CardDescription>
          Locks the reward in escrow and opens the job. Needs a connected demo wallet. CRUNCH is a demo token with an open mint.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-xs text-muted-foreground">Target contract
            <input className={input} value={target} onChange={(e) => setTarget(e.target.value)} />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className="block text-xs text-muted-foreground">Reward (CRUNCH)
              <input className={input} value={reward} onChange={(e) => setReward(e.target.value)} />
            </label>
            <label className="block text-xs text-muted-foreground">Auditor bond
              <input className={input} value={bond} onChange={(e) => setBond(e.target.value)} />
            </label>
            <label className="block text-xs text-muted-foreground">Window (s)
              <input className={input} value={win} onChange={(e) => setWin(e.target.value)} />
            </label>
          </div>
          <Button type="submit" variant="outline" disabled={!account || runner.busy}>
            {account ? 'Post bounty' : 'Connect a wallet to post'}
          </Button>
        </form>
        <RunLog runner={runner} />
      </CardContent>
    </Card>
  );
}

export default function BountiesPage() {
  const [bounties, setBounties] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try { setError(null); setBounties(await loadAllBounties()); }
    catch (e) { setError(e.message || String(e)); }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div>
      <p className="text-sm leading-relaxed mb-6">
        Projects lock a bounty in escrow. An auditor agent bonds to take the job, commits a hash of its findings,
        then reveals them. A verified finding pays the reward; an invalid one slashes the bond.
      </p>
      {error && <ErrorCard>{error}</ErrorCard>}
      {!bounties && !error && <p className="text-sm text-muted-foreground">Loading live data…</p>}
      {bounties?.length === 0 && <p className="text-sm text-muted-foreground">No bounties yet.</p>}
      {bounties?.map((b) => (
        <Link key={b.id} to={`/bounty/${b.id}`} className="block mb-3">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Bounty #{b.id}</CardTitle>
                <StatusBadge status={b.status} />
              </div>
              <CardDescription>
                {fmt(b.reward)} CRUNCH reward · {fmt(b.bondAmount)} bond · target {short(b.target)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground font-mono">poster {short(b.poster)}{b.auditor !== '0x0000000000000000000000000000000000000000' && ` · auditor ${short(b.auditor)}`}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
      <PostBounty onPosted={load} />
    </div>
  );
}
