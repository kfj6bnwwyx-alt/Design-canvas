import { useCallback, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { View } from '../model/viewport.ts';
import { busy, closeOpenMenus, type Held, handOnFocus, holdSpot, leaveDraft, pressHold } from './barFocus.ts';
import type { BarSize } from './elementBar.ts';
import { useLatest } from './useLatest.ts';

const sizeOf = (el: HTMLElement): BarSize => ({ width: el.offsetWidth, height: el.offsetHeight });

const same = (a: BarSize, b: BarSize) => a.width === b.width && a.height === b.height;

/**
 * The stage's size, watched: dragging a panel's grabber changes it with nothing of the board drawn again, and only the
 * bar then has to move.
 */
function useStageSize(stage: HTMLElement): BarSize {
  const [size, setSize] = useState<BarSize>(() => ({ width: stage.clientWidth, height: stage.clientHeight }));
  useLayoutEffect(() => {
    const measure = () =>
      setSize((now) => {
        const next = { width: stage.clientWidth, height: stage.clientHeight };
        return same(now, next) ? now : next;
      });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(stage);
    return () => watch.disconnect();
  }, [stage]);
  return size;
}

/**
 * The size of the name over a screen, as it is drawn: the zoom hides parts of it (zoomStyle.ts), and it keeps its
 * size on screen, so its layout size is the size it has there.
 */
export function useNameSize(stage: HTMLElement, frameId: string): BarSize | null {
  const [size, setSize] = useState<BarSize | null>(null);
  useLayoutEffect(() => {
    const name = stage.querySelector<HTMLElement>(
      `[data-canvas-item="${CSS.escape(`frame:${frameId}`)}"] .device-label`,
    );
    if (!name) return setSize(null);
    const measure = () => setSize((now) => (now && same(now, sizeOf(name)) ? now : sizeOf(name)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(name);
    return () => watch.disconnect();
  }, [stage, frameId]);
  return size;
}

/**
 * Where the bar goes, from its own measured size and the stage's. It stays put while someone is in it or presses on it,
 * unless the board or the stage moves or the element is scrolled; its open lists close then, and its focus is handed on as it goes.
 */
export function useBarSpot(
  stage: HTMLElement,
  view: View,
  scrolls: number,
  spotFor: (stage: BarSize, bar: BarSize) => Held['spot'] | null,
  stays: () => boolean,
) {
  const stageSize = useStageSize(stage);
  const [bar, setBar] = useState<BarSize>({ width: 0, height: 0 });
  const node = useRef<HTMLDivElement | null>(null);
  const latestStays = useLatest(stays);
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      node.current = el;
      if (!el) return;
      const measure = () => setBar((now) => (same(now, sizeOf(el)) ? now : sizeOf(el)));
      measure();
      const watch = new ResizeObserver(measure);
      watch.observe(el);
      return () => {
        // Still in the document here, so the focus can be seen before it falls to the body.
        leaveDraft(el, () => latestStays.current());
        handOnFocus(el);
        watch.disconnect();
        node.current = null;
      };
    },
    [latestStays],
  );

  const at = `${view.x} ${view.y} ${view.z} ${stageSize.width} ${stageSize.height} ${scrolls}`;
  const held = useRef<Held | null>(null);
  const wanted = spotFor(stageSize, bar);
  // Drawn again on release: what was held goes to where it now belongs, rather than at the next thing drawn.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [press] = useState(() => pressHold(redraw));
  held.current = holdSpot(held.current, at, wanted, press.held() || busy(node.current));

  const last = useRef(at);
  useLayoutEffect(() => {
    if (last.current === at) return;
    last.current = at;
    if (node.current) closeOpenMenus(node.current);
  }, [at]);

  // Drawn again once the focus has left it, so a bar held over nothing goes. A moment later, since the focus has yet
  // to land, and a bar that goes mustn't be taken out from under the blur.
  const onLeave = (e: { currentTarget: Element; relatedTarget: EventTarget | null }) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTimeout(redraw);
  };

  // Not shown until it has been measured: centred on a width of nothing it would be seen to jump.
  const spot = held.current && { ...held.current.spot, placed: bar.width > 0 };
  return { ref, spot, height: bar.height, onPress: press.press, onLeave };
}
