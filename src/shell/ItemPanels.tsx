import { useEffect, useRef, useState } from 'react';
import { draftFile, draftSlug } from '../shared/drafts.ts';
import {
  CONNECTOR_ARROWS,
  type Connector,
  type ConnectorArrow,
  deviceOf,
  type FrameModel,
  MAX_FRAME_NAME,
  MAX_LINE_LABEL,
  MAX_VARIANT_NAME,
  type Note,
} from './board.ts';
import { CopyName } from './CopyName.tsx';
import type { HeightSource } from './fit.ts';
import { ReloadIcon } from './icons.tsx';
import { type NoteRun, toggleBold } from './notes.ts';
import { DEVICES } from './viewport.ts';

interface FrameProps {
  frame: FrameModel;
  /** Its readable name, copyable (SPEC.md section 1b). */
  name: string;
  copySignal: number;
  host: string;
  connected: boolean;
  canDelete: boolean;
  onDevice: (name: string) => void;
  onNavigate: (path: string) => void;
  onReady: (ready: boolean) => void;
  /** How tall it's drawn, and what decides that. */
  height: number;
  heightSource: HeightSource;
  /** How long the page is, when it's more than the screen follows. */
  fullHeight: number | undefined;
  /** Give it a height of its own. */
  onHeight: (height: number) => void;
  /** Go back to following the page's height. */
  onFit: () => void;
  onDelete: () => void;
  onDuplicateVariant: () => void;
  onRenameVariant: (name: string) => void;
  onRename: (name: string) => void;
  /** Versions of this page with edits; with more than one, this frame's can be sent on its own. */
  versions: number;
  onSendVersion: () => Promise<void>;
}

/** Properties of the selected frame (screen): its size and the page it shows. */
export function FramePanel({
  frame,
  name,
  copySignal,
  host,
  connected,
  canDelete,
  onDevice,
  onNavigate,
  height,
  heightSource,
  fullHeight,
  onDelete,
  onDuplicateVariant,
  onRenameVariant,
  onRename,
  onReady,
  onHeight,
  onFit,
  versions,
  onSendVersion,
}: FrameProps) {
  // The parent keys this panel by frame and path, so the draft starts fresh when either changes.
  const [draft, setDraft] = useState(frame.path);
  const device = deviceOf(frame);

  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">{frame.variant ? 'Variant' : 'Screen'}</span>
        <span className="dims">
          {device.width}×{height}
        </span>
      </header>
      <CopyName key={name} name={name} signal={copySignal} />
      {!frame.variant && (
        <div className="group">
          <h3>Name</h3>
          <label className="field wide">
            <input
              value={frame.name ?? ''}
              placeholder="Name of frame"
              onChange={(e) => onRename(e.target.value)}
              maxLength={MAX_FRAME_NAME}
              spellCheck={false}
              aria-label="Name of frame"
            />
          </label>
        </div>
      )}
      {frame.variant && (
        <div className="group">
          <h3>Name</h3>
          <label className="field wide">
            <input
              value={frame.variant.name}
              onChange={(e) => onRenameVariant(e.target.value)}
              maxLength={MAX_VARIANT_NAME}
              spellCheck={false}
              aria-label="Variant name"
            />
          </label>
          <p className="hint">Edits made here stay in this variant: they don't reach other screens.</p>
        </div>
      )}
      <div className="group">
        <h3>Size</h3>
        <label className="field wide">
          <select value={frame.device} onChange={(e) => onDevice(e.target.value)} aria-label="Screen size">
            {DEVICES.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name} {d.width}
              </option>
            ))}
          </select>
        </label>
        <HeightField
          key={height}
          height={height}
          source={heightSource}
          full={fullHeight}
          onHeight={onHeight}
          onFit={onFit}
        />
      </div>
      <div className="group">
        <label className="check-row" title="Tells Claude this screen is signed off for building">
          <input type="checkbox" checked={!!frame.ready} onChange={(e) => onReady(e.target.checked)} />
          Ready for dev
        </label>
      </div>
      {draftSlug(frame.path) && (
        <p className="hint draft-hint">
          A draft, not in your app yet. Double-click text to change it. It's kept in{' '}
          <code>{draftFile(draftSlug(frame.path) as string)}</code>. Comment with @Claude to change more, or ask Claude
          to build it for real.
        </p>
      )}
      <div className="group">
        <h3>Page</h3>
        <form
          className="field wide page-field"
          onSubmit={(e) => {
            e.preventDefault();
            onNavigate(draft);
          }}
        >
          <span
            className={`dot${connected ? ' on' : ''}`}
            title={connected ? `Connected to ${host}` : 'Waiting for the page'}
          />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            aria-label="Page path"
            title={host}
          />
          <button
            type="button"
            className="icon"
            onClick={() => onNavigate(draft)}
            title="Load / reload"
            aria-label="Reload"
          >
            <ReloadIcon />
          </button>
        </form>
      </div>
      {versions > 1 && (
        <div className="group">
          <button type="button" className="primary wide" onClick={() => onSendVersion().catch(() => {})}>
            Send this version to Claude
          </button>
          <p className="hint">The other versions of {frame.path} are kept but marked not chosen.</p>
        </div>
      )}
      <footer className="panel-foot">
        <button
          type="button"
          className="text-btn"
          onClick={onDuplicateVariant}
          title="Copy this screen with its edits, to try another version side by side"
        >
          Duplicate as variant
        </button>
        <button
          type="button"
          className="text-btn danger"
          onClick={onDelete}
          disabled={!canDelete}
          title={
            !canDelete
              ? 'The last screen stays'
              : frame.variant
                ? 'Discard this variant and its edits  ⌫'
                : 'Delete screen  ⌫'
          }
        >
          {frame.variant ? 'Discard variant' : 'Delete screen'}
        </button>
      </footer>
    </section>
  );
}

