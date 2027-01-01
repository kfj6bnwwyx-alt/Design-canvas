import { otherSizes } from '../model/addPages.ts';
import { type Board, type Connector, type FrameModel, sizeOf } from '../model/board.ts';
import { whyNotDuplicated } from '../model/duplicates.ts';
import { whyNoSizes } from '../model/sizeSets.ts';
import { DEVICE_NAMES } from '../shared/devices.ts';
import { ComponentLabel } from './ComponentLabel.tsx';
import { ConnectorPanel } from './ConnectorPanel.tsx';
import type { CopyAsk } from './copyAsk.ts';
import { DocPanel } from './DocPanel.tsx';
import type { BoardDomain, EditsDomain, SelectionDomain, ViewDomain } from './domains.ts';
import { elementInput } from './elementFields.ts';
import { endsInfo, onWholeScreen } from './endNames.ts';
import { FirstMoves } from './FirstMoves.tsx';
import { FramePanel } from './FramePanel.tsx';
import { HeadingPanel } from './HeadingPanel.tsx';
import { MakeButton, MakeComponentForm } from './MakeComponentForm.tsx';
import { NotePanel } from './NotePanel.tsx';
import { selectionName } from './names.ts';
import { NewTokenContext } from './newTokenContext.ts';
import { ReachSwitch } from './ReachSwitch.tsx';
import type { Ready } from './ready.ts';
import { routeOffer } from './routeOffer.ts';
import { routeOfScreen, routeSwitch } from './routeSay.ts';
import { SelectionPanel } from './SelectionPanel.tsx';
import { SlotRows } from './SlotRows.tsx';
import type { ElementSelection } from './selection.ts';
import { TokensPanel } from './TokensPanel.tsx';
import { useEndBoxes } from './useEndBoxes.ts';
import { useDragSize } from './useItemDragView.ts';
import type { OwnerAnswer } from './useOwner.ts';
import { useTokenChoices } from './useTokenChoices.ts';

interface ElementProps {
  selection: Pick<
    SelectionDomain,
    'elementSel' | 'copySignal' | 'similar' | 'owner' | 'openComponent' | 'reach' | 'make'
  >;
  edits: Pick<
    EditsDomain,
    | 'scale'
    | 'scope'
    | 'scopeDevice'
    | 'setScoped'
    | 'changedProps'
    | 'offScaleProps'
    | 'replacedProps'
    | 'overriddenProps'
    | 'change'
    | 'changing'
    | 'resetElement'
    | 'tokens'
  >;
  run: ViewDomain['run'];
  name: string;
}

/** The component label, with the slots of a component that is certain. */
function Label({
  answer,
  elementSel,
  selection,
}: {
  answer: OwnerAnswer;
  elementSel: ElementSelection;
  selection: ElementProps['selection'];
}) {
  const { owner } = answer;
  const { contents } = elementSel.el;
  return (
    <>
      <ComponentLabel
        answer={answer}
        onPage={elementSel.el.similar}
        reach={selection.similar.reach}
        onOpen={selection.openComponent}
      />
      {selection.make.offered && <MakeButton make={selection.make} />}
      {selection.reach && <ReachSwitch {...selection.reach} />}
      {owner?.kind === 'component' && contents && !elementSel.snapshot && (
        <SlotRows id={owner.id} name={owner.name} contents={contents} />
      )}
    </>
  );
}

function ElementProperties({ selection, edits, run, name }: ElementProps) {
  const { elementSel } = selection;
  const choices = useTokenChoices(edits.tokens, elementSel?.frameId, elementSel?.el);
  if (!elementSel) return null;
  const { form } = selection.make;
  if (form) return <MakeComponentForm form={form} />;
  return (
    // A last-seen snapshot takes no edit, so its fields make no token.
    <NewTokenContext value={elementSel.snapshot ? undefined : edits.tokens}>
      <SelectionPanel
        {...elementInput(elementSel, edits, choices)}
        name={name}
        copySignal={selection.copySignal}
        scope={edits.scope}
        device={edits.scopeDevice?.name ?? ''}
        onScopeChange={edits.setScoped}
        onSelectParent={() => run('select-parent')}
        onReset={() => {
          if (!elementSel.snapshot) edits.resetElement(selection.reach?.madeOn ?? elementSel.el.id);
        }}
        readOnly={!!elementSel.snapshot}
        similar={selection.similar}
        label={selection.owner && <Label answer={selection.owner} elementSel={elementSel} selection={selection} />}
      />
    </NewTokenContext>
  );
}

