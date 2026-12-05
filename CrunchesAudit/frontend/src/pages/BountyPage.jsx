import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { id as sel } from 'ethers';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge, Row, AddrLink, ErrorCard, RunLog, BackLink } from '@/components/bits';
import {
  loadBounty, view, deployments, fmt, short, FLOW, STATUS,
  buildFinding, commitHashOffline,
} from '@/lib/chain';
import { callContract } from '@/lib/wallet';
import { useWallet } from '@/lib/wallet-context';
import { useRunner } from '@/lib/use-runner';

const MAXU = 2n ** 255n;
const ZERO = '0x0000000000000000000000000000000000000000';
const SAME_BLOCK = sel('SameBlockReveal()').slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const saveKey = (id) => `crunches.finding.${id}`;
const eq = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();

function Timeline({ status }) {
  const terminal = status >= 6;
  const at = status === 5 ? 4 : status - 1;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mb-4">
      {FLOW.map((s, i) => (
        <span key={s} className={i <= at && !terminal ? 'text-foreground' : 'text-muted-foreground'}>
          {i <= at && !terminal ? '●' : '○'} {s}
        </span>
      ))}
      {terminal && <span className="text-destructive">● {STATUS[status]}</span>}
    </div>
  );
}

async function ensureTokens(account, need, spenders, log) {
  const bal = await view('MockToken', 'balanceOf', [account.evm]);
  if (bal < need) await callContract(account, 'MockToken', 'mint', [account.evm, need - bal], log);
  for (const sp of spenders) {
    const al = await view('MockToken', 'allowance', [account.evm, deployments[sp]]);
    if (al < need) await callContract(account, 'MockToken', 'approve', [deployments[sp], MAXU], log);
  }
}

function Actions({ b, reload }) {
  const { account } = useWallet();
  const runner = useRunner(reload);
  const [sig, setSig] = useState('emergencySweep(address)');
  const [severity, setSeverity] = useState('4');
  const [desc, setDesc] = useState('emergencySweep(address) moves tokens with no access check on msg.sender');
  const [pasted, setPasted] = useState('');

  const isAuditor = account && eq(account.evm, b.auditor);
  const isPoster = account && eq(account.evm, b.poster);

  const claim = () => runner.run(async (log) => {
    await ensureTokens(account, b.bondAmount, ['BountyEscrow', 'AuditorBond'], log);
    await callContract(account, 'BountyEscrow', 'claim', [b.id], log);
  });

  const commit = () => runner.run(async (log) => {
    const f = buildFinding({ target: b.target, signature: sig, severity, description: desc });
    const offline = commitHashOffline({ bountyId: BigInt(b.id), auditor: account.evm, finding: f.finding, salt: f.salt });
    const onchain = await view('FindingsCommitReveal', 'hashFinding', [b.id, account.evm, f.finding, f.salt], account.evm);
    if (offline.toLowerCase() !== String(onchain).toLowerCase()) throw new Error(`hash mismatch ${offline} vs ${onchain}`);
    localStorage.setItem(saveKey(b.id), JSON.stringify(f));
    log('finding saved in this browser (needed for the reveal)');
    await callContract(account, 'FindingsCommitReveal', 'commit', [b.id, offline], log);
  });

  const reveal = () => runner.run(async (log) => {
    let f;
    try { f = JSON.parse(pasted || localStorage.getItem(saveKey(b.id))); } catch { f = null; }
    if (!f) throw new Error('No saved finding in this browser. Paste the finding JSON (finding, description, salt) below.');
    for (let i = 0; ; i++) {
      try {
        await callContract(account, 'FindingsCommitReveal', 'reveal', [b.id, f.finding, f.description, f.salt], log);
        break;
      } catch (e) {
        if (!String(e.message).includes(SAME_BLOCK) || i > 40) throw e;
        log('reveal must land in a later block than the commit, retrying');
        await sleep(5000);
      }
    }
  });

  const evaluate = () => runner.run(async (log) => {
    await callContract(account, 'Evaluator', 'evaluate', [b.id], log);
  });

  const input = 'w-full text-xs px-3 py-2 border font-mono bg-background';
  const needWallet = !account && <p className="text-xs text-muted-foreground">Connect a demo wallet to act on this bounty.</p>;

  let body = <p className="text-xs text-muted-foreground">No action is available in this state.</p>;
  if (b.status === 1) {
    body = needWallet || (
      isPoster
        ? <p className="text-xs text-muted-foreground">You posted this bounty. The escrow refuses self-audits, so connect a different account (index 1) to claim it.</p>
        : <Button variant="outline" onClick={claim} disabled={runner.busy}>Bond {fmt(b.bondAmount)} CRUNCH and claim</Button>
    );
  } else if (b.status === 2) {
    body = needWallet || (!isAuditor
      ? <p className="text-xs text-muted-foreground">Only the claiming auditor ({short(b.auditor)}) can commit.</p>
      : (
        <div className="space-y-2">
          <label className="block text-xs text-muted-foreground">Vulnerable function signature
            <input className={input} value={sig} onChange={(e) => setSig(e.target.value)} />
          </label>
          <label className="block text-xs text-muted-foreground">Severity (1–5)
            <input className={input} value={severity} onChange={(e) => setSeverity(e.target.value)} />
          </label>
          <label className="block text-xs text-muted-foreground">Description
            <textarea rows={2} className={input} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
          <Button variant="outline" onClick={commit} disabled={runner.busy}>Commit hash of findings</Button>
        </div>
      ));
  } else if (b.status === 3) {
    body = needWallet || (!isAuditor
      ? <p className="text-xs text-muted-foreground">Waiting for the auditor ({short(b.auditor)}) to reveal.</p>
      : (
        <div className="space-y-2">
          <textarea rows={2} className={input} value={pasted} onChange={(e) => setPasted(e.target.value)}
            placeholder="optional: paste finding JSON if it was not saved in this browser" />
          <Button variant="outline" onClick={reveal} disabled={runner.busy}>Reveal findings</Button>
        </div>
      ));
  } else if (b.status === 4) {
    body = needWallet || <Button variant="outline" onClick={evaluate} disabled={runner.busy}>Evaluate and pay out</Button>;
  } else if (b.status === 5) {
    body = <p className="text-xs">Finding verified. The reward was paid to the auditor and the bond returned.</p>;
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Next step</CardTitle>
        <CardDescription>Each action runs the contract calls for that phase, signed in this browser.</CardDescription>
      </CardHeader>
      <CardContent>
        {body}
        <RunLog runner={runner} />
      </CardContent>
    </Card>
  );
}

