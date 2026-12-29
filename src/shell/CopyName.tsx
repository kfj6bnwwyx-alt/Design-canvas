import { useEffect, useRef, useState } from 'react';
import { useAgentName } from './agentName.ts';
import { type CopyAsk, copyText, takeAsk } from './copyAsk.ts';

interface Props {
  name: string;
  /** Set by the ⇧C shortcut and the menu's Copy name: copy as if clicked. */
  signal: CopyAsk | null;
}

/**
 * The selection's readable name, which copies on click, Enter or Space (or
 * ⇧C): paste it into Claude to point at this thing. "Copied" shows only after
 * the clipboard accepted it; if it can't, the name becomes selectable text.
 */
export function CopyName({ name, signal }: Props) {
  const agent = useAgentName();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef(0);

  const copy = async () => {
    const ok = await copyText(name);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setState('idle'), 1500);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only as a copy is asked for
  useEffect(() => {
    if (takeAsk(signal)) copy();
  }, [signal]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (state === 'failed') {
    return (
      <div className="copy-name is-failed">
        <input
          readOnly
          value={name}
          aria-label="Name to copy"
          // biome-ignore lint/a11y/noAutofocus: focus lands on the text to copy after the clipboard refused it
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
        />
        <span>Couldn’t copy: select and copy it yourself.</span>
      </div>
    );
  }
  return (
    <button type="button" className="copy-name" onClick={copy} title={`Copy this name, then paste it to ${agent}  ⇧C`}>
      <span className="copy-name-text">{name}</span>
      <span className="copy-name-hint" aria-live="polite">
        {state === 'copied' ? 'Copied' : 'Copy'}
      </span>
    </button>
  );
}
