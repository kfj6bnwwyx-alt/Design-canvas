import type { StyleProp } from '../shared/protocol.ts';
import { ActivityList } from './ActivityList.tsx';
import { type FrameModel, sizeOf } from './board.ts';
import { ConnectorPanel } from './ConnectorPanel.tsx';
import { clipboardSink } from './delivery.ts';
import { EditsList } from './EditsList.tsx';
import { FramePanel } from './FramePanel.tsx';
import { NotePanel } from './NotePanel.tsx';
import { selectionName } from './names.ts';
import { SelectionPanel } from './SelectionPanel.tsx';
import type { Ready, Shell } from './useShell.ts';

const SCALE_NAMES = { tailwind: 'Tailwind', bootstrap: 'Bootstrap', none: '' } as const;

interface Props {
  shell: Shell;
  ready: Ready;
}

function ElementProperties({ shell, name }: { shell: Shell; name: string }) {
  const { selection, editing, ui } = shell;
  const { elementSel } = selection;
  const { edits, scope } = editing;
  if (!elementSel) return null;
  return (
    <SelectionPanel
      el={elementSel.el}
      name={name}
      copySignal={ui.copySignal}
      scale={editing.scale}
      changed={edits.changedProps(elementSel, scope)}
      offScale={edits.offScaleProps(elementSel, scope)}
      scope={scope}
      device={editing.scopeDevice?.name ?? ''}
      onScopeChange={ui.setScoped}
      onChange={(prop: StyleProp, value: string) => edits.change(elementSel, prop, value, scope)}
      onSelectParent={() => shell.run('select-parent')}
      onReset={() => editing.sending.resetElement(elementSel.el.id)}
    />
  );
}

function ScreenProperties({
  shell,
  frame,
  name,
  ready,
}: { shell: Shell; frame: FrameModel; name: string } & Pick<Props, 'ready'>) {
  const { boards, actions, ui, editing } = shell;
  const { sending } = editing;
  return (
    <FramePanel
      // Remount per screen and page so the path draft starts fresh.
      key={`${frame.id}:${frame.path}`}
      frame={frame}
      name={name}
      copySignal={ui.copySignal}
      host={shell.config.target ?? ''}
      connected={!!shell.status.connected[frame.id]}
      canDelete={ready.board.frames.length > 1}
      onDevice={(device) => actions.resizeFrame(frame.id, device)}
      onNavigate={(path) => actions.navigate(frame.id, path)}
      onDelete={actions.deleteSelected}
      onDuplicateVariant={() => actions.duplicateAsVariant(frame.id)}
      versions={sending.versionsOf(frame)}
      onSendVersion={() => sending.sendVersion(frame.id)}
      onRenameVariant={(variant) => boards.renameVariant(frame.id, variant)}
      onRename={(next) => actions.renameFrame(frame.id, next)}
      onReady={(isReady) => boards.updateFrame(frame.id, { ready: isReady })}
      height={Math.round(sizeOf(frame, boards.sizes).height)}
      heightSource={boards.heightSource(frame)}
      fullHeight={boards.fullHeight(frame)}
      onHeight={(height) => boards.setFrameHeight(frame.id, height)}
      onFit={() => actions.fitFrame(frame.id)}
    />
  );
}

/** Whatever's selected, with its controls. */
function SelectedItem({ shell, ready }: Props) {
  const { selection, ui, boards, actions, names, status } = shell;
  const { board, active } = ready;
  const selected = selection.selection;
  const name = selectionName(selected, names, board.frames);
  if (selected?.kind === 'element') return <ElementProperties shell={shell} name={name} />;
  const frame = selected?.kind === 'frame' ? board.frames.find((f) => f.id === selected.id) : undefined;
  if (frame) return <ScreenProperties shell={shell} frame={frame} name={name} ready={ready} />;
  const note = selected?.kind === 'note' ? board.notes.find((n) => n.id === selected.id) : undefined;
  if (note) {
    return (
      <NotePanel
        note={note}
        editing={ui.editingNote === note.id}
        onRuns={(runs) => boards.updateNote(note.id, { runs })}
        onEdit={() => ui.setEditingNote(note.id)}
        onDelete={actions.deleteSelected}
      />
    );
  }
  const connector = selected?.kind === 'connector' ? board.connectors.find((c) => c.id === selected.id) : undefined;
  if (connector) {
    return (
      <ConnectorPanel
        connector={connector}
        labelFocus={ui.labelFocus}
        onChange={(patch) => boards.updateConnector(connector.id, patch)}
        onDelete={actions.deleteSelected}
      />
    );
  }
  return (
    <p className="placeholder">
      {status.connected[active.id] ? 'Nothing selected' : 'Waiting for the page…'}
      <button type="button" className="link-btn" onClick={() => ui.setHelp(true)}>
        Shortcuts <kbd>?</kbd>
      </button>
    </p>
  );
}

/** The panel's Design view: what's selected, the edits waiting, and what's happened. */
export function DesignPanel({ shell, ready }: Props) {
  const { selection, editing, inspectors, commentFlow, ui } = shell;
  const { edits, sending, sentEdits, scale } = editing;
  const selected = selection.selection;
  return (
    <>
      <SelectedItem shell={shell} ready={ready} />
      <EditsList
        edits={edits.edits}
        selectedId={selected?.kind === 'element' ? selected.el.id : null}
        sink={clipboardSink}
        scaleName={SCALE_NAMES[scale.css]}
        onSelect={(t) => inspectors.send(t.frameId, { type: 'select', id: t.elementId })}
        onRemove={(t) => sending.resetElement(t.elementId)}
        onResetAll={sending.resetAll}
        sent={sentEdits.sent}
        onSend={sending.send}
        onWithdraw={(id) => sentEdits.withdraw([id])}
        unreachable={sentEdits.unreachable}
        held={sending.held}
        variantName={sending.variantName}
        isDetached={sending.isDetached}
        onOpenThread={(id) => {
          ui.setPanelView('comments');
          commentFlow.openFromList(id);
        }}
      />
      <ActivityList events={shell.activity} page={ready.active.path} />
    </>
  );
}
