import { agentName } from '../shared/claude.ts';
import { AgentNameContext } from './agentName.ts';
import { BoardArea } from './BoardArea.tsx';
import { ClaudeSide } from './ClaudeSide.tsx';
import { Panel } from './Panel.tsx';
import { PanelFocus } from './PanelFocus.tsx';
import { PageNameContext, pageName } from './pageName.ts';
import { appLayout } from './panels.ts';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { SeenPagesContext } from './seenPages.ts';
import { useShell } from './useShell.ts';

/** The whole shell: Claude's panel, the canvas with its controls floating over it, and the panel on the right. */
export function App() {
  const { ready, tidying, seenPages, help, closeHelp, domains } = useShell();
  if (!ready) return <div className="app" />;
  const { config, edits, ...shared } = domains;
  const { view, claude } = shared;
  const layout = appLayout(view.panels.shown, view.uiHidden, claude.runs.approvals.length > 0);
  const nameOf = (page: string) => pageName(page, ready.board.frames);
  return (
    <AgentNameContext.Provider value={agentName(claude.runs)}>
      <SeenPagesContext.Provider value={seenPages}>
        <PageNameContext.Provider value={nameOf}>
          <div className={`${layout.className}${tidying ? ' is-tidying' : ''}`}>
            <ClaudeSide
              shown={layout.claude}
              alone={view.uiHidden}
              panels={view.panels}
              claude={claude}
              edits={edits}
              board={shared.board}
              page={ready.active.path}
            />
            <BoardArea ready={ready} config={config} edits={edits} {...shared} />
            {!view.uiHidden && <Panel shown={layout.right} ready={ready} edits={edits} {...shared} />}
            <PanelFocus claude={layout.claude} right={layout.right} />
            {help && <ShortcutsHelp onClose={closeHelp} />}
          </div>
        </PageNameContext.Provider>
      </SeenPagesContext.Provider>
    </AgentNameContext.Provider>
  );
}
