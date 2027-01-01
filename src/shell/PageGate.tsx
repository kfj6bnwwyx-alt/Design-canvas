import { type ReactNode, useEffect, useState } from 'react';
import './ErrorBoundary.css';
import { askForKey } from './pageKey.ts';

const NO_ANSWER = 'The canvas isn’t answering. Trying again.';
const AGAIN_MS = 2000;

/** Ending a run needs no key (server/routes/keyless.ts). */
const stop = () =>
  void fetch('/__canvas/api/claude/stop', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }).catch(() => {});

/**
 * Opens the canvas once this browser has the key everything in it is read with (pageKey.ts). Until then there is no
 * board here at all, rather than an empty one that could be saved over the project's.
 */
export function PageGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  /** Why it isn't open: the canvas's reason, or `null` when it gave none. Nothing until it's been asked. */
  const [shut, setShut] = useState<{ why: string | null }>();
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const { key, why } = await askForKey();
      if (!current) return;
      if (key !== null) return setOpen(true);
      setShut({ why });
      timer = setTimeout(() => void ask(), AGAIN_MS);
    };
    void ask();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, []);
  if (open) return children;
  if (!shut) return null;
  return (
    <main className="crash">
      <h1>{shut.why === null ? 'No answer from the canvas' : 'The canvas isn’t open here yet'}</h1>
      <p role="status">{shut.why ?? NO_ANSWER}</p>
      {shut.why !== null && (
        <button type="button" className="text-btn" onClick={stop}>
          Stop
        </button>
      )}
    </main>
  );
}
