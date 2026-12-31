import { holdLabel } from '../model/staleEdits.ts';
import { type TakenBackNote, takenBackText } from '../model/takenBack.ts';
import type { Edit } from '../shared/edit.ts';
import type { EditHold } from '../shared/editHolds.ts';
import { useAgentName } from './agentName.ts';
import { editName } from './EditRow.tsx';
import { CloseIcon } from './icons.tsx';
import { StaleNotice } from './StaleNotice.tsx';

// Earlier edits can't be verified here: their previews and elements belong to a page load that's gone.
const EARLIER_LABEL: Record<Edit['status'], string> = {
  pending: 'Waiting',
  applied: 'Applied, not checked (sent before this page loaded)',
  verified: 'Verified',
  failed: 'Failed',
};

/** An edit sent before this page loaded: all that can be done with it is to withdraw it. */
interface Props {
  edit: Edit;
  /** Who has it, while it waits. */
  hold?: EditHold;
  stale: boolean;
  /** Undone on the board after Claude took it. */
  takenBack?: TakenBackNote;
  now: number;
  onResend: (id: string) => void;
  onWithdraw: (id: string) => void;
}

export function EarlierEdit({ edit: e, hold, takenBack, stale, now, onResend, onWithdraw }: Props) {
  const agent = useAgentName();
  return (
    <li>
      <div className="edit-head">
        <span className="edit-earlier-target" title={e.token ? editName(e) : e.element.selector}>
          {editName(e)}
        </span>
        <button
          type="button"
          className="icon"
          onClick={() => onWithdraw(e.id)}
          title={`Withdraw: ${agent} won't apply it`}
          aria-label="Withdraw edit"
        >
          <CloseIcon />
        </button>
      </div>
      {takenBack && <p className="edit-taken-back">{takenBackText(takenBack, agent, true)}</p>}
      {stale && <StaleNotice edit={e} now={now} onResend={onResend} onWithdraw={onWithdraw} />}
      <p className={`edit-state is-${e.status}`} title={e.reason ?? e.note}>
        {e.status === 'pending' && hold ? holdLabel(hold, agent) : EARLIER_LABEL[e.status]}
      </p>
    </li>
  );
}
