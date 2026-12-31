// Which screen is focused: the one the person chose, so a plain wheel scrolls in it rather than panning the board.
// Chosen means selected on the board (the screen, or an element in it), or, in Interact mode, clicked into: a click
// in a page selects nothing there, but the browser moves focus into that screen's iframe just after the inspector
// tells of a real press in it (a page focusing itself isn't a click), or the board does when the page kept focus
// from moving; a click on the board lets go of it, and so does Esc in the page when the page doesn't use it.
// Hovering never counts.

import type { InspectMode } from '../shared/protocol.ts';
import { pointerOnScreen } from './boardWheel.ts';
import { snapshotWindows } from './snapshotWindows.ts';

/**
 * The focused screen: in Interact mode the one last clicked into, in Comment mode the one a comment was last dropped
 * or pinned in (`commentedIn`, which picks nothing there), else the selection's.
 */
export function focusedScreen(
  selected: string | null,
  mode: InspectMode,
  clickedInto: string | null,
  commentedIn: string | null = null,
): string | null {
  if (mode === 'interact' && clickedInto) return clickedInto;
  if (mode === 'comment' && commentedIn) return commentedIn;
  return selected;
}

/**
 * The screen clicked into, if it is still on the board. Taking it off the board takes the focus out of its page, and the
 * browser says nothing of that, so a screen that came back (undo) with the same id would be taken for one still clicked into.
 */
export const stillClickedInto = (clickedInto: string | null, onBoard: readonly { id: string }[]): string | null =>
  clickedInto && onBoard.some((f) => f.id === clickedInto) ? clickedInto : null;

const FRAME_ITEM = /^frame:(.+)$/;

/** The screen an element (the shell's focused one, say) is the iframe of, if it is one. */
export function screenOfIframe(el: Element | null): string | null {
  if (el?.tagName !== 'IFRAME') return null;
  const item = el.closest('[data-canvas-item]')?.getAttribute('data-canvas-item') ?? '';
  return FRAME_ITEM.exec(item)?.[1] ?? null;
}

/** Whether a press in the board's own page lets go of the screen clicked into: a real click on the board, not a pan. */
export function pressLetsGo(e: { isTrusted: boolean; button: number; target: EventTarget | null }): boolean {
  if (!e.isTrusted || e.button !== 0 || !(e.target instanceof Element)) return false;
  const stage = e.target.closest('.stage');
  return !!stage && !stage.classList.contains('can-pan');
}

/** How soon after a press in a screen focus must go into it, for the click to choose it. */
const PRESS_CHOOSES_MS = 1000;

export interface Press {
  frameId: string;
  at: number;
}

/**
 * Whether the screen focus went into (`active`) was chosen by a click: pressed just before. A page that focuses
 * itself (autofocus, a search box on mount, again on each reload) hasn't been clicked, so it isn't chosen.
 */
export const chosenByClick = (active: string | null, press: Press | null, now: number): boolean =>
  !!active && press?.frameId === active && now - press.at <= PRESS_CHOOSES_MS;

/**
 * The last real press in a screen, as its inspector says, believed only while the board's own evidence has the
 * pointer on that screen (`pointerOn`), so a page can't say it was pressed with the pointer elsewhere.
 */
export class ScreenPresses {
  last: Press | null = null;
  private listeners = new Set<() => void>();

  constructor(private readonly pointerOn: (iframe: Element | undefined) => boolean) {}

  /** Take a screen's word; whether it was believed. */
  pressed(frameId: string, iframe: Element | undefined, now: number): boolean {
    const believed = this.pointerOn(iframe);
    if (believed) this.chose(frameId, now);
    return believed;
  }

  /** A press the board saw itself, as on a comment's pin over the screen: no page said it, so nothing to believe. */
  chose(frameId: string, now: number): void {
    this.last = { frameId, at: now };
    for (const l of this.listeners) l();
  }

  /** The screen left the board. Nobody pressed, so nobody is told: a menu open elsewhere stays. */
  drop(frameId: string): void {
    if (this.last?.frameId === frameId) this.last = null;
  }

  /** Nothing is chosen by a press any more, as after Esc in a page. */
  forget(): void {
    if (!this.last) return;
    this.last = null;
    for (const l of this.listeners) l();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The screen a comment's click chooses: only while Comment is the tool, so a pin opened under another chooses none. */
export const commentChoice = (press: Press | null, mode: InspectMode): string | null =>
  mode === 'comment' ? (press?.frameId ?? null) : null;

/**
 * The screen to put focus into after a believed press (`press`), when focus didn't follow it: a page that prevents
 * the default of a press keeps focus where it was, and the board is what chooses in Interact.
 */
export function screenToFocus(press: Press | null, active: string | null, mode: InspectMode): string | null {
  if (mode !== 'interact' || !press || press.frameId === active) return null;
  return press.frameId;
}

/** A screen's iframe on the board. */
export function iframeOfScreen(frameId: string): HTMLIFrameElement | null {
  // The snapshot covers the page while it can be inspected: it's the frame that gets the pointer and the focus.
  if (snapshotWindows.isReading(frameId)) return snapshotWindows.iframe(frameId) ?? null;
  const item = `frame:${frameId}`;
  for (const el of document.querySelectorAll('[data-canvas-item]')) {
    if (el.getAttribute('data-canvas-item') === item) return el.querySelector('iframe');
  }
  return null;
}

/**
 * A page's word that Escape was pressed in it and not used (src/inspector/escapeKey.ts): the board blurs that screen,
 * which lets go of it if it was clicked into, and does what Esc on the board does. Believed only from the screen
 * focus is in, since no other page can have had a real key.
 */
export function letGoOnEscape(
  iframe: Element | null | undefined,
  run: (action: 'deselect') => void,
  active: Element | null = document.activeElement,
): void {
  if (!iframe || iframe !== active) return;
  (iframe as HTMLElement).blur();
  run('deselect');
}

/**
 * When a key was last pressed in each screen, as its inspector says (the time only, taken here), believed only while
 * focus is in that screen's iframe, so a page can't say it was typed in when it wasn't. One entry per screen at most.
 */
export class ScreenKeys {
  private at = new Map<string, number>();

  constructor(
    private readonly focused: (iframe: Element | undefined) => boolean = (i) => !!i && document.activeElement === i,
  ) {}

  /** Take a screen's word; whether it was believed. */
  keyed(frameId: string, iframe: Element | undefined, now: number): boolean {
    const believed = !!iframe && this.focused(iframe);
    if (believed) this.at.set(frameId, now);
    return believed;
  }

  last(frameId: string): number | undefined {
    return this.at.get(frameId);
  }

  forget(frameId: string): void {
    this.at.delete(frameId);
  }
}

/** The one the shell keeps. */
export const screenKeys = new ScreenKeys();

/** The one the shell keeps. */
export const screenPresses = new ScreenPresses(pointerOnScreen);

/** The last click in a screen that asked for a comment, kept the same way: believed only with the pointer on it. */
export const screenComments = new ScreenPresses(pointerOnScreen);
