import type { ProjectContext } from '../shared/context.ts';
import { projectLabel } from '../shared/project.ts';
import { BoardMenu } from './BoardMenu.tsx';
import { BoardOverlays } from './BoardOverlays.tsx';
import { BoardStage } from './BoardStage.tsx';
import { BoardToolbar } from './BoardToolbar.tsx';
import { openCount } from './commentsList.ts';
import { DocReader } from './DocReader.tsx';
import type { ShellDomains } from './domains.ts';
import { PanelButtons } from './PanelButtons.tsx';
import { floatingTop, inDialog, PartBoundary } from './PartBoundary.tsx';
import type { Ready } from './ready.ts';
import { SafeMode } from './SafeMode.tsx';
import { StepThroughAt } from './StepThrough.tsx';

interface BoardAreaProps extends ShellDomains {
  ready: Ready;
}

/** Why there's no theme menu when the app only follows the system setting. */
function themeNote(context: ProjectContext | null): string {
  return context?.theme?.kind === 'media'
    ? "The app's theme follows the system setting (prefers-color-scheme), which a page in a screen can't be given, so there's no theme menu."
    : '';
}

function BoardTitle({ config }: Pick<BoardAreaProps, 'config'>) {
  const { target, project, context } = config;
  return (
    <div className="board-title" title={[target ?? '', ...project.notes, themeNote(context)].join('\n').trim()}>
      {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
      {projectLabel(project) && <span className="board-stack"> · {projectLabel(project)}</span>}
    </div>
  );
}

/** The canvas fills the whole column; the controls float over it. */
export function BoardArea({
  ready,
  config,
  view,
  board,
  selection,
  edits,
  step,
  comments,
  claude,
  components,
}: BoardAreaProps) {
  return (
    <div className="stage-wrap">
      <BoardStage
        ready={ready}
        view={view}
        board={board}
        selection={selection}
        comments={comments}
        claude={claude}
        inert={step.open}
      >
        <BoardOverlays
          ready={ready}
          config={config}
          view={view}
          board={board}
          selection={selection}
          edits={edits}
          comments={comments}
          claude={claude}
          sheet={components.sheet}
          options={components.options}
        />
      </BoardStage>
      <PartBoundary name="Step through" resetKey={step.open} wrap={inDialog} onClose={step.close}>
        {step.open && <StepThroughAt step={step} store={view.store} modal={!claude.runs.approvals.length} />}
      </PartBoundary>
      <PartBoundary name="The buttons over the board" wrap={floatingTop}>
        <PanelButtons
          panels={view.panels}
          hidden={view.uiHidden}
          waiting={claude.runs.approvals.length}
          openThreads={openCount(comments.threads)}
        >
          <BoardTitle config={config} />
        </PanelButtons>
      </PartBoundary>
      <PartBoundary name="The safe mode notice" wrap={floatingTop}>
        {config.safe && <SafeMode allow={config.safe.allow} notices={config.blocked} review={config.review} />}
      </PartBoundary>
      <PartBoundary name="The toolbar" wrap={floatingTop}>
        <BoardToolbar
          ready={ready}
          view={view}
          selection={selection}
          onAddScreens={board.addScreens}
          onAddStories={board.addStories}
          newScreen={board.newScreen}
        />
      </PartBoundary>
      <PartBoundary name="The menu" resetKey={view.menu} wrap={inDialog} onClose={view.closeMenu}>
        <BoardMenu ready={ready} view={view} board={board} selection={selection} claude={claude} />
      </PartBoundary>
      <PartBoundary
        name="The document"
        resetKey={board.openDoc?.id}
        wrap={inDialog}
        onClose={() => board.setOpenDoc(null)}
      >
        {board.openDoc && (
          <DocReader
            open={board.openDoc}
            cards={ready.board.docs ?? []}
            docs={board.docs}
            trouble={board.trouble}
            onRename={board.renameDoc}
            comments={{
              threads: comments.threads,
              names: comments.names,
              commentOnDoc: comments.commentOnDoc,
              // The panel isn't there while the interface is hidden.
              showOnDoc: (id) => view.showUiThen(() => comments.showOnDoc(id)),
            }}
            onChange={board.setOpenDoc}
          />
        )}
      </PartBoundary>
    </div>
  );
}
