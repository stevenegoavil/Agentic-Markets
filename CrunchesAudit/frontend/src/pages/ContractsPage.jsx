import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Row, AddrLink } from '@/components/bits';
import { deployments } from '@/lib/chain';

const ROLE = {
  MockToken: 'Demo ERC-20 (CRUNCH) for rewards and bonds',
  AuditorBond: 'Locks the auditor stake; releases it or slashes it to the poster',
  FindingsCommitReveal: 'Hash commit first, reveal later; the hash binds chain, bounty and auditor',
  Evaluator: 'Trusted verdict role: checks a finding against a registered bug',
  BountyEscrow: 'Holds the reward and drives the bounty lifecycle',
  VulnerableVault: 'Intentionally broken target: emergencySweep has no access check',
};

export default function ContractsPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Deployed contracts</CardTitle>
        <CardDescription>All six are live on Tachi Signet. Addresses link to the explorer.</CardDescription>
      </CardHeader>
      <CardContent>
        {Object.entries(deployments).map(([name, addr]) => (
          <div key={name} className="py-2.5 border-b last:border-b-0">
            <Row label={name} value={<AddrLink a={addr} />} mono />
            <p className="text-xs text-muted-foreground -mt-1 pb-1">{ROLE[name]}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
