import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Row, TxLink } from '@/components/bits';
import { txs } from '@/lib/chain';

export default function TransactionsPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Signet transactions</CardTitle>
        <CardDescription>The recorded deploy and the full post → claim → commit → reveal → evaluate → payout run.</CardDescription>
      </CardHeader>
      <CardContent>
        {Object.entries(txs).map(([label, hash]) => (
          <Row key={label} label={label} value={<TxLink h={hash} />} mono />
        ))}
      </CardContent>
    </Card>
  );
}
