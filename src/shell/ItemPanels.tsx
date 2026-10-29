import { useState } from 'react';
import { deviceOf, type FrameModel, MAX_VARIANT_NAME, STICKY_COLORS, type Sticky, type StickyColor } from './board.ts';
import { CopyName } from './CopyName.tsx';
import { ReloadIcon } from './icons.tsx';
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
  onDelete: () => void;
  onDuplicateVariant: () => void;
  onRenameVariant: (name: string) => void;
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
  onDelete,
  onDuplicateVariant,
  onRenameVariant,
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
          {device.width}×{device.height}
        </span>
      </header>
      <CopyName key={name} name={name} signal={copySignal} />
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
                {d.name} {d.width}×{d.height}
              </option>
            ))}
          </select>
        </label>
      </div>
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

interface StickyProps {
  sticky: Sticky;
  onColor: (color: StickyColor) => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** Properties of the selected sticky note. */
export function StickyPanel({ sticky, onColor, onEdit, onDelete }: StickyProps) {
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Sticky note</span>
      </header>
      <div className="group">
        <h3>Colour</h3>
        <div className="swatches" role="radiogroup" aria-label="Note colour">
          {STICKY_COLORS.map((c) => (
            <button
              type="button"
              key={c}
              role="radio"
              aria-checked={c === sticky.color}
              className={`swatch-dot ${c}${c === sticky.color ? ' on' : ''}`}
              onClick={() => onColor(c)}
              aria-label={c}
              title={c}
            />
          ))}
        </div>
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
