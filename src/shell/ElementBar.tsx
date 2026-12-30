import { tagGoesBelow } from '../shared/tagPlace.ts';
import type { BarAsk } from './AskBar.tsx';
import { BarFields } from './BarFields.tsx';
import { keepsDeletes } from './barFocus.ts';
import type { EditsDomain } from './domains.ts';
import { barFields, barSide, barSpot, shownPart } from './elementBar.ts';
import { type ElementEdits, elementInput, groupProps } from './elementFields.ts';
import { PreferredSide } from './menuSideContext.ts';
import { NewTokenContext } from './newTokenContext.ts';
import { turnAndFocus } from './panelFocus.ts';
import type { ElementSelection } from './selection.ts';
import { useBarSpot, useNameSize } from './useBarSpot.ts';
import { useDoubleClickTime } from './useDoubleClickTime.ts';
import type { PanelsApi } from './usePanels.ts';
import { useTokenChoices } from './useTokenChoices.ts';
import type { Box, View } from './viewport.ts';
import './ElementBar.css';

interface Props {
  sel: ElementSelection;
  /** The element's box on the board, and its screen's, in world px. */
  box: Box;
  screen: Box;
  view: View;
  /** How often the page has scrolled the element (selectionRect.ts): the bar goes with it, in use or not. */
  scrolls: number;
  stage: HTMLElement;
  edits: ElementEdits & Pick<EditsDomain, 'tokens'>;
  panels: Pick<PanelsApi, 'showRight'>;
  /** How to open the box for asking Claude; null where Claude can't run. */
  ask: BarAsk | null;
  /** Whether what was picked is still there to be written to, asked after the bar has gone. */
  stays: () => boolean;
}

/** The everyday controls at a picked element (docs/plan-layout.md). */
export function ElementBar({ sel, box, screen, view, scrolls, stage, edits, panels, ask, stays }: Props) {
  const choices = useTokenChoices(edits.tokens, sel.frameId, sel.el.partTokens);
  const group = groupProps(elementInput(sel, edits, choices));
  // By the part of the element its screen shows: none of it, no bar.
  const part = shownPart(box, screen);
  const justShown = useDoubleClickTime();
  const nameSize = useNameSize(stage, sel.frameId);
  const name = nameSize ? { screen, size: nameSize } : undefined;
  const tagBelow = tagGoesBelow(box.y - screen.y);
  const { ref, spot, height, onPress, onLeave } = useBarSpot(
    stage,
    view,
    scrolls,
    (stageSize, bar) => part && barSpot(part, view, stageSize, bar, name, tagBelow),
    stays,
  );
  if (!spot) return null;
  // Its lists open away from the element, so that what they change stays in view.
  const side = part ? barSide(spot.top, height, part, view) : undefined;
  // Inside its element it has come up where the pick was clicked, and a second click there is the page's: it edits a
  // draft's text. Elsewhere it is never under that click.
  const deaf = justShown && !side;
  const showControls = () => turnAndFocus(() => panels.showRight('controls'), '.panel-tabs [aria-selected="true"]');
  return (
    <div
      ref={ref}
      className="element-bar"
      role="group"
      aria-label="Quick controls"
      style={{
        left: spot.left,
        top: spot.top,
        ...(!spot.placed && { visibility: 'hidden' }),
        ...(deaf && { pointerEvents: 'none' }),
      }}
      // A button or field of the bar keeps the focus through a press on the rest of it (fieldFocus.ts).
      data-let-go=""
      // Presses here are the bar's: the board behind would pan, or let go of the selection.
      onPointerDown={(e) => {
        e.stopPropagation();
        onPress();
      }}
      onBlur={onLeave}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      // The browser's own default for a press on a bare part of the bar would drop the focus to the body.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      onKeyDown={(e) => {
        if (keepsDeletes(e)) e.stopPropagation();
      }}
    >
      <PreferredSide value={side}>
        <NewTokenContext value={edits.tokens}>
          <BarFields fields={barFields(sel.el)} group={group} ask={ask} onAllControls={showControls} />
        </NewTokenContext>
      </PreferredSide>
    </div>
  );
}
