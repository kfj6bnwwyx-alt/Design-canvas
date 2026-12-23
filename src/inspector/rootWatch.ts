// The page changing what its tokens come to by itself (SPEC.md, "Tokens"): a script that toggles `.dark` or
// `data-theme` on the root, a class on the body (`:root:has(body.night)`), the system going light or dark, or a
// stylesheet added, swapped, disabled or enabled. Only the root, the body and the head are observed, never the whole
// page; a stylesheet elsewhere, or one disabled from script, is found by looking at the sheet lists now and then
// (sheetSignature.ts). All only while something wants to know, and told at most once a `gap`, so a page that sets its
// attributes over and over costs one call a `gap` and an idle one nothing.

import { SheetSignature } from './sheetSignature.ts';

/** Attributes whose change says nothing of a theme: the root's inline style, and the canvas's own marks. */
const passing = (name: string | null): boolean => !name || name === 'style' || name.startsWith('data-canvas');

/** The attributes that change what a stylesheet's element puts in force. */
const SHEET_ATTRIBUTES = ['disabled', 'media', 'href', 'rel'];

const isSheetNode = (node: Node): boolean => node.nodeName === 'LINK' || node.nodeName === 'STYLE';

/** Whether this change could be a theme's: an attribute of the root or body, or something of a stylesheet in the head. */
function tells(r: MutationRecord, doc: Document): boolean {
  const own = r.target === doc.documentElement || r.target === doc.body;
  if (r.type === 'attributes') return own ? !passing(r.attributeName) : isSheetNode(r.target);
  // A `<style>` rewritten in place (a dev server's), else a stylesheet element put in or taken out.
  if (r.target.nodeName === 'STYLE' || r.target.parentNode?.nodeName === 'STYLE') return true;
  return [...r.addedNodes, ...r.removedNodes].some(isSheetNode);
}

/** The least time between two calls of `changed`. */
export const ROOT_GAP_MS = 250;
/** How often the sheet lists are looked at, while watched. */
export const SHEET_LOOK_MS = 1000;

const SCHEME = '(prefers-color-scheme: dark)';

export class RootWatch {
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;
  private scheme: MediaQueryList | null = null;
  private looking: ReturnType<typeof setInterval> | null = null;
  private readonly signature: SheetSignature;
  private seen = '';

  constructor(
    private readonly doc: Document,
    /** Whether anything wants to know now. */
    private readonly wanted: () => boolean,
    private readonly changed: () => void,
    private readonly gap = ROOT_GAP_MS,
    private readonly now: () => number = () => performance.now(),
    private readonly lookEvery = SHEET_LOOK_MS,
  ) {
    this.signature = new SheetSignature(doc);
  }

  /** Look at the root while it is wanted, and stop as soon as it isn't: call it whenever `wanted` may have changed. */
  update(): void {
    if (!this.wanted()) {
      this.stop();
      return;
    }
    if (this.observer) return;
    const Observer = this.doc.defaultView?.MutationObserver;
    if (!Observer) return;
    this.observer = new Observer((records) => this.heard(records));
    this.observe();
    // A link enabled or given a new address is read once its sheet has arrived; a `load` doesn't bubble.
    this.doc.addEventListener('load', this.loaded, true);
    this.scheme = this.doc.defaultView?.matchMedia?.(SCHEME) ?? null;
    this.scheme?.addEventListener('change', this.schemeChanged);
    this.seen = this.signature.read();
    this.looking = setInterval(this.look, this.lookEvery);
  }

  /** Whether the page is being looked at now. */
  get watching(): boolean {
    return this.observer !== null;
  }

  private observe(): void {
    const { documentElement: root, body, head } = this.doc;
    // The root's own children too, to find a body or head the page replaced.
    this.observer?.observe(root, { attributes: true, childList: true });
    if (body) this.observer?.observe(body, { attributes: true });
    if (head) {
      this.observer?.observe(head, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: SHEET_ATTRIBUTES,
      });
    }
  }

  private readonly loaded = (e: Event): void => {
    if ((e.target as Node | null)?.nodeName === 'LINK') this.soon();
  };

  private readonly schemeChanged = (): void => this.soon();

  private readonly look = (): void => {
    const now = this.signature.read();
    if (now === this.seen) return;
    this.seen = now;
    this.soon();
  };

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.doc.removeEventListener('load', this.loaded, true);
    this.scheme?.removeEventListener('change', this.schemeChanged);
    this.scheme = null;
    if (this.looking !== null) clearInterval(this.looking);
    this.looking = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private heard(records: MutationRecord[]): void {
    const replaced = records.some(
      (r) => r.target === this.doc.documentElement && [...r.addedNodes].some((n) => /^(BODY|HEAD)$/.test(n.nodeName)),
    );
    if (replaced) this.observe();
    if (replaced || records.some((r) => tells(r, this.doc))) this.soon();
  }

  private soon(): void {
    if (this.timer !== null) return;
    const wait = Math.max(0, this.lastAt + this.gap - this.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.lastAt = this.now();
      // What is about to be told includes the sheets as they are, so the next look doesn't tell of them again.
      this.seen = this.signature.read();
      if (this.wanted()) this.changed();
    }, wait);
  }
}
