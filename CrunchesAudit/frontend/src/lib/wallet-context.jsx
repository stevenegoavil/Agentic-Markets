import { createContext, useContext, useState, useCallback } from 'react';
import { accountFromMnemonic } from '@/lib/wallet';

const Ctx = createContext(null);
const KEY = 'crunches.demo.mnemonic';
const IDX = 'crunches.demo.index';

function restore() {
  try {
    const m = sessionStorage.getItem(KEY);
    if (!m) return null;
    return accountFromMnemonic(m, Number(sessionStorage.getItem(IDX) || 0));
  } catch { return null; }
}

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(restore);
  const connect = useCallback((mnemonic, index) => {
    const a = accountFromMnemonic(mnemonic, index);
    try { sessionStorage.setItem(KEY, mnemonic.trim()); sessionStorage.setItem(IDX, String(index)); } catch { /* ignore */ }
    setAccount(a);
    return a;
  }, []);
  const disconnect = useCallback(() => {
    try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(IDX); } catch { /* ignore */ }
    setAccount(null);
  }, []);
  return <Ctx.Provider value={{ account, connect, disconnect }}>{children}</Ctx.Provider>;
}

export const useWallet = () => useContext(Ctx);