interface ScreenProps {
  frame: FrameModel;
  /** Everything on the board. */
  items: Board;
  name: string;
  canDelete: boolean;
  copySignal: CopyAsk | null;
  board: Pick<
    BoardDomain,
    | 'target'
    | 'connected'
    | 'sizes'
    | 'resizeFrame'
    | 'navigate'
    | 'deleteSelected'
    | 'duplicateAsVariant'
    | 'duplicate'
    | 'addSizes'
    | 'renameVariant'
    | 'renameFrame'
    | 'updateFrame'
    | 'heightSource'
    | 'fullHeight'
    | 'setFrameHeight'
    | 'fitFrame'
  >;
  edits: Pick<EditsDomain, 'versionsOf' | 'sendVersion' | 'pages' | 'changeRoute'>;
}

/** A board action, or why it can't be done now. */
const orWhy = (why: string | null, act: () => void): (() => void) | string => why ?? act;

function ScreenProperties({ frame, items, name, canDelete, copySignal, board, edits }: ScreenProps) {
  const { frames } = items;
  // A variant's other sizes would have none of its edits.
  const sizes = frame.variant ? [] : otherSizes(frame, frames, [...DEVICE_NAMES]);
  // While its edge is dragged, the height it's dragged to.
  const height = useDragSize(frame.id) ?? sizeOf(frame, board.sizes).height;
  return (
    <FramePanel
      // Remount per screen and page so the path draft starts fresh.
      key={`${frame.id}:${frame.path}`}
      frame={frame}
      name={name}
      copySignal={copySignal}
      host={board.target ?? ''}
      connected={!!board.connected[frame.id]}
      route={{
        said: routeOfScreen(frame, frames, edits.pages),
        choice: routeSwitch(frame, edits.pages),
        onShare: (route, shared) => edits.changeRoute({ route, as: shared ? 'shared' : 'apart' }),
        offer: routeOffer(frame, frames, edits.pages),
        onSame: (route) => edits.changeRoute({ route, as: 'same' }),
      }}
      canDelete={canDelete}
      onDevice={(device) => board.resizeFrame(frame.id, device)}
      onNavigate={(path) => board.navigate(frame.id, path)}
      onDelete={board.deleteSelected}
      onDuplicate={orWhy(whyNotDuplicated(items, { kind: 'frame', id: frame.id }, board.sizes), () =>
        board.duplicate({ kind: 'frame', id: frame.id }),
      )}
      onDuplicateVariant={() => board.duplicateAsVariant(frame.id)}
      missingSizes={sizes.map((s) => s.device)}
      onAddSizes={orWhy(
        sizes.length
          ? whyNoSizes(
              items,
              frame,
              sizes.map((s) => s.device),
              board.sizes,
            )
          : null,
        () =>
          board.addSizes(
            frame.id,
            sizes.map((s) => s.device),
          ),
      )}
      versions={edits.versionsOf(frame)}
      onSendVersion={() => edits.sendVersion(frame.id)}
      onRenameVariant={(variant) => board.renameVariant(frame.id, variant)}
      onRename={(next) => board.renameFrame(frame.id, next)}
      onReady={(isReady) => board.updateFrame(frame.id, { ready: isReady })}
      height={Math.round(height)}
      heightSource={board.heightSource(frame)}
      fullHeight={board.fullHeight(frame)}
      onHeight={(height) => board.setFrameHeight(frame.id, height)}
      onFit={() => board.fitFrame(frame.id)}
    />
  );
}

/** The selected line, with what its ends are on as the screens see them now. */
function LinePanel({
  connector,
  items,
  board,
}: {
  connector: Connector;
  items: Board;
  board: Pick<BoardDomain, 'sizes' | 'lineRects' | 'labelFocus' | 'updateConnector' | 'deleteSelected' | 'docs'>;
}) {
  const boxes = useEndBoxes(items, connector, board.sizes, board.lineRects);
  return (
    <ConnectorPanel
      connector={connector}
      ends={endsInfo(items, connector, boxes, board.docs.bySlug)}
      labelFocus={board.labelFocus}
      onChange={(patch) => board.updateConnector(connector.id, patch)}
      onWholeScreen={(which) => board.updateConnector(connector.id, { [which]: onWholeScreen(connector[which]) })}
      onDelete={board.deleteSelected}
    />
  );
}

