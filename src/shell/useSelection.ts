import { type Dispatch, type SetStateAction, useState } from 'react';
import type { Board, CanvasItem, FrameModel } from '../model/board.ts';
import type { Inspectors } from './bridge.ts';
import { type ElementSelection, isElement, type Selection } from './selection.ts';

export interface SelectionApi {
  activeId: string;
  setActiveId: (id: string) => void;
  selection: Selection | null;
  setSelection: Dispatch<SetStateAction<Selection | null>>;
  /** The screen in use: the one last picked, or the first. */
  active: FrameModel | undefined;
  elementSel: ElementSelection | null;
  canvasSel: CanvasItem | null;
  /** The screen the selected element is in. */
  selFrame: FrameModel | undefined;
  clearSelection: () => void;
  selectItem: (item: CanvasItem) => void;
  /** The page in this screen no longer has a selected element. */
  elementGone: (frameId: string) => void;
}

/** What's selected on the canvas, and which screen is active. */
export function useSelection(board: Board | null, inspectors: Inspectors): SelectionApi {
  const [activeId, setActiveId] = useState('');
  const [selection, setSelection] = useState<Selection | null>(null);

  const active = board?.frames.find((f) => f.id === activeId) ?? board?.frames[0];
  const elementSel = isElement(selection) ? selection : null;
  const canvasSel: CanvasItem | null = selection && !isElement(selection) ? selection : null;
  const selFrame = elementSel ? board?.frames.find((f) => f.id === elementSel.frameId) : undefined;

  const clearElement = () => {
    if (elementSel) inspectors.send(elementSel.frameId, { type: 'deselect' });
  };

  const clearSelection = () => {
    clearElement();
    setSelection(null);
  };

  const selectItem = (item: CanvasItem) => {
    clearElement();
    setSelection(item);
    if (item.kind === 'frame') setActiveId(item.id);
  };

  /** The page in this screen no longer has a selected element. */
  const elementGone = (frameId: string) => setSelection((s) => (isElement(s) && s.frameId === frameId ? null : s));

  return {
    activeId,
    setActiveId,
    selection,
    setSelection,
    active,
    elementSel,
    canvasSel,
    selFrame,
    clearSelection,
    selectItem,
    elementGone,
  };
}
