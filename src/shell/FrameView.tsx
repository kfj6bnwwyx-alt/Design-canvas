import { memo, type PointerEvent, type ReactNode, useSyncExternalStore } from 'react';
import type { FrameModel } from '../model/board.ts';
import { ClickAgain } from './ClickAgain.tsx';
import { FrameLabel } from './FrameLabel.tsx';
import type { FrameOrigins } from './frameOrigins.ts';
import { LiveFrame } from './LiveFrame.tsx';
import type { ChoiceRole } from './options.ts';
import { PartBoundary } from './PartBoundary.tsx';
import { restingScreens } from './restingScreens.ts';
import { SnapshotView } from './SnapshotView.tsx';
import { dragStyle, useDragPlace, useDragSize } from './useItemDragView.ts';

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
  /** The screen couldn't be drawn, so its page is no longer there (ScreenBoundary.tsx). */
  onPageGone: (frameId: string) => void;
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

/** Where its name bar was: above the screen. */
const atTheName = (words: ReactNode) => <div className="part-on-screen is-above">{words}</div>;

/** What lies over the page says it failed below the screen, never over the page's top. */
const belowIt = (words: ReactNode) => <div className="part-on-screen is-below">{words}</div>;

/**
 * One screen on the board: its label and its page. The edge that sets its height is FrameEdge.tsx. What is round the
 * page fails by itself, with the page outside those boundaries: it goes on running, and is never loaded again for them.
 */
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
      <PartBoundary name="The name bar" resetKey={frame} wrap={atTheName}>
        <FrameLabel
          frame={frame}
          width={width}
          height={height}
          connected={connected}
          choice={choice}
          pick={pick}
          events={events}
        />
      </PartBoundary>
      {!resting && (
        <LiveFrame
          frame={frame}
          connected={connected}
          tabStop={props.tabStop}
          origins={props.origins}
          events={events}
        />
      )}
      <PartBoundary name="The last-seen snapshot" resetKey={`${resting} ${frame.path}`} wrap={belowIt}>
        <SnapshotView frame={frame} connected={connected} origins={props.origins} />
      </PartBoundary>
      <PartBoundary name="The message on the screen" resetKey={frame} wrap={belowIt}>
        <ClickAgain frameId={frame.id} />
      </PartBoundary>
      {props.working && <div className="device-working" aria-hidden="true" />}
      {shield && <div className="shield" />}
    </div>
  );
});
