import { type PointerEvent, useRef } from 'react';

const SCRUB_PX_PER_STEP = 4;

interface Options {
  disabled?: boolean;
  /** Where scrubbing starts. */
  from: () => number;
  /** A number `steps` from `value`, as the field steps. */
  stepBy: (value: number, steps: number) => number;
  /** Scrubbing has got to this number. */
  onStep: (n: number) => void;
}

/** Dragging a field's label sideways steps its value, as in Figma (Shift: ×10). Returns the label's handlers. */
export function useScrubLabel({ disabled, from, stepBy, onStep }: Options) {
  const scrub = useRef<{ x: number; start: number; last: number } | null>(null);
  const end = () => {
    scrub.current = null;
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => {
      if (disabled) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const start = from();
      scrub.current = { x: e.clientX, start, last: start };
    },
    onPointerMove: (e: PointerEvent<HTMLSpanElement>) => {
      const s = scrub.current;
      if (!s) return;
      const steps = Math.trunc((e.clientX - s.x) / SCRUB_PX_PER_STEP) * (e.shiftKey ? 10 : 1);
      const next = stepBy(s.start, steps);
      if (next !== s.last) {
        s.last = next;
        onStep(next);
      }
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}
