import { ActivityList } from './ActivityList.tsx';
import { clipboardSink } from './delivery.ts';
import type { BoardDomain, CommentsDomain, EditsDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { EditsList } from './EditsList.tsx';
import { SelectedItem, type SelectedItemProps } from './SelectedItem.tsx';
import { SimilarLetGo } from './SimilarLetGo.tsx';

const SCALE_NAMES = { tailwind: 'Tailwind', bootstrap: 'Bootstrap', none: '' } as const;

interface DesignPanelProps extends Pick<SelectedItemProps, 'ready'> {
  view: SelectedItemProps['view'] & Pick<ViewDomain, 'panels'>;
  board: SelectedItemProps['board'] & Pick<BoardDomain, 'activityView' | 'activityFailed'>;
  selection: SelectedItemProps['selection'] & Pick<SelectionDomain, 'selectInPage' | 'similarLetGo'>;
  edits: SelectedItemProps['edits'] &
    Pick<
      EditsDomain,
      | 'list'
      | 'resetAll'
      | 'sent'
      | 'holds'
      | 'send'
      | 'resend'
      | 'withdraw'
      | 'unreachable'
      | 'held'
      | 'variantName'
      | 'isDetached'
      | 'reanchor'
      | 'uncheckable'
      | 'routeNotes'
      | 'gone'
      | 'say'
      | 'generated'
      | 'takenBack'
      | 'direct'
    >;
  comments: Pick<CommentsDomain, 'openFromList'>;
  /** A run is going. */
  working: boolean;
  /** Claude's panel shows, with what's ready to send above its message box. */
  sendAbove: boolean;
  /** The panel shows. */
  onScreen: boolean;
}

/** The panel's Design view: what's selected, the edits waiting, and what's happened. */
export function DesignPanel({
  ready,
  view,
  board,
  selection,
  edits,
  comments,
  working,
  sendAbove,
  onScreen,
}: DesignPanelProps) {
  const { selected } = selection;
  const item = (
    <SelectedItem ready={ready} view={view} board={board} selection={selection} edits={edits} onScreen={onScreen} />
  );
  const list = (
    <EditsList
      edits={edits.list}
      selectedId={selected?.kind === 'element' ? selected.el.id : null}
      sink={clipboardSink}
      scaleName={SCALE_NAMES[edits.scale.css]}
      scale={edits.scale}
      onSelect={(t) => selection.selectInPage(t)}
      onRemove={(t) => edits.resetElement(t.elementId)}
      onResetAll={edits.resetAll}
      sent={edits.sent}
      holds={edits.holds}
      takenBack={edits.takenBack}
      direct={edits.direct}
      onSend={edits.send}
      sendAbove={sendAbove}
      onWithdraw={(id) => edits.withdraw([id])}
      onResend={edits.resend}
      working={working}
      unreachable={edits.unreachable}
      held={edits.held}
      variantName={edits.variantName}
      isDetached={edits.isDetached}
      reanchor={edits.reanchor}
      uncheckable={edits.uncheckable}
      routeNotes={edits.routeNotes}
      gone={edits.gone}
      onSay={edits.say}
      generated={edits.generated}
      onOpenThread={(id) => {
        view.panels.showRight('comments');
        comments.openFromList(id);
      }}
    />
  );
  const activity = <ActivityList view={board.activityView} failed={board.activityFailed} page={ready.active.path} />;
  // With nothing chosen the tips, the tokens and the edits are one body that scrolls; the Send button and Activity stay
  // at the foot. The wrapper is always there, so choosing something remounts nothing: with something chosen it lays
  // nothing out itself (`panel-flow`).
  return (
    <>
      <div className={selected ? 'panel-flow' : 'panel-body'}>
        <SimilarLetGo api={selection.similarLetGo} />
        {item}
        {list}
      </div>
      {activity}
    </>
  );
}
