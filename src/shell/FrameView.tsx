import { type PointerEvent, useCallback, useState } from 'react';
import { draftSlug } from '../shared/drafts.ts';
import { type FrameModel, frameLabel, MAX_FRAME_NAME } from './board.ts';
import type { Size } from './camera.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import type { ChoiceRole } from './options.ts';

interface FrameViewProps {
  frame: FrameModel;
  size: Size;
  active: boolean;
  connected: boolean;
  selected: boolean;
  linkTarget: boolean;
  shield: boolean;
  /** Claude is working on the screen as a whole. */
  working: boolean;
  origins: FrameOrigins;
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  onLoad: (frameId: string) => void;
  onLabelPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onRename: (name: string) => void;
  /** Absent when the tool in hand has its own use for the edge. */
  onHeightPointerDown?: (e: PointerEvent<HTMLElement>) => void;
  onFit: () => void;
  /** Its part in a choice between options, if any. */
  choice?: ChoiceRole;
  onPick: () => void;
}

/** One screen on the board: its label, its page, and the edge that sets its height. */
export function FrameView(props: FrameViewProps) {
  const { frame, size, active, connected, selected, linkTarget, shield, register, onLabelPointerDown, onRename } =
    props;
  // The name before renaming, to go back to on Esc; null when not renaming.
  const [renaming, setRenaming] = useState<string | null>(null);
  const label = frameLabel(frame);
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(frameUrl(props.origins, frame.path));
  const ref = useCallback((el: HTMLIFrameElement | null) => register(frame.id, el), [frame.id, register]);
  return (
    <div
      className={`device${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}`}
      style={{ left: frame.x, top: frame.y, width: size.width, height: size.height }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its name is also in the panel */}
      <div
        className="device-label"
        onPointerDown={onLabelPointerDown}
        onDoubleClick={() => setRenaming(frame.variant?.name ?? frame.name ?? '')}
        title={`Double-click to rename, drag to move · ${frame.path}`}
      >
        <span className={`dot${connected ? ' on' : ''}`} />
        {draftSlug(frame.path) && !frame.optionOf && <span className="device-draft">Draft</span>}
        {frame.ready && <span className="device-ready">Ready</span>}
        {frame.optionOf && props.choice === 'option' && <span className="device-option">Option</span>}
        {renaming !== null ? (
          <input
            className="device-name-input"
            // biome-ignore lint/a11y/noAutofocus: double-clicking a name starts typing in it
            autoFocus
            aria-label="Screen name"
            placeholder="Name of frame"
            spellCheck={false}
            maxLength={MAX_FRAME_NAME}
            value={frame.variant?.name ?? frame.name ?? ''}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => onRename(e.target.value)}
            onBlur={() => setRenaming(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                onRename(renaming);
                e.currentTarget.blur();
              }
            }}
          />
        ) : frame.variant ? (
          <span className="variant-name">{label}</span>
        ) : (
          <span className="device-name">{label}</span>
        )}
        {/* In a choice, the room goes to the name and the button. */}
        {!props.choice && (
          <span className="device-meta">
            {Math.round(size.width)}×{Math.round(size.height)}
          </span>
        )}
        {props.choice && (
          <button
            type="button"
            className={`device-pick${props.choice === 'source' ? ' is-keep' : ''}`}
            title={
              props.choice === 'source'
                ? 'Keep this as it is and remove the options'
                : 'Keep this one and remove the others'
            }
            onPointerDown={(e) => e.stopPropagation()}
            onClick={props.onPick}
          >
            {props.choice === 'source' ? 'Keep this' : 'Pick this'}
          </button>
        )}
      </div>
      <iframe ref={ref} src={src} title={`${label} ${frame.path}`} onLoad={() => props.onLoad(frame.id)} />
      {props.working && <div className="device-working" aria-hidden="true" />}
      {shield && <div className="shield" />}
      {props.onHeightPointerDown && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a drag handle; the panel has the same control as a field
        <div
          className="device-height"
          title="Drag to change the height, double-click to fit the page"
          onPointerDown={props.onHeightPointerDown}
          onDoubleClick={props.onFit}
        />
      )}
    </div>
  );
}
