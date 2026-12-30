import type { ComponentProps } from 'react';
import { ActivityButton, ActivityList } from './ActivityList.tsx';
import { useAgentName } from './agentName.ts';
import { ClaudePanel } from './ClaudePanel.tsx';
import type { BoardDomain, ClaudeDomain, EditsDomain } from './domains.ts';
import { Grabber } from './Grabber.tsx';
import { LeftPanelIcon } from './icons.tsx';
import { PartBoundary } from './PartBoundary.tsx';
import { turnAndFocus } from './panelFocus.ts';
import { ReadyEdits } from './ReadyEdits.tsx';
import { RunPicker } from './RunPicker.tsx';
import type { PanelsApi } from './usePanels.ts';
import { useShownActivity } from './useShownActivity.ts';
import './Claude.css';

interface Props {
  shown: boolean;
  /** The interface is out of sight, so only a yes waiting brought this up: closing or turning to edits shows nothing. */
  alone: boolean;
  panels: PanelsApi;
  claude: ClaudeDomain;
  edits: ComponentProps<typeof ReadyEdits>['edits'] & Pick<EditsDomain, 'list'>;
  board: Pick<BoardDomain, 'activityView' | 'activityFailed'>;
  /** The active screen's page, for Activity's "This page". */
  page: string;
}

function claudeProps({ runs, sayings, target, ask }: ClaudeDomain): ComponentProps<typeof ClaudePanel> {
  return {
    unavailable: runs.unavailable,
    turns: runs.turns,
    approvals: runs.approvals,
    error: runs.error,
    notice: runs.notice,
    agent: runs.agent,
    agents: runs.agents,
    working: runs.working,
    sayings,
    target,
    onAsk: ask,
    onApprove: runs.approve,
    onAnswer: runs.answer,
    onStop: runs.stop,
    onReword: runs.reword,
    onUnqueue: runs.unqueue,
    onClear: runs.clear,
  };
}

/** Which agent, model and effort, where there's a choice. An agent that can't run keeps it, to switch back with. */
function Picker({ runs }: Pick<ClaudeDomain, 'runs'>) {
  const name = useAgentName();
  const several = runs.agents.length > 1;
  if (!several && (runs.unavailable || runs.agent !== 'claude')) return null;
  return (
    <RunPicker agent={{ id: runs.agent, name }} agents={runs.agents} working={runs.working} onChoose={runs.choose} />
  );
}

/** Claude's panel, on the left. It stays mounted while closed, so what's typed and the place in the log are kept. */
export function ClaudeSide({ shown, alone, panels, claude, edits, board, page }: Props) {
  const name = useAgentName();
  const activity = board.activityView;
  const { approvals, turns, error, errorSaid, unavailable } = claude.runs;
  const failed = turns.filter((t) => t.error).map((t) => t.id);
  const said = errorSaid ?? error;
  useShownActivity(activity, { shown, waiting: approvals.length, error: said, failed, unavailable });
  const waiting = (
    <PartBoundary name="The edits waiting" resetKey={edits.list}>
      <ReadyEdits edits={edits} onShow={alone ? undefined : () => panels.showRight('controls')} />
    </PartBoundary>
  );
  return (
    <aside className="claude-side" aria-label={name} hidden={!shown}>
      <Grabber kind="claude" label={`Resize ${name}'s panel`} />
      <header className="claude-head">
        <h2>{name}</h2>
        {/* Out of sight it goes altogether: its open menu would go on taking Esc. */}
        {shown && <Picker runs={claude.runs} />}
        <ActivityButton view={activity} name={name} waiting={approvals.length > 0} />
        <button
          type="button"
          className="icon claude-close"
          aria-label="Close"
          title="Close"
          disabled={alone}
          onClick={() => turnAndFocus(panels.closeClaude, '.panel-open.is-claude')}
        >
          <LeftPanelIcon />
        </button>
      </header>
      {/* Each of its own: the header's Close stays, and what's typed stays when Activity or the edits' row fail. */}
      <PartBoundary
        name="The conversation"
        resetKey={turns}
        // The Send for what's waiting stays: Controls has none while this panel shows.
        wrap={(words) => (
          <>
            {words}
            {waiting}
          </>
        )}
      >
        <ClaudePanel
          {...claudeProps(claude)}
          over={
            activity.open && (
              <PartBoundary name="Activity">
                <ActivityList view={activity} failed={board.activityFailed} page={page} />
              </PartBoundary>
            )
          }
          beforeMessage={waiting}
        />
      </PartBoundary>
    </aside>
  );
}
