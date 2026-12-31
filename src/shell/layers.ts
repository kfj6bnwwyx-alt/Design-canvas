// What the board shows: comments, notes, headings, documents and connector lines can each be hidden,
// to look at the screens alone. It's a way of looking, so it's saved per browser
// and changes nothing Claude reads.
import type { Board } from '../model/board.ts';

export interface Layers {
  comments: boolean;
  notes: boolean;
  headings: boolean;
  docs: boolean;
  connectors: boolean;
}

export const ALL_LAYERS: Layers = {
  comments: true,
  notes: true,
  headings: true,
  docs: true,
  connectors: true,
};

export const LAYER_LABELS: { layer: keyof Layers; label: string }[] = [
  { layer: 'comments', label: 'Comments' },
  { layer: 'notes', label: 'Notes' },
  { layer: 'headings', label: 'Headings' },
  { layer: 'docs', label: 'Documents' },
  { layer: 'connectors', label: 'Connectors' },
];

/** The board as drawn. A line attached to a hidden note or document goes with it, since it has nothing to end on. */
export function visibleBoard(board: Board, layers: Layers): Board {
  return {
    ...board,
    notes: layers.notes ? board.notes : [],
    ...(board.headings && { headings: layers.headings ? board.headings : [] }),
    ...(board.docs && { docs: layers.docs ? board.docs : [] }),
    connectors: layers.connectors ? board.connectors : [],
  };
}

/** Saved layers from untrusted JSON: anything but an explicit false shows. */
export function parseLayers(data: unknown): Layers {
  const d = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    comments: d.comments !== false,
    notes: d.notes !== false,
    headings: d.headings !== false,
    docs: d.docs !== false,
    connectors: d.connectors !== false,
  };
}

const key = (target: string) => `canvas:layers:${target}`;

export function loadLayers(target: string): Layers {
  try {
    return parseLayers(JSON.parse(localStorage.getItem(key(target)) ?? '{}'));
  } catch {
    return ALL_LAYERS;
  }
}

export function saveLayers(target: string, layers: Layers): void {
  try {
    localStorage.setItem(key(target), JSON.stringify(layers));
  } catch {
    // private mode or full: it just won't persist
  }
}
