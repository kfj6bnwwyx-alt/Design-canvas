import type { BarAsk } from './AskBar.tsx';
import { BarFields } from './BarFields.tsx';
import { keepsDeletes } from './barFocus.ts';
import type { EditsDomain } from './domains.ts';
import { barFields, barSpot } from './elementBar.ts';
import { type ElementEdits, elementInput, groupProps } from './elementFields.ts';
import { turnAndFocus } from './panelFocus.ts';
import type { ElementSelection } from './selection.ts';
import { useBarSpot } from './useBarSpot.ts';
import type { PanelsApi } from './usePanels.ts';
import { useTokenChoices } from './useTokenChoices.ts';
import type { Box, View } from './viewport.ts';
import './ElementBar.css';

interface Props {
  sel: ElementSelection;
  /** The element's box on the board, in world px. */
  box: Box;
  view: View;
  stage: HTMLElement;
  edits: ElementEdits & Pick<EditsDomain, 'tokens'>;
  panels: Pick<PanelsApi, 'showRight'>;
  /** How to open the box for asking Claude; null where Claude can't run. */
  ask: BarAsk | null;
}

/** The everyday controls at a picked element (SPEC.md, "The bar at the element"). */
export function ElementBar({ sel, box, view, stage, edits, panels, ask }: Props) {
  const choices = useTokenChoices(edits.tokens.rows, sel.el.partTokens);
  const group = groupProps(elementInput(sel, edits, choices));
  const { ref, spot } = useBarSpot(stage, view, (stageSize, bar) => barSpot(box, view, stageSize, bar));
  if (!spot) return null;
  const showControls = () => turnAndFocus(() => panels.showRight('controls'), '.panel-tabs [aria-selected="true"]');
  return (
    <div
      ref={ref}
      className="element-bar"
      role="toolbar"
      aria-label="Quick controls"
      style={{ left: spot.left, top: spot.top, ...(!spot.placed && { visibility: 'hidden' }) }}
      // Presses here are the bar's: the board behind would pan, or let go of the selection.
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      // A press on a bare part of the bar leaves the focus where it was, rather than on the body.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      onKeyDown={(e) => {
        if (keepsDeletes(e)) e.stopPropagation();
      }}
    >
      <BarFields fields={barFields(sel.el)} group={group} ask={ask} onAllControls={showControls} />
    </div>
  );
}
