// The screen shown alone: everything else dimmed, a list of the screens at the left and the controls below. Shared by
// the shell and the published viewer, so it takes plain props.

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Box } from '../model/viewport.ts';
import { normalizeWheel } from '../shared/input.ts';
import { keepTabIn } from './focusTrap.ts';
import { useKeepFocus } from './keepFocus.ts';
import { StepBar } from './StepBar.tsx';
import { StepOutline } from './StepOutline.tsx';
import { FingerScroll } from './stepDrag.ts';
import { holeOf } from './stepView.ts';
import { useView } from './useCamera.ts';
import { useLatest } from './useLatest.ts';
import type { StepApi } from './useStepThrough.ts';
import type { ViewStore } from './viewStore.ts';
import './StepThrough.css';

/** How far an arrow key moves a tall page, in px. */
const KEY_SCROLL = 80;

const KEYS: Record<string, (step: StepApi) => void> = {
  ArrowRight: (s) => s.by(1),
  PageDown: (s) => s.by(1),
  ArrowLeft: (s) => s.by(-1),
  PageUp: (s) => s.by(-1),
  Home: (s) => s.steps[0] && s.go(s.steps[0].id),
  End: (s) => s.go(s.steps[s.steps.length - 1]?.id ?? ''),
  ArrowUp: (s) => s.scroll(-KEY_SCROLL),
  ArrowDown: (s) => s.scroll(KEY_SCROLL),
  Escape: (s) => s.close(),
  p: (s) => s.close(),
  P: (s) => s.close(),
};

/** The focus is the dialog's: taken as it opens, and back from a screen's page or a control that can't keep it. */
function useStepFocus(dialog: React.RefObject<HTMLDivElement | null>, id: string | undefined, modal: boolean) {
  useKeepFocus(dialog);
  // As it opens, modal or not: what had the focus is going away with the interface, or is inside a screen.
  useEffect(() => dialog.current?.focus(), [dialog]);
  // Later, not modal (something beside it wants an answer), the focus may be out there, and stays there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each step too, since it can disable the focused button
  useEffect(() => {
    const active = document.activeElement;
    const lost =
      active === null || active === document.body || (active instanceof HTMLButtonElement && active.disabled);
    if (lost || (modal && !dialog.current?.contains(active))) dialog.current?.focus();
  }, [dialog, id, modal]);
  useEffect(() => {
    // Focus going into a screen blurs the window; it's in the iframe once the blur is over.
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement?.tagName === 'IFRAME') dialog.current?.focus();
      });
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [dialog]);
}

/** The wheel moves a tall page, and never zooms the browser. The list of screens scrolls itself. */
function useStepWheel(dialog: React.RefObject<HTMLDivElement | null>, scroll: (dy: number) => void) {
  const latest = useLatest(scroll);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { dy, zoom } = normalizeWheel(e);
      if (!zoom && e.target instanceof Element && e.target.closest('.step-outline')) return;
      e.preventDefault();
      latest.current(dy);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [dialog, latest]);
}

/** A finger on the stage moves a tall page. The list and the bar are left to themselves. */
function useStepDrag(scroll: (dy: number) => void) {
  const [drag] = useState(() => new FingerScroll());
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || (e.target as Element).closest('.step-outline, .step-bar')) return;
    drag.down(e.pointerId, e.clientY);
  };
  const onPointerMove = (e: PointerEvent) => {
    const dy = drag.move(e.pointerId, e.clientY);
    if (dy) scroll(dy);
  };
  const onPointerUp = (e: PointerEvent) => drag.up(e.pointerId);
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
}

interface Props {
  step: StepApi;
  /** The shown screen on the stage, in stage px: what isn't dimmed. */
  hole: Box | null;
  /** False while something beside the stage can be used too. */
  modal?: boolean;
}

export function StepThrough({ step, hole, modal = true }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const { current, steps } = step;
  useStepFocus(dialog, current?.id, modal);
  useStepWheel(dialog, step.scroll);
  const drag = useStepDrag(step.scroll);
  const at = steps.findIndex((s) => s.id === current?.id);

  const onKeyDown = (e: KeyboardEvent) => {
    // Nothing pressed in here reaches the board's shortcuts.
    e.stopPropagation();
    // Not modal, Tab goes on out to what else can be used.
    if (modal && dialog.current && keepTabIn(dialog.current, e)) return e.preventDefault();
    const act = !(e.metaKey || e.ctrlKey || e.altKey) && Object.hasOwn(KEYS, e.key) && KEYS[e.key];
    if (!act) return;
    e.preventDefault();
    // A held P closes it once, as it opens it once; held arrows go on stepping.
    if (e.repeat && e.key.toLowerCase() === 'p') return;
    act(step);
  };

  return (
    <div
      ref={dialog}
      className="step-through"
      role="dialog"
      aria-modal={modal}
      aria-label="Step through"
      data-over-board
      tabIndex={-1}
      onKeyDown={onKeyDown}
      {...drag}
      // Nor its clipboard: a ⌘V in here mustn't put a screen on the board.
      onCopy={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <div
        className={hole ? 'step-hole' : 'step-hole is-none'}
        style={hole ? { left: hole.x, top: hole.y, width: hole.width, height: hole.height } : undefined}
      />
      {step.outline && <StepOutline steps={steps} currentId={current?.id} onPick={step.go} />}
      <StepBar label={current?.label ?? ''} at={at} count={steps.length} by={step.by} close={step.close} />
    </div>
  );
}

/** The dialog with its hole following the camera: only this is drawn again as it moves. */
export function StepThroughAt({ step, store, modal }: { step: StepApi; store: ViewStore; modal?: boolean }) {
  const view = useView(store);
  return <StepThrough step={step} hole={step.box && holeOf(step.box, view)} modal={modal} />;
}
