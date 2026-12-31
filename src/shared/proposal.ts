// A variant Claude proposes through the MCP tool propose_variant (SPEC.md
// section 8): the server forwards it to the open canvas as an event.

import { type OptionComponent, parseOptionFacts } from './componentOptions.ts';
import { askedHeight } from './frameHeight.ts';
import { STYLE_PROPS, type StyleProp } from './protocol.ts';

interface ProposedChange {
  /** The element, as a selector from an edit or resolve_name. */
  selector: string;
  prop: StyleProp;
  /** A CSS value: `16px`, `600`. */
  value: string;
  /** Limit the change to one device's range: `Mobile`, `Tablet`, `Laptop` or `Desktop`. */
  breakpoint?: string;
}

export interface Proposal {
  /** Which screen to make the variant of: a copied screen name, or a page path. */
  screen: string;
  /** The variant's name, e.g. `Roomy`. */
  name: string;
  changes: ProposedChange[];
}

/** A proposal from untrusted JSON (the event payload), or null. */
export function parseProposal(data: unknown): Proposal | null {
  if (typeof data !== 'object' || data === null) return null;
  const p = data as Record<string, unknown>;
  if (typeof p.screen !== 'string' || typeof p.name !== 'string' || !p.name.trim() || !Array.isArray(p.changes)) {
    return null;
  }
  const changes = p.changes.filter(
    (c): c is ProposedChange =>
      typeof c === 'object' &&
      c !== null &&
      typeof c.selector === 'string' &&
      typeof c.value === 'string' &&
      STYLE_PROPS.includes(c.prop) &&
      (c.breakpoint === undefined || typeof c.breakpoint === 'string'),
  );
  return { screen: p.screen, name: p.name.trim().slice(0, 60), changes: changes.slice(0, 100) };
}

/** A screen Claude asks for on the board (add_screen), to show a page it built or found. */
export interface ScreenRequest {
  /** The page: a path on the app, like `/checkout`. */
  page: string;
  /** What to call the screen on the board. */
  name?: string;
  /** `Mobile`, `Tablet`, `Laptop` or `Desktop`. */
  device?: string;
  /** A height of its own, in px, which it keeps whatever its page does. */
  height?: number;
  /**
   * No size was named, so a screen showing the page at any size will do: one is added only when there is none. Set for a
   * draft drawn again, whose screen may be any size.
   */
  anySize?: boolean;
  /** It's an option for choosing between: for the screen showing this page. */
  optionOf?: string;
  /** The props or slots an option would add to what it's of. */
  adds?: string[];
  /** The component it's an option of. The server says which, by what the run was asked. */
  component?: OptionComponent;
}

/** A screen request from untrusted JSON (the event payload), or null. */
export function parseScreenRequest(data: unknown): ScreenRequest | null {
  if (typeof data !== 'object' || data === null) return null;
  const r = data as Record<string, unknown>;
  if (typeof r.page !== 'string' || !r.page.startsWith('/')) return null;
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 60) : '';
  const height = askedHeight(r.height);
  return {
    page: r.page,
    ...(name && { name }),
    ...(typeof r.device === 'string' && { device: r.device }),
    ...(height !== undefined && { height }),
    ...(r.anySize === true && { anySize: true }),
    ...(typeof r.optionOf === 'string' && r.optionOf.startsWith('/') && { optionOf: r.optionOf }),
    ...parseOptionFacts(r),
  };
}

/** The most screens a board holds. */
export const MAX_SCREENS = 50;

/** What Claude is told when a screen can't be added because the board holds the most it can. */
export const boardFullWhy = (held: number): string =>
  `The board holds ${held} screens, the most it can; remove_screen makes room.`;
