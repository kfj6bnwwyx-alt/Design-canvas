import { useState } from 'react';
import type { RefusedCommand as Part, Refused } from '../shared/claude.ts';
import { copyText } from './copyAsk.ts';

const NOT_FROM_HERE = "This can't run from here. If you want it, run it yourself after reading it.";

/** The canvas's own words over a command it made again itself, the only kind it offers to copy. */
const TO_COPY: Record<Refused, string> = {
  packages: 'Packages are installed by you, not from here. Run this in your terminal, then ask again.',
  git: 'Branches are switched by you, not from here. If you want this, run it in your terminal.',
  network: NOT_FROM_HERE,
};

const SAYS = { idle: 'Copy', copied: 'Copied', failed: 'Select it to copy' };

function Copy({ text }: { text: string }) {
  const [state, setState] = useState<keyof typeof SAYS>('idle');
  const copy = async () => {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    if (ok) setTimeout(() => setState('idle'), 2000);
  };
  return (
    <button type="button" title="Copy this command" onClick={copy}>
      <span aria-live="polite">{SAYS[state]}</span>
    </button>
  );
}

/** A command nobody was asked about, for the person to run themselves: to copy where it's plain, else only to read. */
export function RefusedCommand({ part, name }: { part: Part; name: string }) {
  return (
    <div className="claude-refused">
      <p>{part.copy ? TO_COPY[part.why] : NOT_FROM_HERE}</p>
      {part.in && (
        <p>
          It's for the folder <code>{part.in}</code>
        </p>
      )}
      {!part.copy && <p>{name} asked for:</p>}
      <code>{part.text}</code>
      {part.cut && <p>There is more of it than is shown here.</p>}
      {part.copy && part.why === 'packages' && <p>Check the package's name before you run it.</p>}
      {part.says && (
        <p className="claude-approval-says">
          {name} says: <q>{part.says}</q>
        </p>
      )}
      {part.copy && <Copy text={part.text} />}
    </div>
  );
}
