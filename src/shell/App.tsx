import { agentName } from '../shared/claude.ts';
import { AgentNameContext } from './agentName.ts';
import { BoardArea } from './BoardArea.tsx';
import { ClaudeSide } from './ClaudeSide.tsx';
import { Panel } from './Panel.tsx';
import { PanelFocus } from './PanelFocus.tsx';
import { inDialog, PartBoundary } from './PartBoundary.tsx';
import { PageNameContext, pageName } from './pageName.ts';
import { appLayout } from './panels.ts';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { SeenPagesContext } from './seenPages.ts';
import { selectionKey } from './selection.ts';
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
            <PartBoundary
              name={`${agentName(claude.runs)}'s panel`}
              resetKey={claude.runs.turns}
              wrap={(words) => (
                <aside className="claude-side" hidden={!layout.claude}>
                  {words}
                </aside>
              )}
            >
              <ClaudeSide
                shown={layout.claude}
                alone={view.uiHidden}
                panels={view.panels}
                claude={claude}
                edits={edits}
                board={shared.board}
                page={ready.active.path}
              />
            </PartBoundary>
            <BoardArea ready={ready} config={config} edits={edits} {...shared} />
            {!view.uiHidden && (
              <PartBoundary
                name="The panel"
                resetKey={selectionKey(shared.selection.selected)}
                wrap={(words) => (
                  <aside className="panel" hidden={!layout.right}>
                    {words}
                  </aside>
                )}
              >
                <Panel shown={layout.right} ready={ready} edits={edits} {...shared} />
              </PartBoundary>
            )}
            <PanelFocus claude={layout.claude} right={layout.right} />
            {help && (
              <PartBoundary name="The list of shortcuts" wrap={inDialog} onClose={closeHelp}>
                <ShortcutsHelp onClose={closeHelp} />
              </PartBoundary>
            )}
          </div>
        </PageNameContext.Provider>
      </SeenPagesContext.Provider>
    </AgentNameContext.Provider>
  );
}
