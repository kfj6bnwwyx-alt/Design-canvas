import { useState } from 'react';
import { type FrameModel, frameLabel, MAX_FRAME_NAME } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import { BackMark } from './BackMark.tsx';
import { DeafMark } from './DeafMark.tsx';
import { FontMark } from './FontMark.tsx';
import type { FrameEvents } from './FrameView.tsx';
import { HeldMark } from './HeldMark.tsx';
import { pageInLabel } from './labelPage.ts';
import { OptionTag } from './OptionTag.tsx';
import type { ChoiceRole } from './options.ts';
import { pickTitle } from './options.ts';
import { RestingMark } from './RestingMark.tsx';

interface FrameLabelProps {
  frame: FrameModel;
  width: number;
  height: number;
  connected: boolean;
  choice?: ChoiceRole;
  /** Its part in a choice that can be decided now: not while Claude is still drawing the options (`pickRole`). */
  pick?: ChoiceRole;
  events: FrameEvents;
}

/** A screen's name bar: drag it to move the screen, double-click to rename, and its part in a choice. */
export function FrameLabel({ frame, width, height, connected, choice, pick, events }: FrameLabelProps) {
  // The name before renaming, to go back to on Esc; null when not renaming.
  const [renaming, setRenaming] = useState<string | null>(null);
  const label = frameLabel(frame);
  const page = pageInLabel(frame);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its name is also in the panel
    <div
      className="device-label"
      onPointerDown={(e) => events.onLabelPointerDown(e, frame)}
      onDoubleClick={() => setRenaming(frame.variant?.name ?? frame.name ?? '')}
      title={`Double-click to rename, drag to move · ${frame.path}`}
    >
      <span className={`dot${connected ? ' on' : ''}`} />
      {draftSlug(frame.path) && !frame.optionOf && <span className="device-draft">Draft</span>}
      {frame.ready && <span className="device-ready">Ready</span>}
      <HeldMark frameId={frame.id} />
      <RestingMark frameId={frame.id} />
      <BackMark frameId={frame.id} path={frame.path} onBack={events.onSnapshotBack} />
      <DeafMark frameId={frame.id} connected={connected} onReload={events.onReload} />
      {frame.optionOf && choice === 'option' && <OptionTag frame={frame} />}
      <FontMark frameId={frame.id} />
      {renaming !== null ? (
        <input
          className="device-name-input"
          // biome-ignore lint/a11y/noAutofocus: double-clicking a name starts typing in it
          autoFocus
          aria-label="Screen name"
          placeholder="Name of screen"
          spellCheck={false}
          maxLength={MAX_FRAME_NAME}
          value={frame.variant?.name ?? frame.name ?? ''}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => events.onRename(frame.id, e.target.value)}
          onBlur={() => setRenaming(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              events.onRename(frame.id, renaming);
              e.currentTarget.blur();
            }
          }}
        />
      ) : frame.variant ? (
        <span className="variant-name">{label}</span>
      ) : (
        <>
          <span className="device-name">{label}</span>
          {page && <span className="device-path">{page}</span>}
        </>
      )}
      {/* In a choice, the room goes to the name and the button. */}
      {!pick && (
        <span className="device-meta">
          {Math.round(width)}×{Math.round(height)}
        </span>
      )}
      {pick && (
        <button
          type="button"
          className={`device-pick${pick === 'source' ? ' is-keep' : ''}`}
          title={pickTitle(pick, frame)}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => events.onPick(frame.id)}
        >
          {pick === 'source' ? 'Keep this' : 'Pick this'}
        </button>
      )}
    </div>
  );
}
