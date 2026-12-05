import { useState } from 'react';
import { useWallet } from '@/lib/wallet-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { short } from '@/lib/chain';

export default function WalletBar() {
  const { account, connect, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [mnemonic, setMnemonic] = useState('');
  const [index, setIndex] = useState(0);
  const [err, setErr] = useState(null);

  if (account) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="font-mono">{short(account.evm)}</span>
        <span className="text-muted-foreground">acct {account.index}</span>
        <Button variant="outline" size="sm" onClick={disconnect}>Disconnect</Button>
      </div>
    );
  }

  const submit = (e) => {
    e.preventDefault();
    try { setErr(null); connect(mnemonic, Number(index)); setOpen(false); setMnemonic(''); }
    catch (x) { setErr(x.message || String(x)); }
  };

  return (
    <div className="relative">
      <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>Connect demo wallet</Button>
      {open && (
        <Card className="absolute right-0 top-10 w-96 z-10">
          <CardHeader>
            <CardTitle>Demo wallet</CardTitle>
            <CardDescription>
              Tachi has no browser-wallet connection, so this signs in the page with the Tachi SDK. Use a Signet
              test mnemonic only. It stays in this tab (sessionStorage) and is never sent anywhere.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-2">
              <textarea
                value={mnemonic}
                onChange={(e) => setMnemonic(e.target.value)}
                placeholder="test mnemonic"
                rows={3}
                className="w-full text-xs px-3 py-2 border font-mono bg-background"
              />
              <label className="text-xs text-muted-foreground flex items-center gap-2">
                Account index
                <input type="number" min="0" value={index} onChange={(e) => setIndex(e.target.value)} className="w-16 text-xs px-2 py-1 border font-mono bg-background" />
                <span>(0 = poster, 1 = auditor)</span>
              </label>
              {err && <p className="text-xs text-destructive">{err}</p>}
              <Button type="submit" variant="outline" size="sm">Connect</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
