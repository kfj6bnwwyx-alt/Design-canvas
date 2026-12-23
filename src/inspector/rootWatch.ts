// The page changing what its tokens come to by itself (SPEC.md, "Tokens"): a script that toggles `.dark` or
// `data-theme` on the root, a class on the body (`:root:has(body.night)`), or a stylesheet added, swapped, disabled or
// enabled. Only the root, the body and the head are looked at, never the whole page, only while something wants to
// know, and told at most once a `gap`, so a page that sets its attributes over and over costs one call a `gap` and an
// idle one nothing.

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

export class RootWatch {
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly doc: Document,
    /** Whether anything wants to know now. */
    private readonly wanted: () => boolean,
    private readonly changed: () => void,
    private readonly gap = ROOT_GAP_MS,
    private readonly now: () => number = () => performance.now(),
  ) {}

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

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.doc.removeEventListener('load', this.loaded, true);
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
      if (this.wanted()) this.changed();
    }, wait);
  }
}
