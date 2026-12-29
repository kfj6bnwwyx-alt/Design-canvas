import type { ReactNode } from 'react';
import { useAgentName } from './agentName.ts';
import { RightPanelIcon } from './icons.tsx';
import { turnAndFocus } from './panelFocus.ts';
import type { PanelsApi } from './usePanels.ts';
import './Panel.css';

interface Props {
  panels: PanelsApi;
  /** The interface is out of sight, hidden or stepped through. */
  hidden: boolean;
  /** How many yeses Claude is waiting for. */
  waiting: number;
  /** What shares the top left corner. */
  children: ReactNode;
}

/** Over the board: the way to each side panel that isn't showing. */
export function PanelButtons({ panels, hidden, waiting, children }: Props) {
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
      {!hidden && !panels.shown.right && (
        <button
          type="button"
          className="panel-open is-right"
          aria-label="Show panel"
          title="Show panel"
          onClick={() => turnAndFocus(() => panels.showRight(panels.view), '.panel-tabs [aria-selected="true"]')}
        >
          <RightPanelIcon />
        </button>
      )}
    </>
  );
}
