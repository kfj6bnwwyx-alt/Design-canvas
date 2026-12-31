import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { Drawn } from '../model/drawnSize.ts';
import type { Point } from '../model/shapes.ts';
import type { View } from '../model/viewport.ts';
import { askSpot } from './askTarget.ts';
import { chooserSpot } from './chooserSpot.ts';
import { NewScreenForm } from './NewScreenForm.tsx';
import { floating, PartBoundary } from './PartBoundary.tsx';
import { screenDraw } from './screenDraw.ts';
import { useMeasuredHeight } from './useMeasuredHeight.ts';
import type { NewScreenApi } from './useNewScreen.ts';
import { useOutsideClose } from './useOutsideClose.ts';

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

/**
 * What the screen just drawn shows: a form in its rectangle, or, for one asked for by right-click, at that spot with its
 * size to choose. A press outside it, or Esc, drops the rectangle.
 */
export function DrawnChooser(props: Props) {
  const pending = useSyncExternalStore(screenDraw.subscribe, screenDraw.pending);
  if (pending?.phase !== 'chosen') return null;
  const { drawn, anchor, why } = pending;
  return (
    // Drawn again for another rectangle: that is the one thing here that stays the same between renders.
    <PartBoundary name="The new screen form" resetKey={pending} wrap={floating}>
      <Chooser {...props} drawn={drawn} anchor={anchor} why={why} />
    </PartBoundary>
  );
}

type ChooserProps = Props & { drawn: Drawn; anchor?: Point; why?: string | null };

function Chooser({ frames, view, stage, newScreen, drawn, anchor, why }: ChooserProps) {
  const ref = useOutsideClose(true, screenDraw.clear);
  const [measure, height] = useMeasuredHeight(FORM_HEIGHT);
  const box = useRef<HTMLDivElement>(null);

  // A new rectangle, or a new spot: the keyboard starts in what it asks. Changing the size keeps the keyboard where it is.
  const asked = anchor ?? drawn;
  useEffect(() => {
    if (asked) box.current?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  }, [asked]);

  if (!stage) return null;
  const size = { width: stage.clientWidth, height: stage.clientHeight };
  // By right-click the form stays by the spot, whatever size is chosen.
  const spot = anchor
    ? askSpot({ ...anchor, width: 0, height: 0 }, view, size, height, FORM_WIDTH)
    : chooserSpot(drawn.box, view, size, { width: FORM_WIDTH, height });
  return (
    // Presses here don't select or pan the board behind it.
    <div ref={ref} className="new-screen-at" style={spot} onPointerDown={(e) => e.stopPropagation()}>
      <div ref={measure}>
        <div ref={box} role="dialog" aria-label="New screen">
          <NewScreenForm
            key={anchor && `${anchor.x},${anchor.y}`}
            frames={frames}
            sizeFrom={anchor && drawn.device}
            onSize={anchor && ((chosen) => newScreen.resizeHere(anchor, chosen))}
            why={why}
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
