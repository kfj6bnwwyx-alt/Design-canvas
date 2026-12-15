import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  clampSize,
  DOCK_VARS,
  type DockKind,
  draggedSize,
  keyedSize,
  type Limits,
  limitsFor,
  loadSizes,
  saveSize,
  type WindowSize,
} from './panelSizes.ts';
import { trackPointer } from './pointerDrag.ts';

const windowSize = (): WindowSize => ({ width: window.innerWidth, height: window.innerHeight });

export interface DockSizeApi {
  size: number;
  limits: Limits;
  dragging: boolean;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
}

/**
 * One panel's size, kept in a CSS custom property on the root so that a drag moves the layout through the
 * stylesheet and re-renders only the grabber. Saved per browser when a drag, a key or a double-click ends.
 */
export function useDockSize(kind: DockKind): DockSizeApi {
  const [win, setWin] = useState<WindowSize>(windowSize);
  const [saved, setSaved] = useState(() =>
    clampSize(kind, loadSizes()[kind] ?? limitsFor(kind, windowSize()).initial, windowSize()),
  );
  const [dragging, setDragging] = useState(false);
  const limits = limitsFor(kind, win);
  const size = clampSize(kind, saved, win);
  const latest = useRef({ size, win });
  latest.current = { size, win };

  useEffect(() => {
    const onResize = () => setWin(windowSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty(DOCK_VARS[kind], `${size}px`);
  }, [kind, size]);

  const set = useCallback(
    (next: number) => {
      setSaved(next);
      saveSize(kind, next === limitsFor(kind, windowSize()).initial ? null : next);
    },
    [kind],
  );

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = latest.current.size;
    const from = kind === 'activity' ? e.clientY : e.clientX;
    setDragging(true);
    let last = start;
    trackPointer(
      e,
      (ev) => {
        last = draggedSize(kind, start, from, kind === 'activity' ? ev.clientY : ev.clientX, latest.current.win);
        setSaved(last);
      },
      () => {
        setDragging(false);
        set(last);
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const next = keyedSize(kind, e.key, e.shiftKey, latest.current.size, latest.current.win);
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    set(next);
  };

  const onDoubleClick = () => set(limitsFor(kind, windowSize()).initial);

  return { size, limits, dragging, onPointerDown, onKeyDown, onDoubleClick };
}
