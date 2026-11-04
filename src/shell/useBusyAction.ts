import { useState } from 'react';

/** Something the person asked for that can take a while and fail: `busy` while it runs, and `error` if it didn't work. */
export function useBusyAction(fallback = 'Something went wrong') {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Whether it worked. */
  const act = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, act };
}
