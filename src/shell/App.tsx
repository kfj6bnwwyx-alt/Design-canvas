import { BoardArea } from './BoardArea.tsx';
import { Panel } from './Panel.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { useShell } from './useShell.ts';

/** The whole shell: the canvas with its controls floating over it, and the panel beside it. */
export function App() {
  const { ready, uiHidden, tidying, help, closeHelp, domains } = useShell();
  if (!ready) return <div className="app" />;
  const { config, edits, ...shared } = domains;
  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}${tidying ? ' is-tidying' : ''}`}>
      <BoardArea ready={ready} config={config} {...shared} />
      {!uiHidden && <Panel ready={ready} edits={edits} {...shared} />}
      {help && <ShortcutsHelp onClose={closeHelp} />}
    </div>
  );
}
