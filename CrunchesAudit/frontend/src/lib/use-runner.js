import { useState, useCallback } from 'react';

// Runs a multi-step on-chain action and keeps a log of steps and tx hashes.
export function useRunner(onDone) {
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState([]);
  const [error, setError] = useState(null);

  const run = useCallback(async (fn) => {
    setBusy(true); setError(null); setLines([]);
    const log = (text, hash) => setLines((l) => [...l, { text, hash }]);
    try {
      await fn(log);
      onDone?.();
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  }, [onDone]);

  return { busy, lines, error, run };
}
