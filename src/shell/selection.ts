import type { ElementSnapshot } from '../shared/protocol.ts';
import type { CanvasItem } from './board.ts';

/** What's selected on the canvas: an element inside a screen, a screen, or a note. */
export type Selection = { kind: 'element'; frameId: string; el: ElementSnapshot } | CanvasItem;

export type ElementSelection = Extract<Selection, { kind: 'element' }>;

export const isElement = (s: Selection | null): s is ElementSelection => s?.kind === 'element';
