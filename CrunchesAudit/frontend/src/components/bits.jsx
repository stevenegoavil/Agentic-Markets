import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { STATUS, short, contractUrl, txUrl } from '@/lib/chain';

export function StatusBadge({ status }) {
  const label = STATUS[status] ?? '?';
  const variant = status === 5 ? 'default' : status >= 6 ? 'destructive' : 'outline';
  return <Badge variant={variant}>{label}</Badge>;
}

export function Row({ label, value, mono = false }) {
  return (
    <div className="flex justify-between items-start gap-4 py-2 border-b last:border-b-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-xs text-right break-all max-w-[65%] ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  );
}

export const AddrLink = ({ a }) => (
  <a className="underline underline-offset-2" href={contractUrl(a)} target="_blank" rel="noreferrer">{short(a)}</a>
);
export const TxLink = ({ h, children }) => (
  <a className="underline underline-offset-2" href={txUrl(h)} target="_blank" rel="noreferrer">{children ?? `${h.slice(0, 10)}…`}</a>
);

export function ErrorCard({ children }) {
  return (
    <Card className="mb-6"><CardContent><p className="text-xs text-destructive break-words">{children}</p></CardContent></Card>
  );
}

export function RunLog({ runner }) {
  if (!runner.lines.length && !runner.error && !runner.busy) return null;
  return (
    <div className="mt-4 text-xs font-mono space-y-1">
      {runner.lines.map((l, i) => (
        <div key={i} className="text-muted-foreground">
          {l.text} {l.hash && <TxLink h={l.hash} />}
        </div>
      ))}
      {runner.busy && <div className="text-muted-foreground">working…</div>}
      {runner.error && <div className="text-destructive break-words">{runner.error}</div>}
    </div>
  );
}

export const BackLink = () => (
  <Link to="/" className="text-xs text-muted-foreground underline underline-offset-2">← all bounties</Link>
);
