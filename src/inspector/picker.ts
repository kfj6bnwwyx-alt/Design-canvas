import type { ClickedElement, ElementSnapshot, InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import { onceAtRest } from './atRest.ts';
import { elementAt } from './elementAt.ts';
import { embedUnder } from './embedShield.ts';
import { leftWindow } from './leftWindow.ts';
import type { Overlay } from './overlay.ts';
import { HEARD_WINDOW, validPoint } from './pressPoint.ts';
import { BoxTelling, scrolledTo } from './rectTelling.ts';
import type { ElementRegistry } from './registry.ts';
import { withShown } from './shownText.ts';
import { parentOf, snapshot } from './snapshot.ts';
import { real } from './unshadowed.ts';

/** Where a click was in the page. */
type ClickAt = { x: number; y: number };

/** Events swallowed in Inspect and Comment mode so the app never reacts to a selecting click. */
const BLOCKED = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'contextmenu', 'submit'];

/** Whether `outer` holds `node`, looking through shadow roots as a pointer event's path does. */
function holds(outer: Element, node: Node): boolean {
  for (let n: Node | null = node; n; n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null)) {
    if (n === outer) return true;
  }
  return false;
}

/**
 * Hover and selection. In Inspect mode it owns the pointer: hover outlines,
 * click selects, and the app's own handlers never see those events. Comment
 * mode is the same, except a click reports where to drop a comment pin.
 */
