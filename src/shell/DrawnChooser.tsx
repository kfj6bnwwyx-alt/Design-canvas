import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { FrameModel } from './board.ts';
import { chooserSpot } from './chooserSpot.ts';
import type { Drawn } from './drawnSize.ts';
import { NewScreenForm } from './NewScreenForm.tsx';
import { screenDraw } from './screenDraw.ts';
import { useMeasuredHeight } from './useMeasuredHeight.ts';
import type { NewScreenApi } from './useNewScreen.ts';
import { useOutsideClose } from './useOutsideClose.ts';
import type { View } from './viewport.ts';

/** `.new-screen` and its box round it (NewScreen.css). */
const FORM_WIDTH = 298;
/** Until it's been measured. */
const FORM_HEIGHT = 130;

interface Props {
  frames: FrameModel[];
  view: View;
  stage: HTMLElement | null;
  newScreen: NewScreenApi;
}

/** What the screen just drawn shows: a form in its rectangle. A press outside it, or Esc, drops the rectangle. */
export function DrawnChooser(props: Props) {
  const pending = useSyncExternalStore(screenDraw.subscribe, screenDraw.pending);
  return pending?.phase === 'chosen' ? <Chooser {...props} drawn={pending.drawn} /> : null;
}

function Chooser({ frames, view, stage, newScreen, drawn }: Props & { drawn: Drawn }) {
  const ref = useOutsideClose(true, screenDraw.clear);
  const [measure, height] = useMeasuredHeight(FORM_HEIGHT);
  const box = useRef<HTMLDivElement>(null);

  // A new rectangle: the keyboard starts in what it asks.
  useEffect(() => {
    if (drawn) box.current?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true });
  }, [drawn]);

  if (!stage) return null;
  const size = { width: stage.clientWidth, height: stage.clientHeight };
  const spot = chooserSpot(drawn.box, view, size, { width: FORM_WIDTH, height });
  return (
    // Presses here don't select or pan the board behind it.
    <div ref={ref} className="new-screen-at" style={spot} onPointerDown={(e) => e.stopPropagation()}>
      <div ref={measure}>
        <div ref={box} role="dialog" aria-label="New screen">
          <NewScreenForm
            frames={frames}
            noApp={newScreen.noApp}
            unavailable={newScreen.unavailable}
            onPage={(path) => {
              screenDraw.clear();
              newScreen.addPage(drawn, path);
            }}
            onDraft={(prompt) => {
              screenDraw.clear();
              void newScreen.addDraft(drawn, prompt);
            }}
          />
        </div>
      </div>
    </div>
  );
}
