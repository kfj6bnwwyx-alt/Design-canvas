// What's on the canvas: screens (frames, each showing a page of the app at a
// device size), notes and the lines connecting them, positioned in world px. Saved per target app in the browser so a layout survives reloads.

import type { OptionComponent } from '../shared/componentOptions.ts';
import type { ElementRef } from '../shared/elementRef.ts';
import { isPath } from '../shared/paths.ts';
import type { Size } from './camera.ts';
import type { HeadingAlign, HeadingSize } from './headings.ts';
import type { NoteRun } from './notes.ts';
import { DEFAULT_DEVICE, type Device, deviceByName } from './viewport.ts';

export interface FrameModel {
  id: string;
  path: string;
  device: string;
  x: number;
  y: number;
  /** What people call it; without one its label shows the device. A variant has its own name below. */
  name?: string;
  /** Its height, when set; the width always comes from `device`, and without this so does the height. */
  height?: number;
  /** Someone signed this screen off for building; Claude reads it through list_screens. */
  ready?: boolean;
  /**
   * Set on a variant (SPEC.md section 8): a copy of frame `of` whose edits stay
   * its own, so versions can be compared side by side before one goes to Claude.
   */
  variant?: { name: string; of: string };
  /** One of several options Claude drew for frame `optionOf`, to pick between (see options.ts). */
  optionOf?: string;
  /** The props or slots that option would add to its component. */
  adds?: string[];
  /** The component it's an option of: picking it changes that, for every use. */
  component?: OptionComponent;
  /**
   * A page shown at several sizes together (sizeSets.ts): screens sharing this id drag as one. Only the board uses it;
   * the server, Claude's tools and the published viewer pass it by.
   */
  sizeSet?: string;
}

export { clampFrameHeight, MAX_FRAME_HEIGHT, MIN_FRAME_HEIGHT } from '../shared/frameHeight.ts';

export const MAX_VARIANT_NAME = 60;
export const MAX_FRAME_NAME = 60;

/** The name a frame's label shows. */
export const frameLabel = (frame: FrameModel): string => frame.variant?.name || frame.name?.trim() || frame.device;

/** The next free default name among `source`'s variants: Variant A, B, C… */
export function nextVariantName(frames: FrameModel[], source: string): string {
  const taken = new Set(frames.filter((f) => f.variant?.of === source).map((f) => f.variant?.name));
  for (let i = 0; i < 26; i++) {
    const name = `Variant ${String.fromCharCode(65 + i)}`;
    if (!taken.has(name)) return name;
  }
  return `Variant ${taken.size + 1}`;
}

/** A note about the work, set apart from the design by its tilt, colour and monospace type. */
export interface Note {
  id: string;
  x: number;
  y: number;
  runs: NoteRun[];
  /** Kept from Claude: get_board_notes leaves it out, and the lines attached to it. */
  hiddenFromAI?: boolean;
}

/**
 * A document on the board: a card showing a Markdown file of `.canvas/docs/` (`src/shared/docs.ts`). The board keeps
 * where the card sits; the file keeps what it says, so one changed by hand or by Claude shows as it is now.
 */
export interface Doc {
  id: string;
  x: number;
  y: number;
  /** The file's name in `.canvas/docs/`, without `.md`. */
  slug: string;
  /** Px. Its height follows its text. */
  width: number;
  /** Kept from Claude, as a note's is: its tools leave the document out. */
  hiddenFromAI?: boolean;
}

/**
 * A large label for a region of the board, such as a row of screens: one line of text, and an optional smaller one. It
 * keeps a floor on its size on screen (headings.ts). Not a card: no box, no tilt, never hidden from Claude, and no
 * line ends on it.
 */
export interface Heading {
  id: string;
  /** Its top left, or its top right with `align: 'right'`. */
  x: number;
  y: number;
  text: string;
  /** A smaller second line. */
  sub?: string;
  size: HeadingSize;
  /** `right`: the text ends at x and grows leftward, away from the row it's left of. */
  align?: HeadingAlign;
}

export const DOC_WIDTH = { min: 240, default: 360, max: 720 };
export const clampDocWidth = (width: number): number =>
  Math.round(Math.min(DOC_WIDTH.max, Math.max(DOC_WIDTH.min, width)));

export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof SIDES)[number];

/**
 * One end of a line: attached to a screen, note or document (following it) at the middle
 * of one of its sides, or at a free point. With no side, the one facing the other end.
 */
export type ConnectorEnd = AttachedEnd | { x: number; y: number };

/**
 * An end on a thing. With `element` it's on that element in a screen's page, and drawn there while the screen shows
 * that page with the element in view; otherwise at the screen's side, like any other.
 */
export interface AttachedEnd {
  item: string;
  side?: Side;
  element?: ElementRef;
}

export const CONNECTOR_ARROWS = ['none', 'end', 'both'] as const;
export type ConnectorArrow = (typeof CONNECTOR_ARROWS)[number];

export interface Connector {
  id: string;
  from: ConnectorEnd;
  to: ConnectorEnd;
  arrow: ConnectorArrow;
  dash: boolean;
  label?: string;
}

export const MAX_LINE_LABEL = 200;

export interface Board {
  frames: FrameModel[];
  notes: Note[];
  /** Absent on a board saved before there were documents. */
  docs?: Doc[];
  /** Absent on a board saved before there were headings, and on one with none. */
  headings?: Heading[];
  connectors: Connector[];
}

export type CanvasItem = { kind: 'frame' | 'note' | 'doc' | 'heading' | 'connector'; id: string };

export const FRAME_GAP = 80;
export const NOTE_SIZE = { width: 240, height: 120 };
/** Degrees. */
export const NOTE_ANGLE = -5;

// How far a tilted note reaches beyond its untilted box.
const NOTE_COS = Math.cos((NOTE_ANGLE * Math.PI) / 180);
const NOTE_SIN = Math.abs(Math.sin((NOTE_ANGLE * Math.PI) / 180));
export const NOTE_TILTED = {
  width: NOTE_SIZE.width * NOTE_COS + NOTE_SIZE.height * NOTE_SIN,
  height: NOTE_SIZE.width * NOTE_SIN + NOTE_SIZE.height * NOTE_COS,
};
export const NOTE_OVERHANG = {
  x: (NOTE_TILTED.width - NOTE_SIZE.width) / 2,
  y: (NOTE_TILTED.height - NOTE_SIZE.height) / 2,
};

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

export function deviceOf(frame: FrameModel): Device {
  return deviceByName(frame.device);
}

/** A fresh board: one screen, on the page the canvas was pointed at (`--target http://localhost:4321/en/`). */
export function defaultBoard(target: string): Board {
  let path = '/';
  try {
    const u = new URL(target);
    if (isPath(u.pathname + u.search)) path = u.pathname + u.search;
  } catch {
    // not a URL: the app's root
  }
  return {
    frames: [{ id: newId('f'), path, device: DEFAULT_DEVICE.name, x: 0, y: 0 }],
    notes: [],
    connectors: [],
  };
}

/** The drawn size: mid-animation sizes win over the device's. */
export function sizeOf(frame: FrameModel, sizes: Record<string, Size>): Size {
  const d = deviceOf(frame);
  return sizes[frame.id] ?? { width: d.width, height: frame.height ?? d.height };
}
