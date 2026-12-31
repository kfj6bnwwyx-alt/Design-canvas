import { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { applyWheel, type View } from '../model/viewport.ts';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import { PinRectStore } from '../shell/pins.ts';
import { useLatest } from '../shell/useLatest.ts';
import { takeKeysBack } from './boardKeys.ts';
import { draftOnScreen } from './commentDraft.ts';
import { pinsToFollow } from './followedPins.ts';
import { HoverWatch } from './hoverLeave.ts';
import type { ViewerKey } from './keys.ts';
import { endsToFollow } from './lineBoxes.ts';
import type { ScreenRegistry } from './registry.ts';
import { handleScreenMessage, heldWhileStepping, pagePointOnStage, type ScreenHandlers } from './screenMessages.ts';
import { linkedPages } from './screenPage.ts';
import { modeFor } from './tools.ts';
import { useHoverLeave } from './useHoverLeave.ts';
import { useScreenBridge } from './useScreenBridge.ts';
import { useToolInScreens } from './useToolInScreens.ts';
import type { ViewerStateApi } from './useViewerState.ts';
import { viewerWheel } from './viewerWheel.ts';

interface Options {
  published: PublishedBoard;
  state: ViewerStateApi;
  registry: ScreenRegistry;
  viewport: RefObject<HTMLElement | null>;
  setView: (update: (v: View) => View) => void;
  runKey: (key: ViewerKey) => void;
  setSpaceHeld: (down: boolean) => void;
  /** A screen is being stepped through. */
  stepping?: boolean;
  /** An element was picked: show its panel. */
  onInspected: () => void;
}

/**
 * Talking to the screens' inspectors: which are linked, the mode each is in, the element picked in one of them, the
 * comments started in them, and the boxes of the elements pins sit on.
 */
export function useInspecting(o: Options) {
  const { published, state, registry } = o;
  const pinRects = useMemo(() => new PinRectStore(), []);
  const handlers = useRef<ScreenHandlers | null>(null);
  const held = useLatest({
    stepping: o.stepping,
    pickedIn: state.element?.from === 'inspector' ? state.element.screen : null,
  });
  const onMessage = useCallback(
    (screen: string, msg: InspectorMessage) => {
      if (held.current.stepping && heldWhileStepping(msg, screen, held.current.pickedIn)) return;
      if (handlers.current) handleScreenMessage(screen, msg, handlers.current);
    },
    [held],
  );
  const bridge = useScreenBridge(registry, published.sources, onMessage);
  const { send } = bridge;
  const frames = published.board.frames;
  const pages = useMemo(
    () => linkedPages(frames, published.sources, bridge.links),
    [frames, published.sources, bridge.links],
  );
  const pageNow = (screen: string) => linkedPages(frames, published.sources, bridge.current())[screen];

  const hover = useMemo(() => new HoverWatch(), []);
  const latest = useLatest({ o, state });
  handlers.current = screenHandlers(latest, send, pageNow, pinRects, hover);

  useToolInScreens(state.tool, send, bridge.current);

  // A page may not hear the pointer leave: its mode again clears the hover box it would keep drawn.
  useHoverLeave(hover, (screen) => send(screen, { type: 'set-mode', mode: modeFor(latest.current.state.tool) }));

  // A screen that's no longer linked has no boxes to follow, and can't be asked to walk what was picked in it.
  const { elementGone } = state;
  const pickedIn = state.element?.from === 'inspector' ? state.element.screen : null;
  useEffect(() => {
    for (const screen of Object.keys(pinRects.get()))
      if (!Object.hasOwn(bridge.links, screen)) pinRects.set(screen, null);
    if (pickedIn !== null && !Object.hasOwn(bridge.links, pickedIn)) elementGone(pickedIn);
  }, [bridge.links, pinRects, pickedIn, elementGone]);

  // An element picked in one screen is the only one picked on the board: the screens that had the last let go of it.
  const { release, released } = state;
  useEffect(() => {
    if (!release.length) return;
    for (const screen of release) send(screen, { type: 'deselect' });
    released(release);
  }, [release, released, send]);

  const element = state.element;
  const clearElement = useCallback(() => {
    if (element?.from === 'inspector') send(element.screen, { type: 'deselect' });
    state.setElement(null);
  }, [element, send, state]);
  const walk = useCallback(
    (to: 'select-parent' | 'select-child') => {
      if (element?.from === 'inspector') send(element.screen, { type: to });
    },
    [element, send],
  );

  return { bridge, pages, pinRects, clearElement, walk };
}

type Latest = RefObject<{ o: Options; state: ViewerStateApi }>;

/** What each message from a screen does here. Reads the latest options and state, as messages arrive between renders. */
function screenHandlers(
  latest: Latest,
  send: ReturnType<typeof useScreenBridge>['send'],
  pageNow: (screen: string) => string | undefined,
  pinRects: PinRectStore,
  hover: HoverWatch,
): ScreenHandlers {
  const now = () => latest.current;
  return {
    ready: (screen) => {
      const { o, state } = now();
      const page = pageNow(screen);
      send(screen, { type: 'set-mode', mode: modeFor(state.tool) });
      const pins =
        page === undefined
          ? []
          : [...pinsToFollow(o.published.threads, page), ...endsToFollow(o.published.board, screen, page)];
      send(screen, { type: 'track-pins', pins });
      // A page that's loaded again has lost what was picked in it.
      state.elementGone(screen);
    },
    selected: (screen, element) => picked(now(), screen, element),
    measured: (screen, element) => now().state.elementMeasured(screen, element),
    deselected: (screen) => {
      const { state } = now();
      if (state.tool === 'inspect') takeKeysBack();
      state.elementGone(screen);
    },
    commentAt: (screen, at, element) => {
      const { o, state } = now();
      const frame = o.published.board.frames.find((f) => f.id === screen);
      const page = pageNow(screen);
      if (state.tool !== 'comment' || !frame || page === undefined) return;
      state.setDraft(draftOnScreen(frame, o.published.sources[screen], page, at, element));
    },
    pointerOver: (screen, onPage) => hover.heard(screen, onPage),
    pinRects: (screen, rects) => pinRects.set(screen, rects),
    wheel: (screen, forwarded, x, y) => {
      const { o } = now();
      // No more than a real wheel could give: the page could have made it up.
      const at = performance.now();
      const el = o.registry.get(screen);
      const wheel = viewerWheel.fromScreen(screen, el, forwarded, at);
      const frame = el?.getBoundingClientRect();
      const stage = o.viewport.current?.getBoundingClientRect();
      if (!wheel || !frame || !stage) return;
      o.setView((v) => {
        const p = pagePointOnStage(frame, stage, { x, y }, v.z);
        return applyWheel(v, wheel, p.x, p.y);
      });
      viewerWheel.moved(at, screen);
    },
    wheelKept: (screen) => viewerWheel.kept(screen, now().o.registry.get(screen), performance.now()),
    panBy: (dx, dy) => now().o.setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
    panKey: (down) => now().o.setSpaceHeld(down),
    key: (key) => now().o.runKey(key),
  };
}

/** An element picked in a screen. The state decides which screen had the last pick; the effect tells it to let go. */
function picked({ o, state }: { o: Options; state: ViewerStateApi }, screen: string, element: ElementSnapshot): void {
  if (state.tool !== 'inspect') return;
  state.pick(screen, element);
  o.onInspected();
  takeKeysBack();
}
