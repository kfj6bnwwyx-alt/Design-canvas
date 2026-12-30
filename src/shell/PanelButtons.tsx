import type { ReactNode } from 'react';
import { useAgentName } from './agentName.ts';
import { CommentIcon, RightPanelIcon } from './icons.tsx';
import { turnAndFocus } from './panelFocus.ts';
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

/** The top right corner: the threads, and the way to the right panel while it isn't showing. */
function RightCorner({ panels, openThreads }: Pick<Props, 'panels' | 'openThreads'>) {
  const shows = panels.shown.right && panels.view === 'comments';
  return (
    <div className="board-corner is-right">
      <button
        type="button"
        className="panel-open panel-comments"
        aria-label={openThreads > 0 ? `Comments, ${openThreads} open` : 'Comments'}
        aria-pressed={shows}
        title="Comments"
        onClick={() => turnAndFocus(panels.toggleComments, '.panel-comments')}
      >
        <CommentIcon />
        {openThreads > 0 && <span className="count">{openThreads}</span>}
      </button>
      {!panels.shown.right && (
        <button
          type="button"
          className="panel-open is-right"
          aria-label="Show panel"
          title="Show panel"
          onClick={() =>
            turnAndFocus(
              () => panels.showRight(panels.view),
              '.panel-tabs [aria-selected="true"]',
              '.panel-tabs [role="tab"]',
            )
          }
        >
          <RightPanelIcon />
        </button>
      )}
    </div>
  );
}

/** Over the board: the threads, and the way to each side panel that isn't showing. */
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
      {!hidden && <RightCorner panels={panels} openThreads={openThreads} />}
    </>
  );
}
