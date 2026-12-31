import { needsSending } from '../model/editSending.ts';
import { useAgentName } from './agentName.ts';
import type { EditsDomain } from './domains.ts';
import { readyText, sendLabel } from './sendLabel.ts';

interface Props {
  edits: Pick<EditsDomain, 'list' | 'sent' | 'held' | 'send'>;
  /** Show the edits themselves, where there is somewhere to show them. */
  onShow?: () => void;
}

/** The edits waiting to be sent, above the message box. */
export function ReadyEdits({ edits, onShow }: Props) {
  const agent = useAgentName();
  const toSend = needsSending(edits.list, edits.sent, edits.held).length;
  if (!toSend) return null;
  const label = sendLabel(edits.list, edits.sent, edits.held, agent);
  return (
    <div className="ready-edits">
      <button type="button" className="link-btn" disabled={!onShow} onClick={onShow}>
        {readyText(toSend)}
      </button>
      <button type="button" className="claude-allow" aria-label={label} title={label} onClick={edits.send}>
        Send
      </button>
    </div>
  );
}