export class Picker {
  hovered: Element | null = null;
  /** Called as the selected element is found gone from the page, before the board is told. */
  onLost: () => void = () => {};
  /** Whether a press at this point was one on a match's ×, and so no pick. */
  takeOut: (x: number, y: number) => boolean = () => false;
  selected: Element | null = null;
  private pointer = { page: false, selection: false };
  /** The page's own values under another instance's preview, for the selection's snapshot (beneath.ts). */
  beneath: (el: Element) => ElementSnapshot['under'] = () => undefined;
  /** When a real press last reached the page. */
  private heardAt = Number.NEGATIVE_INFINITY;
  /** When the board is next told where the selection is (rectTelling.ts), and the asking again that's due. */
  private readonly telling = new BoxTelling();
  private tellLater: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    private readonly mode: () => InspectMode,
    private readonly registry: ElementRegistry,
    private readonly overlay: Overlay,
    private readonly previewedProps: (el: Element) => StyleProp[],
    /** Whether an event is for text being edited in place, which needs it to place the caret. */
    private readonly leaveAlone: (e: Event) => boolean = () => false,
    /** Tell the board about a right-click, for the screen's menu; the published viewer has none. */
    private readonly reportMenu = false,
    /**
     * Whether an event came from a person. A click, press or right-click the page's own script made (`el.click()`,
     * `dispatchEvent`) is the page's business: it isn't selected from and it isn't stopped.
     */
    private readonly trusted: (e: Event) => boolean = (e) => e.isTrusted,
  ) {
    this.listen();
  }

  /** Send the selection's current snapshot to the shell, measured again: it's the same selection as before. */
  report(): void {
    this.sendSelected(true);
  }

  private sendSelected(again: boolean, under?: InspectMode, at?: ClickAt): void {
    const el = this.selected;
    if (!el) return;
    const beneath = this.beneath(el);
    const taken = snapshot(el, this.registry.idOf(el), this.previewedProps(el), true);
    const element = withShown(el, beneath ? { ...taken, under: beneath } : taken);
    this.telling.told(element.rect, scrolledTo(el), performance.now());
    this.send(
      again
        ? { type: 'selected', element, again }
        : { type: 'selected', element, ...(under && { under }), ...(at && { at }) },
    );
  }

  /** The selection's box alone, when it isn't where the board was told: cheap enough to ask at every frame drawn. */
  tellRect(): void {
    clearTimeout(this.tellLater);
    const el = this.selected;
    if (!el?.isConnected) return;
    const { x, y, width, height } = el.getBoundingClientRect();
    const rect = { x, y, width, height };
    const says = this.telling.ask(rect, scrolledTo(el), performance.now());
    if (!says) return;
    // Asked again when it's due: an element that stops here draws no more frames to ask at.
    if ('wait' in says) this.tellLater = setTimeout(() => this.tellRect(), says.wait);
    else this.send({ type: 'selected-rect', id: this.registry.idOf(el), rect, scrolled: says.scrolled });
  }

  /** `under`: the mode a click that picked it was made in, which the board checks against its own; `at`: where. */
  select(el: Element | null, under?: InspectMode, at?: ClickAt): void {
    this.selected = el;
    if (el) this.sendSelected(false, under, at);
    else this.send({ type: 'deselected' });
    // The pointer usually is on what was just clicked, and needn't move for that to count.
    const hovered = this.hovered;
    this.reportPointer(this.pointer.page, !!el && !!hovered && holds(el, hovered));
  }

  private reportPointer(page: boolean, selection: boolean): void {
    if (page === this.pointer.page && selection === this.pointer.selection) return;
    const left = (this.pointer.page && !page) || (this.pointer.selection && !selection);
    this.pointer = { page, selection };
    this.send({ type: 'pointer-over', page, selection });
    if (left) this.measureAtRest();
  }

  /** The pointer has left the selection: what was measured may have been its hover state. */
  private measureAtRest(): void {
    const el = this.selected;
    if (!el) return;
    onceAtRest(el, () => {
      if (this.selected === el && !this.pointer.selection) this.report();
    });
  }

  selectParent(): void {
    const parent = this.selected && parentOf(this.selected);
    if (parent && parent !== document.documentElement) this.select(parent);
  }

  selectChild(): void {
    const child = this.selected?.firstElementChild ?? this.selected?.shadowRoot?.firstElementChild;
    if (child) this.select(child);
  }

  clearHover(): void {
    this.hovered = null;
  }

  /**
   * What the board is pointing at, at a point of the page: outlined like a hover, without the pointer being here.
   * Null for the page itself, which is the whole screen to whoever asks.
   */
  pointAt(x: number, y: number): Element | null {
    const found = this.pickAt(x, y);
    this.hovered = found === document.body ? null : found;
    return this.hovered;
  }

  /** The same outline for an element the board names, from a row of its tree. */
  pointTo(el: Element): void {
    // One with no box (`display: none`) has nothing to outline, and its label would be drawn at the corner as 0×0.
    const box = real(el, 'getBoundingClientRect')();
    this.hovered = el === document.body || !(box.width || box.height) ? null : this.pickable(el);
  }

  /** What a press at a point of the page would pick. */
  private pickAt(x: number, y: number): Element | null {
    const el = this.pickable(elementAt(x, y));
    return el && embedUnder(el, x, y);
  }

  /**
   * A wheel turned over the page is someone here, even with no move to say so: a page loaded under a resting pointer
   * may hear none, and what's held in it should run.
   */
  wheeled(): void {
    this.reportPointer(true, this.pointer.selection);
  }

  /** Whether someone is using this screen: something in it is selected, or the pointer is over it. */
  get inUse(): boolean {
    return !!this.selected || this.pointer.page;
  }

  /** Whether a box is showing, and so needs redrawing as the page moves under it. */
  get active(): boolean {
    return !!this.hovered || !!this.selected;
  }

  /** The app took the selected element out of its page: nobody let go of it, and the app may be putting another there. */
  private lost(): void {
    this.onLost();
    this.selected = null;
    this.send({ type: 'deselected', gone: true });
    this.reportPointer(this.pointer.page, false);
  }

  /** Per animation frame: drop elements the app removed, then redraw the boxes, saying whether any moved. */
  draw(): boolean {
    if (this.selected && !this.selected.isConnected) this.lost();
    if (this.hovered && !this.hovered.isConnected) this.hovered = null;
    return this.overlay.draw(this.hovered, this.selected);
  }

  private listen(): void {
    // Before the blocker below, which stops the event going any further.
    if (this.reportMenu) window.addEventListener('contextmenu', (e) => this.menuAt(e), true);
    // A press the page really got, noted before the blocker below stops it: a replay (`pressAt`) of it would be a second act.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (this.trusted(e)) this.heardAt = performance.now();
      },
      true,
    );
    // Not the inspector's to handle: the page's own events, or someone's in Interact or in the text being edited.
    const passes = (e: Event) => !this.trusted(e) || this.mode() === 'interact' || this.leaveAlone(e);
    // Capture phase on window, so the app's handlers never see clicks meant for selection.
    const block = (e: Event) => {
      if (passes(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    for (const type of BLOCKED) window.addEventListener(type, block, true);
    window.addEventListener(
      'click',
      (e) => {
        if (passes(e)) return;
        block(e);
        this.clickOn(this.pick(e), (e as MouseEvent).clientX, (e as MouseEvent).clientY);
      },
      true,
    );
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!this.trusted(e)) return;
        this.hovered = this.mode() === 'interact' ? null : this.pick(e);
        this.reportPointer(true, !!this.selected && e.composedPath().includes(this.selected));
      },
      true,
    );
    const left = () => {
      this.clearHover();
      this.reportPointer(false, false);
    };
    document.addEventListener('pointerleave', left);
    // A framed page doesn't always hear that one (leftWindow.ts).
    window.addEventListener('pointerout', (e) => leftWindow(e) && left(), true);
  }

  /** A right-click while the pointer is the inspector's: the board's menu for this screen opens there. */
  private menuAt(e: MouseEvent): void {
    if (!this.trusted(e) || this.mode() === 'interact' || this.leaveAlone(e)) return;
    const element = this.clicked(this.pick(e));
    this.send({ type: 'context-menu', x: e.clientX, y: e.clientY, ...(element && { element }) });
  }

  /** The element a right-click was on, for the menu's rows about it; none for the page itself. */
  private clicked(el: Element | null): ClickedElement | null {
    if (!el || el === document.body) return null;
    const { id, tag, selector, classes, text, shown, html } = withShown(el, snapshot(el, this.registry.idOf(el), []));
    return { id, tag, selector, classes, text, ...(shown && { shown }), html };
  }

  /** A comment pin dropped on `el`, or on the page itself when that's the body. */
  private commentAt(x: number, y: number, el: Element | null): void {
    const onPage = !el || el === document.body;
    const element = onPage ? null : snapshot(el, this.registry.idOf(el), this.previewedProps(el));
    this.send({ type: 'comment-at', x, y, element });
  }

  /** What a click on `el` at a point does in the current tool: a pin in Comment, a pick otherwise. */
  private clickOn(el: Element | null, x: number, y: number): void {
    if (this.mode() === 'comment') this.commentAt(x, y, el);
    else if (!this.takeOut(x, y) && el) this.select(el, this.mode(), { x, y });
  }

  /**
   * A press the board saw land on this frame and this page never heard (Chrome drops one on a frame only just drawn),
   * done as the click it was. Only what a click does in the current tool, never in Interact, and not for a press
   * the page did hear: a point outside the page, or one heard a moment ago, is nothing.
   */
  pressAt(x: number, y: number): void {
    if (!validPoint(x, y, window.innerWidth, window.innerHeight)) return;
    if (this.mode() === 'interact' || performance.now() - this.heardAt < HEARD_WINDOW) return;
    // What a heard press says, in its order: the pointer is on the page, a press chose the screen, then the click.
    this.reportPointer(true, false);
    this.send({ type: 'pressed' });
    this.clickOn(this.pickAt(x, y), x, y);
  }

  /** The deepest element under the pointer, piercing open shadow roots, or a frame of the page's there. */
  private pick(e: Event): Element | null {
    const el = this.pickable(e.composedPath().find((n): n is Element => n instanceof Element) ?? null);
    if (!el) return null;
    return e instanceof MouseEvent ? embedUnder(el, e.clientX, e.clientY) : el;
  }

  /** An element that can be hovered or picked: not the inspector's own overlay, nor the document itself. */
  private pickable(el: Element | null): Element | null {
    const ours = el === this.overlay.host || el?.tagName === 'CANVAS-INSPECTOR-OVERLAY';
    return !el || ours || el === document.documentElement ? null : el;
  }
}
