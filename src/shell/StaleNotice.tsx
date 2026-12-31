import { waitedFor } from '../model/staleEdits.ts';
import type { Edit } from '../shared/edit.ts';
import { useAgentName } from './agentName.ts';

interface Props {
  edit: Edit;
  now: number;
  onResend: (id: string) => void;
  onWithdraw: (id: string) => void;
}

/** An edit that has waited too long for the agent: says so, with a way to send it again or take it back. */
export function StaleNotice({ edit, now, onResend, onWithdraw }: Props) {
  const agent = useAgentName();
  return (
    <p className="edit-stale" role="status">
      {agent} hasn’t picked this up in {waitedFor(edit, now)}.{' '}
      <button type="button" className="link-btn" onClick={() => onResend(edit.id)}>
        Send again
      </button>{' '}
      <button type="button" className="link-btn" onClick={() => onWithdraw(edit.id)}>
        Withdraw
      </button>
    </p>
  );
}
