import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';

/** The element to edit for a double-click on `el`: the nearest one holding text of its own. */
export function textElementAt(el: Element | null): HTMLElement | null {
  for (let at = el; at && at !== document.body; at = at.parentElement) {
    if (!(at instanceof HTMLElement) || /^(SCRIPT|STYLE|SVG|CANVAS)$/i.test(at.tagName)) return null;
    if (Array.from(at.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) return at;
  }
  return null;
}

/** Where an element sits under `<body>`, as child positions, to find it again in the page's source. */
export function pathTo(el: Element): number[] {
  const path: number[] = [];
  for (let at = el; at !== document.body && at.parentElement; at = at.parentElement) {
    path.unshift(Array.from(at.parentElement.children).indexOf(at));
  }
  return path;
}

/**
 * Double-click to change text in place, on a page that's only a file (a draft). Enter or clicking away keeps the
 * change, Esc drops it, and Shift+Enter starts a new line. While it's open, the page's clicks go to the text.
 */
export class TextEditor {
  private editing: HTMLElement | null = null;
  private before = '';
  private text = '';

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    private readonly mode: () => InspectMode,
  ) {
    window.addEventListener(
      'dblclick',
      (e) => {
        if (!e.isTrusted || this.mode() !== 'inspect' || this.owns(e)) return;
        const el = textElementAt(e.composedPath().find((n): n is Element => n instanceof Element) ?? null);
        if (el) this.open(el);
      },
      true,
    );
  }

  /** Whether an event belongs to the text being edited. */
  owns(e: Event): boolean {
    return !!this.editing && e.composedPath().includes(this.editing);
  }

  private open(el: HTMLElement): void {
    this.editing = el;
    this.before = el.innerHTML;
    this.text = el.textContent ?? '';
    el.contentEditable = 'plaintext-only';
    el.focus();
    getSelection()?.selectAllChildren(el);
    el.addEventListener('keydown', this.onKey);
    el.addEventListener('blur', this.onBlur);
    this.send({ type: 'text-editing', active: true });
  }

  private close(keep: boolean): void {
    const el = this.editing;
    if (!el) return;
    this.editing = null;
    el.removeEventListener('keydown', this.onKey);
    el.removeEventListener('blur', this.onBlur);
    el.removeAttribute('contenteditable');
    if (!keep) el.innerHTML = this.before;
    else if (el.innerHTML !== this.before) {
      this.send({ type: 'draft-text', path: pathTo(el), text: this.text, html: el.innerHTML });
    }
    el.blur();
    getSelection()?.removeAllRanges();
    // After the change, so the board has what was typed before it lets the page be loaded again.
    this.send({ type: 'text-editing', active: false });
  }

  private readonly onBlur = () => this.close(true);

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      this.close(e.key === 'Enter');
    }
  };
}
