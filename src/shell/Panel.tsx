import type { ActivityEvent } from '../shared/activity.ts';
import type { Edit } from '../shared/edit.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { ActivityList } from './ActivityList.tsx';
import type { Board, Connector, FrameModel, Note } from './board.ts';
import { ClaudePanel } from './ClaudePanel.tsx';
import { CommentsPanel } from './CommentsPanel.tsx';
import { clipboardSink } from './delivery.ts';
import { EditsList } from './EditsList.tsx';
import type { Scope, TrackedEdit } from './edits.ts';
import type { HeightSource } from './fit.ts';
import { ConnectorPanel, FramePanel, NotePanel } from './ItemPanels.tsx';
import { SelectionPanel } from './SelectionPanel.tsx';
import type { CssScale } from './scale.ts';
import type { Selection } from './selection.ts';
import './Panel.css';

export type PanelView = 'design' | 'comments' | 'claude';

const TAB_NAMES: Record<PanelView, string> = { design: 'Design', comments: 'Comments', claude: 'Claude' };

const SCALE_NAMES = { tailwind: 'Tailwind', bootstrap: 'Bootstrap', none: '' } as const;

interface Props {
  view: PanelView;
  onView: (view: PanelView) => void;
  /** Everything the Comments view shows and does. */
  comments: Parameters<typeof CommentsPanel>[0];
  /** Everything the Claude view shows and does. */
  claude: Parameters<typeof ClaudePanel>[0];
  board: Board;
  selection: Selection | null;
  /** The selection's readable name (an element or a screen), and the ⇧C copy signal. */
  selectionName: string;
  copySignal: number;
  host: string;
  connected: Record<string, boolean>;
  activeConnected: boolean;
  edits: TrackedEdit[];
  scale: CssScale;
  scope: Scope | null;
  scopeDevice: string;
  changed: Set<string>;
  /** Changed props whose value is off the CSS framework's scale. */
  offScale: Set<string>;
  onScopeChange: (scoped: boolean) => void;
  onStyle: (prop: StyleProp, value: string) => void;
  onSelectParent: () => void;
  onResetElement: (elementId: string) => void;
  onResetAll: () => void;
  /** Edits as the server holds them, by id: what's been sent to Claude and its status. */
  sent: Record<string, Edit>;
  onSend: () => Promise<void>;
  onWithdraw: (id: string) => void;
  onSelectEdit: (t: TrackedEdit) => void;
  onFrameDevice: (frameId: string, device: string) => void;
  onDuplicateVariant: (frameId: string) => void;
  /** Send the selected frame's version of its page, when the page has more than one. */
  onSendVersion: (frameId: string) => Promise<void>;
  /** How many versions the selected frame's page has (ordinary screens and variants with edits). */
  versions: number;
  /** Edits waiting for a version to be picked. */
  held: Set<string>;
  variantName: (group: string) => string | undefined;
  isDetached: (t: TrackedEdit) => boolean;
  onOpenThread: (id: string) => void;
  activity: ActivityEvent[];
  /** The active screen's page, for the activity filter. */
  page: string;
  onRenameVariant: (frameId: string, name: string) => void;
  onRenameFrame: (frameId: string, name: string) => void;
  onFrameReady: (frameId: string, ready: boolean) => void;
  onFrameHeight: (frameId: string, height: number) => void;
  frameHeight: (frame: FrameModel) => number;
  heightSource: (frame: FrameModel) => HeightSource;
  fullHeight: (frame: FrameModel) => number | undefined;
  onFitFrame: (frameId: string) => void;
  onNavigate: (frameId: string, path: string) => void;
  editingNote: string | null;
  onNoteChange: (id: string, patch: Partial<Note>) => void;
  onEditNote: (id: string) => void;
  onConnectorChange: (id: string, patch: Partial<Connector>) => void;
  labelFocus: number;
  onDelete: () => void;
  onHelp: () => void;
}

