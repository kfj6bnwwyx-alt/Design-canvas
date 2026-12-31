import { useState } from 'react';
import type { RefusedCommand as Part, Refused } from '../shared/claude.ts';
import { copyText } from './copyAsk.ts';

/** The canvas's own words. The command under them is the agent's, so it's never said to be a good one. */
const WHY: Record<Refused, string> = {
  packages:
    'Packages are installed by you, not from here. Check this command, run it in your terminal, then ask again:',
  git: 'Branches and git settings are changed by you, not from here. If you want this, check it and run it in your terminal:',
  network: 'Commands from here have no network. If you want this, check it and run it in your terminal:',
};

const SAYS = { idle: 'Copy', copied: 'Copied', failed: 'Select it to copy' };

/** A command nobody was asked about, since a yes couldn't have made it work: here for the person to run themselves. */
export function RefusedCommand({ part, name }: { part: Part; name: string }) {
  const [state, setState] = useState<keyof typeof SAYS>('idle');
  const copy = async () => {
    const ok = await copyText(part.text);
    setState(ok ? 'copied' : 'failed');
    if (ok) setTimeout(() => setState('idle'), 2000);
  };
  return (
    <div className="claude-refused">
      <p>{WHY[part.why]}</p>
      <code>{part.text}</code>
      {part.says && (
        <p className="claude-approval-says">
          {name} says: <q>{part.says}</q>
        </p>
      )}
      <button type="button" title="Copy this command" onClick={copy}>
        <span aria-live="polite">{SAYS[state]}</span>
      </button>
    </div>
  );
}
