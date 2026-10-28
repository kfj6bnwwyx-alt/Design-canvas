import type { InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import type { Overlay } from './overlay.ts';
import type { ElementRegistry } from './registry.ts';
import { parentOf, snapshot } from './snapshot.ts';

/** Events swallowed in Inspect mode so the app never reacts to a selecting click. */
const BLOCKED = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'contextmenu', 'submit'];

/**
 * Hover and selection. In Inspect mode it owns the pointer: hover outlines,
 * click selects, and the app's own handlers never see those events.
 */
export class Picker {
  hovered: Element | null = null;
  selected: Element | null = null;

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    private readonly mode: () => InspectMode,
    private readonly registry: ElementRegistry,
    private readonly overlay: Overlay,
    private readonly previewedProps: (el: Element) => StyleProp[],
  ) {
    this.listen();
  }

  /** Send the selection's current snapshot to the shell. */
  report(): void {
    const el = this.selected;
    if (el) this.send({ type: 'selected', element: snapshot(el, this.registry.idOf(el), this.previewedProps(el)) });
  }

  select(el: Element | null): void {
    this.selected = el;
    if (el) this.report();
    else this.send({ type: 'deselected' });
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

  /** Per animation frame: drop elements the app removed, then redraw the boxes. */
  draw(): void {
    if (this.selected && !this.selected.isConnected) this.select(null);
    if (this.hovered && !this.hovered.isConnected) this.hovered = null;
    this.overlay.draw(this.hovered, this.selected);
  }

  private listen(): void {
    // Capture phase on window, so the app's handlers never see clicks meant for selection.
    const block = (e: Event) => {
      if (this.mode() !== 'inspect') return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    for (const type of BLOCKED) window.addEventListener(type, block, true);
    window.addEventListener(
      'click',
      (e) => {
        if (this.mode() !== 'inspect') return;
        block(e);
        const el = this.pick(e);
        if (el) this.select(el);
      },
      true,
    );
    window.addEventListener(
      'pointermove',
      (e) => {
        this.hovered = this.mode() === 'inspect' ? this.pick(e) : null;
      },
      true,
    );
    document.addEventListener('pointerleave', () => this.clearHover());
  }

  /** The deepest element under the pointer, piercing open shadow roots. */
  private pick(e: Event): Element | null {
    const el = e.composedPath().find((n): n is Element => n instanceof Element) ?? null;
    const ours = el === this.overlay.host || el?.tagName === 'CANVAS-INSPECTOR-OVERLAY';
    if (!el || ours || el === document.documentElement) return null;
    return el;
  }
}