/** The right panel: Design (the selection's properties, the edits, activity), Comments or Claude. */
export function Panel(props: Props) {
  const { board, selection, view } = props;
  const frame = selection?.kind === 'frame' ? board.frames.find((f) => f.id === selection.id) : undefined;
  const note = selection?.kind === 'note' ? board.notes.find((n) => n.id === selection.id) : undefined;
  const connector = selection?.kind === 'connector' ? board.connectors.find((c) => c.id === selection.id) : undefined;
  const openCount = props.comments.threads.filter((t) => !t.resolved).length;
  const tabs = (
    <div className="panel-tabs" role="tablist" aria-label="Panel">
      {(['design', 'comments', 'claude'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          className={view === v ? 'on' : ''}
          onClick={() => props.onView(v)}
        >
          {TAB_NAMES[v]}
          {v === 'comments' && openCount > 0 && <span className="count">{openCount}</span>}
          {v === 'claude' && props.claude.approvals.length > 0 && (
            <span className="count">{props.claude.approvals.length}</span>
          )}
        </button>
      ))}
    </div>
  );

  if (view === 'claude') {
    return (
      <aside className="panel">
        {tabs}
        <ClaudePanel {...props.claude} />
      </aside>
    );
  }

  if (view === 'comments') {
    return (
      <aside className="panel">
        {tabs}
        <CommentsPanel {...props.comments} />
      </aside>
    );
  }

  return (
    <aside className="panel">
      {tabs}
      {selection?.kind === 'element' ? (
        <SelectionPanel
          el={selection.el}
          name={props.selectionName}
          copySignal={props.copySignal}
          scale={props.scale}
          changed={props.changed}
          offScale={props.offScale}
          scope={props.scope}
          device={props.scopeDevice}
          onScopeChange={props.onScopeChange}
          onChange={props.onStyle}
          onSelectParent={props.onSelectParent}
          onReset={() => props.onResetElement(selection.el.id)}
        />
      ) : frame ? (
        <FramePanel
          // Remount per screen and page so the path draft starts fresh.
          key={`${frame.id}:${frame.path}`}
          frame={frame}
          name={props.selectionName}
          copySignal={props.copySignal}
          host={props.host}
          connected={!!props.connected[frame.id]}
          canDelete={board.frames.length > 1}
          onDevice={(name) => props.onFrameDevice(frame.id, name)}
          onNavigate={(path) => props.onNavigate(frame.id, path)}
          onDelete={props.onDelete}
          onDuplicateVariant={() => props.onDuplicateVariant(frame.id)}
          versions={props.versions}
          onSendVersion={() => props.onSendVersion(frame.id)}
          onRenameVariant={(name) => props.onRenameVariant(frame.id, name)}
          onRename={(name) => props.onRenameFrame(frame.id, name)}
          onReady={(ready) => props.onFrameReady(frame.id, ready)}
          height={props.frameHeight(frame)}
          heightSource={props.heightSource(frame)}
          fullHeight={props.fullHeight(frame)}
          onHeight={(height) => props.onFrameHeight(frame.id, height)}
          onFit={() => props.onFitFrame(frame.id)}
        />
      ) : note ? (
        <NotePanel
          note={note}
          editing={props.editingNote === note.id}
          onRuns={(runs) => props.onNoteChange(note.id, { runs })}
          onEdit={() => props.onEditNote(note.id)}
          onDelete={props.onDelete}
        />
      ) : connector ? (
        <ConnectorPanel
          connector={connector}
          labelFocus={props.labelFocus}
          onChange={(patch) => props.onConnectorChange(connector.id, patch)}
          onDelete={props.onDelete}
        />
      ) : (
        <p className="placeholder">
          {props.activeConnected ? 'Nothing selected' : 'Waiting for the page…'}
          <button type="button" className="link-btn" onClick={props.onHelp}>
            Shortcuts <kbd>?</kbd>
          </button>
        </p>
      )}
      <EditsList
        edits={props.edits}
        selectedId={selection?.kind === 'element' ? selection.el.id : null}
        sink={clipboardSink}
        scaleName={SCALE_NAMES[props.scale.css]}
        onSelect={props.onSelectEdit}
        onRemove={(t) => props.onResetElement(t.elementId)}
        onResetAll={props.onResetAll}
        sent={props.sent}
        onSend={props.onSend}
        onWithdraw={props.onWithdraw}
        held={props.held}
        variantName={props.variantName}
        isDetached={props.isDetached}
        onOpenThread={props.onOpenThread}
      />
      <ActivityList events={props.activity} page={props.page} />
    </aside>
  );
}