interface NoteProps {
  note: Note;
  /** Being written: Bold acts on the text selected in it. */
  editing: boolean;
  onRuns: (runs: NoteRun[]) => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** Properties of the selected note. */
export function NotePanel({ note, editing, onRuns, onEdit, onDelete }: NoteProps) {
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Note</span>
      </header>
      <div className="group">
        <h3>Text</h3>
        <button
          type="button"
          className="text-btn"
          // Keep the selection in the note being written.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (editing ? document.execCommand('bold') : onRuns(toggleBold(note.runs)))}
          disabled={!editing && !note.runs.length}
          title={editing ? 'Bold the selected text  ⌘B' : 'Bold the whole note, or back to regular'}
        >
          <b>Bold</b>
        </button>
        <p className="hint">While writing, select text and press ⌘B.</p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn" onClick={onEdit} title="Double-click the note">
          Edit text
        </button>
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete note  ⌫">
          Delete note
        </button>
      </footer>
    </section>
  );
}

const ARROW_LABELS: Record<ConnectorArrow, string> = { none: 'None', end: 'At the end', both: 'At both ends' };

interface ConnectorProps {
  connector: Connector;
  /** Goes up when a double-click on the line asks to write its label. */
  labelFocus: number;
  onChange: (patch: Partial<Connector>) => void;
  onDelete: () => void;
}

/** Properties of the selected line. */
export function ConnectorPanel({ connector, labelFocus, onChange, onDelete }: ConnectorProps) {
  const label = useRef<HTMLInputElement>(null);
  const asked = useRef(labelFocus);
  useEffect(() => {
    if (asked.current === labelFocus) return;
    asked.current = labelFocus;
    label.current?.focus();
    label.current?.select();
  }, [labelFocus]);
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Line</span>
      </header>
      <div className="group">
        <h3>Label</h3>
        <label className="field wide">
          <input
            ref={label}
            value={connector.label ?? ''}
            placeholder="Double-click the line"
            onChange={(e) => onChange({ label: e.target.value })}
            maxLength={MAX_LINE_LABEL}
            aria-label="Line label"
          />
        </label>
      </div>
      <div className="group">
        <h3>Arrow</h3>
        <label className="field wide">
          <select
            value={connector.arrow}
            onChange={(e) => onChange({ arrow: e.target.value as ConnectorArrow })}
            aria-label="Arrow"
          >
            {CONNECTOR_ARROWS.map((a) => (
              <option key={a} value={a}>
                {ARROW_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="group">
        <h3>Style</h3>
        <label className="field wide">
          <select
            value={connector.dash ? 'dashed' : 'solid'}
            onChange={(e) => onChange({ dash: e.target.value === 'dashed' })}
            aria-label="Line style"
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
          </select>
        </label>
        <p className="hint">Drag either end to attach it to something else.</p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete line  ⌫">
          Delete line
        </button>
      </footer>
    </section>
  );
}

/** A screen's height: following its page unless someone types one in. */
function HeightField({
  height,
  source,
  full,
  onHeight,
  onFit,
}: {
  height: number;
  source: HeightSource;
  full: number | undefined;
  onHeight: (height: number) => void;
  onFit: () => void;
}) {
  const [draft, setDraft] = useState(String(height));
  const commit = () => {
    const value = Number(draft);
    // Passing through the field without changing it mustn't stop the screen following its page.
    if (value === height) return;
    if (draft.trim() && Number.isFinite(value) && value > 0) onHeight(value);
    else setDraft(String(height));
  };
  return (
    <>
      <div className="height-row">
        <label className="field">
          <span>H</span>
          <input
            value={draft}
            inputMode="numeric"
            aria-label="Screen height"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </label>
        <button
          type="button"
          className={`text-btn${source === 'page' ? ' is-on' : ''}`}
          aria-pressed={source === 'page'}
          onClick={onFit}
          title={source === 'set' ? 'Follow the height of the page' : 'Measure the page again'}
        >
          Fit
        </button>
      </div>
      {full && (
        <p className="hint">
          The page is {full.toLocaleString('en')}px tall, so it scrolls in the screen. Type a height to see more.
        </p>
      )}
      {source === 'window' && (
        <p className="hint">This page sizes itself to the window, so it scrolls in the screen.</p>
      )}
    </>
  );
}
