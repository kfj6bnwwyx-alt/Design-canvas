import type { ReactNode } from 'react';
import { useAgentName } from './agentName.ts';
import { commentsLabel, countShown } from './commentsList.ts';
import { CommentIcon, RightPanelIcon } from './icons.tsx';
import { turnAndFocus } from './panelFocus.ts';
import type { RightView } from './panels.ts';
import type { PanelsApi } from './usePanels.ts';
import './Panel.css';

interface Props {
  panels: PanelsApi;
  /** The interface is out of sight, hidden or stepped through. */
  hidden: boolean;
  /** How many yeses Claude is waiting for. */
  waiting: number;
  /** How many threads are still open. */
  openThreads: number;
  /** What shares the top left corner. */
  children: ReactNode;
}

/** The top right corner while the right panel is closed: the threads, and the way back to it. */
function RightCorner({ panels, openThreads }: Pick<Props, 'panels' | 'openThreads'>) {
  const open = (view: RightView) =>
    turnAndFocus(() => panels.reopenRight(view), '.panel-tabs [aria-selected="true"]', '.panel-tabs [role="tab"]');
  return (
    <div className="board-corner is-right">
      <button
        type="button"
        className="panel-open panel-comments"
        aria-label={commentsLabel(openThreads)}
        title="Comments"
        onClick={() => open('comments')}
      >
        <CommentIcon />
        {openThreads > 0 && <span className="count">{countShown(openThreads)}</span>}
      </button>
      <button
        type="button"
        className="panel-open is-right"
        aria-label="Show panel"
        title="Show panel"
        onClick={() => open(panels.view)}
      >
        <RightPanelIcon />
      </button>
    </div>
  );
}

/** Over the board: the way to each side panel that isn't showing, and to the threads in a closed one. */
export function PanelButtons({ panels, hidden, waiting, openThreads, children }: Props) {
  const agent = useAgentName();
  return (
    <>
      <div className="board-corner">
        {!hidden && !panels.shown.claude && (
          <button
            type="button"
            className="panel-open is-claude"
            onClick={() => turnAndFocus(panels.openClaude, '.claude-compose textarea', '.claude-side .claude-close')}
          >
            {agent}
            {waiting > 0 && <span className="count">{waiting}</span>}
          </button>
        )}
        {children}
      </div>
      {!hidden && !panels.shown.right && <RightCorner panels={panels} openThreads={openThreads} />}
    </>
  );
}
