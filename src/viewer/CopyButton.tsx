import { useEffect, useRef, useState } from 'react';

interface Props {
  text: string;
  /** What's being copied, for its accessible name: `Copy the selector`. */
  what: string;
  /** Bumped to copy as if clicked (⇧C for the name). */
  signal?: number;
  className?: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * A value that copies on click, as the shell's copyable name does: "Copied" only once the clipboard took it, and if it
 * won't, the value becomes text to select and copy by hand.
 */
export function CopyButton({ text, what, signal = 0, className = '' }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef(0);
  const copy = async () => {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setState('idle'), 1500);
  };

  const first = useRef(signal);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when the shortcut bumps the signal
  useEffect(() => {
    if (signal !== first.current) copy();
  }, [signal]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (state === 'failed') {
    return (
      <div className={`viewer-copy is-failed ${className}`}>
        <input readOnly value={text} aria-label={what} onFocus={(e) => e.currentTarget.select()} />
        <span>Couldn’t copy: select it and copy it yourself.</span>
      </div>
    );
  }
  return (
    <button type="button" className={`viewer-copy ${className}`} onClick={copy} aria-label={`Copy ${what}: ${text}`}>
      <span className="viewer-copy-text">{text}</span>
      <span className="viewer-copy-hint" aria-live="polite">
        {state === 'copied' ? 'Copied' : 'Copy'}
      </span>
    </button>
  );
}
