import { BoardArea } from './BoardArea.tsx';
import { Panel } from './Panel.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { readyOf, useShell } from './useShell.ts';

/** The whole shell: the canvas with its controls floating over it, and the panel beside it. */
export function App() {
  const shell = useShell();
  const ready = readyOf(shell);
  if (!ready) return <div className="app" />;
  const { help, setHelp } = shell.ui;
  // Hiding the interface doesn't hide that Claude is waiting for a yes.
  const uiHidden = shell.ui.uiHidden && !shell.claude.runs.approvals.length;
  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}${shell.boards.tidying ? ' is-tidying' : ''}`}>
      <BoardArea shell={shell} ready={ready} />
      {!uiHidden && <Panel shell={shell} ready={ready} />}
      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
    </div>
  );
}
