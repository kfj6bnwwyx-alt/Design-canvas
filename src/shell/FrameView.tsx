import { memo, type PointerEvent, useCallback, useState } from 'react';
import { draftSlug } from '../shared/drafts.ts';
import { type FrameModel, frameLabel, MAX_FRAME_NAME } from './board.ts';
import { frameHearing } from './frameHearing.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import { HeldMark } from './HeldMark.tsx';
import { heldScreens } from './heldScreens.ts';
import type { ChoiceRole } from './options.ts';
import { SnapshotView } from './SnapshotView.tsx';
import { dragStyle, useDragPlace } from './useItemDragView.ts';

const PAGE_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';

/** What a screen tells the board. One object for the board's whole life, so a screen redraws only for what it shows. */
export interface FrameEvents {
  register: (frameId: string, el: HTMLIFrameElement | null) => void;
  onLoad: (frameId: string) => void;
  onLabelPointerDown: (e: PointerEvent<HTMLElement>, frame: FrameModel) => void;
  onRename: (frameId: string, name: string) => void;
  onHeightPointerDown: (e: PointerEvent<HTMLElement>, frame: FrameModel, height: number) => void;
  onFit: (frameId: string) => void;
  onPick: (frameId: string) => void;
}

interface FrameViewProps {
  frame: FrameModel;
  width: number;
  height: number;
  active: boolean;
  connected: boolean;
  selected: boolean;
  linkTarget: boolean;
  shield: boolean;
  /** Claude is working on the screen as a whole. */
  working: boolean;
  origins: FrameOrigins;
  /** The bottom edge sets the height; off when the tool in hand has its own use for the edge. */
  resizable: boolean;
  /** Its part in a choice between options, if any. */
  choice?: ChoiceRole;
  events: FrameEvents;
}

interface FrameLabelProps {
  frame: FrameModel;
  width: number;
  height: number;
  connected: boolean;
  choice?: ChoiceRole;
  events: FrameEvents;
}

/** A screen's name bar: drag it to move the screen, double-click to rename, and its part in a choice. */
function FrameLabel({ frame, width, height, connected, choice, events }: FrameLabelProps) {
  // The name before renaming, to go back to on Esc; null when not renaming.
  const [renaming, setRenaming] = useState<string | null>(null);
  const label = frameLabel(frame);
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
      {frame.optionOf && choice === 'option' && <span className="device-option">Option</span>}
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
        <span className="device-name">{label}</span>
      )}
      {/* In a choice, the room goes to the name and the button. */}
      {!choice && (
        <span className="device-meta">
          {Math.round(width)}×{Math.round(height)}
        </span>
      )}
      {choice && (
        <button
          type="button"
          className={`device-pick${choice === 'source' ? ' is-keep' : ''}`}
          title={
            choice === 'source' ? 'Keep this as it is and remove the options' : 'Keep this one and remove the others'
          }
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => events.onPick(frame.id)}
        >
          {choice === 'source' ? 'Keep this' : 'Pick this'}
        </button>
      )}
    </div>
  );
}

/** One screen on the board: its label, its page, and the edge that sets its height. */
export const FrameView = memo(function FrameView(props: FrameViewProps) {
  const { frame, width, height, active, connected, selected, linkTarget, shield, choice, events } = props;
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(frameUrl(props.origins, frame.path));
  const ref = useCallback((el: HTMLIFrameElement | null) => events.register(frame.id, el), [frame.id, events]);
  const dragged = dragStyle(useDragPlace(frame.id), frame.x, frame.y);
  return (
    <div
      data-canvas-item={`frame:${frame.id}`}
      className={`device${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}`}
      style={{ left: frame.x, top: frame.y, width, height, ...dragged }}
    >
      <FrameLabel frame={frame} width={width} height={height} connected={connected} choice={choice} events={events} />
      <iframe
        ref={ref}
        src={src}
        title={`${frameLabel(frame)} ${frame.path}`}
        // The page runs as itself on its own origin, but can't take the canvas with it by navigating the top window.
        sandbox={PAGE_SANDBOX}
        // Until its inspector answers, nothing in the page can hand the wheel back: the board takes the pointer.
        className={connected ? undefined : 'is-unheard'}
        onLoad={() => {
          // Whatever loaded, it holds nothing yet; a page with the inspector says so when it does.
          heldScreens.set(frame.id, false);
          // And it must answer, or the board takes the pointer from it (frameHearing.ts).
          frameHearing.loaded(frame.id);
          events.onLoad(frame.id);
        }}
      />
      <SnapshotView frame={frame} connected={connected} origins={props.origins} />
      {props.working && <div className="device-working" aria-hidden="true" />}
      {shield && <div className="shield" />}
      {props.resizable && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a drag handle; the panel has the same control as a field
        <div
          className="device-height"
          title="Drag to change the height, double-click to fit the page"
          onPointerDown={(e) => events.onHeightPointerDown(e, frame, height)}
          onDoubleClick={() => events.onFit(frame.id)}
        />
      )}
    </div>
  );
});
