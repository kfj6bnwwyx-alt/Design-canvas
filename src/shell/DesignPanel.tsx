import { ActivityList } from './ActivityList.tsx';
import { clipboardSink } from './delivery.ts';
import type { BoardDomain, CommentsDomain, EditsDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { EditsList } from './EditsList.tsx';
import { SelectedItem, type SelectedItemProps } from './SelectedItem.tsx';

const SCALE_NAMES = { tailwind: 'Tailwind', bootstrap: 'Bootstrap', none: '' } as const;

interface DesignPanelProps extends Pick<SelectedItemProps, 'ready'> {
  view: SelectedItemProps['view'] & Pick<ViewDomain, 'setPanelView'>;
  board: SelectedItemProps['board'] & Pick<BoardDomain, 'activity' | 'activityFailed'>;
  selection: SelectedItemProps['selection'] & Pick<SelectionDomain, 'selectInPage'>;
  edits: SelectedItemProps['edits'] &
    Pick<
      EditsDomain,
      | 'list'
      | 'resetAll'
      | 'sent'
      | 'send'
      | 'resend'
      | 'withdraw'
      | 'unreachable'
      | 'held'
      | 'variantName'
      | 'isDetached'
    >;
  comments: Pick<CommentsDomain, 'openFromList'>;
  /** A run is going. */
  working: boolean;
}

/** The panel's Design view: what's selected, the edits waiting, and what's happened. */
export function DesignPanel({ ready, view, board, selection, edits, comments, working }: DesignPanelProps) {
  const { selected } = selection;
  return (
    <>
      <SelectedItem ready={ready} view={view} board={board} selection={selection} edits={edits} />
      <EditsList
        edits={edits.list}
        selectedId={selected?.kind === 'element' ? selected.el.id : null}
        sink={clipboardSink}
        scaleName={SCALE_NAMES[edits.scale.css]}
        onSelect={(t) => selection.selectInPage(t.frameId, t.elementId)}
        onRemove={(t) => edits.resetElement(t.elementId)}
        onResetAll={edits.resetAll}
        sent={edits.sent}
        onSend={edits.send}
        onWithdraw={(id) => edits.withdraw([id])}
        onResend={edits.resend}
        working={working}
        unreachable={edits.unreachable}
        held={edits.held}
        variantName={edits.variantName}
        isDetached={edits.isDetached}
        onOpenThread={(id) => {
          view.setPanelView('comments');
          comments.openFromList(id);
        }}
      />
      <ActivityList events={board.activity} failed={board.activityFailed} page={ready.active.path} />
    </>
  );
}
