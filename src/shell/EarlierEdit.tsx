import type { Edit } from '../shared/edit.ts';
import { useAgentName } from './agentName.ts';
import { CloseIcon } from './icons.tsx';

// Earlier edits can't be verified here: their previews and elements belong to a page load that's gone.
const EARLIER_LABEL: Record<Edit['status'], string> = {
  pending: 'Waiting',
  applied: 'Applied, not checked (sent before this page loaded)',
  verified: 'Verified',
  failed: 'Failed',
};

/** An edit sent before this page loaded: all that can be done with it is to withdraw it. */
export function EarlierEdit({ edit: e, onWithdraw }: { edit: Edit; onWithdraw: (id: string) => void }) {
  const agent = useAgentName();
  return (
    <li>
      <div className="edit-head">
        <code className="edit-earlier-target" title={e.element.selector}>
          {e.element.selector}
        </code>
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
      <p className={`edit-state is-${e.status}`} title={e.reason ?? e.note}>
        {EARLIER_LABEL[e.status]}
      </p>
    </li>
  );
}