export interface SelectedItemProps {
  ready: Ready;
  view: Pick<ViewDomain, 'run' | 'setHelp'>;
  board: ScreenProps['board'] &
    Pick<
      BoardDomain,
      | 'names'
      | 'editingNote'
      | 'setEditingNote'
      | 'labelFocus'
      | 'lineRects'
      | 'updateNote'
      | 'updateHeading'
      | 'updateConnector'
      | 'updateDoc'
      | 'docs'
      | 'setOpenDoc'
    >;
  selection: ElementProps['selection'] & Pick<SelectionDomain, 'selected'>;
  edits: ElementProps['edits'] & ScreenProps['edits'] & Pick<EditsDomain, 'tokens' | 'fileValues'>;
  /** The panel shows. */
  onScreen: boolean;
}

/** Whatever's selected, with its controls. */
export function SelectedItem({ ready, view, board, selection, edits, onScreen }: SelectedItemProps) {
  const { board: items, active } = ready;
  const { selected, copySignal } = selection;
  const name = selectionName(selected, board.names, items.frames);
  if (selected?.kind === 'element') {
    return <ElementProperties selection={selection} edits={edits} run={view.run} name={name} />;
  }
  const frame = selected?.kind === 'frame' ? items.frames.find((f) => f.id === selected.id) : undefined;
  if (frame) {
    return (
      <ScreenProperties
        frame={frame}
        items={items}
        name={name}
        canDelete={items.frames.length > 1}
        copySignal={copySignal}
        board={board}
        edits={edits}
      />
    );
  }
  const note = selected?.kind === 'note' ? items.notes.find((n) => n.id === selected.id) : undefined;
  if (note) {
    return (
      <NotePanel
        note={note}
        editing={board.editingNote === note.id}
        onRuns={(runs) => board.updateNote(note.id, { runs })}
        onEdit={() => board.setEditingNote(note.id)}
        onDuplicate={orWhy(whyNotDuplicated(items, { kind: 'note', id: note.id }, board.sizes), () =>
          board.duplicate({ kind: 'note', id: note.id }),
        )}
        onDelete={board.deleteSelected}
      />
    );
  }
  const heading = selected?.kind === 'heading' ? items.headings?.find((h) => h.id === selected.id) : undefined;
  if (heading) {
    return (
      <HeadingPanel
        heading={heading}
        onChange={(patch) => board.updateHeading(heading.id, patch)}
        onEdit={() => board.setEditingNote(heading.id)}
        onDuplicate={orWhy(whyNotDuplicated(items, { kind: 'heading', id: heading.id }, board.sizes), () =>
          board.duplicate({ kind: 'heading', id: heading.id }),
        )}
        onDelete={board.deleteSelected}
      />
    );
  }
  const doc = selected?.kind === 'doc' ? items.docs?.find((d) => d.id === selected.id) : undefined;
  if (doc) {
    return (
      <DocPanel
        doc={doc}
        info={board.docs.bySlug[doc.slug]}
        onOpen={(edit) => board.setOpenDoc({ id: doc.id, edit })}
        onWidth={(width) => board.updateDoc(doc.id, { width })}
        onDelete={board.deleteSelected}
      />
    );
  }
  const connector = selected?.kind === 'connector' ? items.connectors.find((c) => c.id === selected.id) : undefined;
  if (connector) return <LinePanel connector={connector} items={items} board={board} />;
  const connected = board.connected[active.id];
  return (
    <>
      <p className="placeholder">
        {connected ? 'Nothing selected' : 'Waiting for the page…'}
        <button type="button" className="link-btn" onClick={() => view.setHelp(true)}>
          Shortcuts <kbd>?</kbd>
        </button>
      </p>
      {connected && <FirstMoves />}
      {connected && <TokensPanel {...edits.tokens} fileValues={edits.fileValues} onScreen={onScreen} />}
    </>
  );
}
