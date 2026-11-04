import { BoardArea } from './BoardArea.tsx';
import { Panel } from './Panel.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { useShell } from './useShell.ts';

/** The whole shell: the canvas with its controls floating over it, and the panel beside it. */
export function App() {
  const { ready, uiHidden, tidying, help, closeHelp, board, panel } = useShell();
  if (!ready) return <div className="app" />;
  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}${tidying ? ' is-tidying' : ''}`}>
      <BoardArea {...board} ready={ready} />
      {!uiHidden && <Panel {...panel} ready={ready} />}
      {help && <ShortcutsHelp onClose={closeHelp} />}
    </div>
  );
}
