import { memo, type PointerEvent, useCallback, useState, useSyncExternalStore } from 'react';
import { type FrameModel, frameLabel, MAX_FRAME_NAME } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import { BackMark } from './BackMark.tsx';
import { ClickAgain } from './ClickAgain.tsx';
import { DeafMark } from './DeafMark.tsx';
import { FontMark } from './FontMark.tsx';
import { frameHearing } from './frameHearing.ts';
import { type FrameOrigins, frameUrl } from './frameOrigins.ts';
import { HeldMark } from './HeldMark.tsx';
import { heldScreens } from './heldScreens.ts';
import { pageInLabel } from './labelPage.ts';
import { nudgeStyle, nudges } from './nudges.ts';
import { OptionTag } from './OptionTag.tsx';
import type { ChoiceRole } from './options.ts';
import { pickTitle } from './options.ts';
import { RestingMark } from './RestingMark.tsx';
import { restingScreens } from './restingScreens.ts';
import { SnapshotView } from './SnapshotView.tsx';
import { screenTabIndex } from './screenTabStop.ts';
import { dragStyle, useDragPlace, useDragSize } from './useItemDragView.ts';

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
  onReload: (frameId: string) => void;
  onPick: (frameId: string) => void;
  /** Back to the page a link followed on its last-seen snapshot left. */
  onSnapshotBack: (frameId: string) => void;
}

interface FrameViewProps {
  frame: FrameModel;
  width: number;
  height: number;
  active: boolean;
  connected: boolean;
  selected: boolean;
  /** Tab goes into its page (screenTabStop.ts). */
  tabStop: boolean;
  linkTarget: boolean;
  /** It shows a dialog's height, so it's drawn over the screens around it (Stage.css `.is-layered`). */
  layered?: boolean;
  shield: boolean;
  /** Claude is working on the screen as a whole. */
  working: boolean;
  origins: FrameOrigins;
  /** Its part in a choice between options, if any. */
  choice?: ChoiceRole;
  /** Its part in a choice that can be decided now: not while Claude is still drawing the options (`pickRole`). */
  pick?: ChoiceRole;
  events: FrameEvents;
}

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
function FrameLabel({ frame, width, height, connected, choice, pick, events }: FrameLabelProps) {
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

interface LiveFrameProps {
  frame: FrameModel;
  connected: boolean;
  tabStop: boolean;
  origins: FrameOrigins;
  events: FrameEvents;
}

/**
 * A screen's live page. It is there while the screen is, and not while the screen rests (restingScreens.ts), so a
 * resting screen costs the board no page: the one that comes back loads the screen's page as it is now.
 */
function LiveFrame({ frame, connected, tabStop, origins, events }: LiveFrameProps) {
  // The page navigates itself (links, history); later path changes come from
  // the shell replacing the location, so src stays what it was at mount.
  const [src] = useState(frameUrl(origins, frame.path));
  const ref = useCallback((el: HTMLIFrameElement | null) => events.register(frame.id, el), [frame.id, events]);
  // Its page's window made taller than the screen for a moment, to see whether the page sizes itself to it (screenWatch.ts).
  const nudge = useSyncExternalStore(nudges.subscribe, () => nudges.get(frame.id));
  const through = useSyncExternalStore(frameHearing.subscribe, () => frameHearing.isLetThrough(frame.id));
  return (
    <iframe
      ref={ref}
      src={src}
      title={`${frameLabel(frame)} ${frame.path}`}
      // The page runs as itself on its own origin, but can't take the canvas with it by navigating the top window.
      sandbox={PAGE_SANDBOX}
      tabIndex={screenTabIndex(tabStop)}
      // Until its inspector answers, nothing in the page can hand the wheel back: the board takes the pointer, unless
      // the person said to use it anyway (DeafMark.tsx).
      className={connected || through ? undefined : 'is-unheard'}
      style={nudgeStyle(nudge)}
      onLoad={() => {
        // Whatever loaded, it holds nothing yet; a page with the inspector says so when it does.
        heldScreens.set(frame.id, false);
        // And it must answer, or the board takes the pointer from it (frameHearing.ts).
        frameHearing.loaded(frame.id);
        events.onLoad(frame.id);
      }}
    />
  );
}

/** One screen on the board: its label and its page. The edge that sets its height is FrameEdge.tsx. */
export const FrameView = memo(function FrameView(props: FrameViewProps) {
  const { frame, width, active, connected, selected, linkTarget, shield, choice, pick, events } = props;
  // Its height as its edge (FrameEdge.tsx) is dragged: on the board once it's let go.
  const height = useDragSize(frame.id) ?? props.height;
  const resting = useSyncExternalStore(restingScreens.subscribe, () => restingScreens.isResting(frame.id));
  const dragged = dragStyle(useDragPlace(frame.id), frame.x, frame.y);
  return (
    <div
      data-canvas-item={`frame:${frame.id}`}
      className={`device${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}${props.layered ? ' is-layered' : ''}${resting ? ' is-resting' : ''}`}
      style={{ left: frame.x, top: frame.y, width, height, ...dragged }}
    >
      <FrameLabel
        frame={frame}
        width={width}
        height={height}
        connected={connected}
        choice={choice}
        pick={pick}
        events={events}
      />
      {!resting && (
        <LiveFrame
          frame={frame}
          connected={connected}
          tabStop={props.tabStop}
          origins={props.origins}
          events={events}
        />
      )}
      <SnapshotView frame={frame} connected={connected} origins={props.origins} />
      <ClickAgain frameId={frame.id} />
      {props.working && <div className="device-working" aria-hidden="true" />}
      {shield && <div className="shield" />}
    </div>
  );
});