export default function BountyPage() {
  const { id } = useParams();
  const [b, setB] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try { setError(null); setB(await loadBounty(BigInt(id))); }
    catch (e) { setError(e.message || String(e)); }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div>
      <BackLink />
      {error && <div className="mt-4"><ErrorCard>{error}</ErrorCard></div>}
      {!b && !error && <p className="text-sm text-muted-foreground mt-4">Loading live data…</p>}
      {b && (
        <>
          <Card className="mt-4">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Bounty #{b.id}</CardTitle>
                <StatusBadge status={b.status} />
              </div>
              <CardDescription>
                {fmt(b.reward)} CRUNCH reward, {fmt(b.bondAmount)} CRUNCH auditor bond.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Timeline status={b.status} />
              <Row label="Target contract" value={<AddrLink a={b.target} />} mono />
              <Row label="Poster" value={b.poster} mono />
              <Row label="Auditor" value={b.auditor === ZERO ? 'not claimed' : b.auditor} mono />
              <Row label="Phase deadline" value={b.deadline ? new Date(b.deadline * 1000).toLocaleString() : '—'} />
              {b.commit && <Row label="Commitment hash" value={b.commit.hash} mono />}
              {b.commit && <Row label="Committed at block" value={b.commit.block} mono />}
            </CardContent>
          </Card>

          {b.finding && (
            <Card className="mt-6">
              <CardHeader>
                <CardTitle>Revealed finding</CardTitle>
                <CardDescription>On-chain after the reveal; the evaluator checks it against the registered bug.</CardDescription>
              </CardHeader>
              <CardContent>
                <Row label="Target" value={<AddrLink a={b.finding.target} />} mono />
                <Row label="Function selector" value={b.finding.selector} mono />
                <Row label="Severity" value={b.finding.severity} />
                <Row label="Description hash" value={b.finding.descriptionHash} mono />
              </CardContent>
            </Card>
          )}

          <Actions b={b} reload={load} />
        </>
      )}
    </div>
  );
}
