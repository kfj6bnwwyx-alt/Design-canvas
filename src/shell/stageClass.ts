// The class names the board's page wears, which the stylesheet's cursors and shields go by.

import type { Tool } from './Stage.tsx';

/** The board's classes: panning ready or under way, and the tool that changes what a press does. */
export function stageClass(canPan: boolean, panning: boolean, tool: Tool): string {
  return `stage${canPan ? ' can-pan' : ''}${panning ? ' is-panning' : ''}${tool === 'comment' ? ' is-commenting' : ''}${tool === 'interact' ? ' is-interacting' : ''}${tool === 'connect' ? ' is-connecting' : ''}${tool === 'draw' ? ' is-drawing' : ''}`;
}
