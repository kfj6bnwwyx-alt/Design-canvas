/** Looking again for an element that isn't there: a change to it can take it away for a moment. */
const RETRY_MS = 500;

/** Following the element Claude is working on, as the page scrolls and reloads its parts around it. */
export class WorkingMark {
  private selector: string | null = null;
  private el: Element | null = null;
  private next = 0;

  constructor(
    private readonly draw: (rect: DOMRect | null) => boolean,
    private readonly find: (selector: string) => Element | null,
  ) {}

  set(selector: string | null): void {
    this.selector = selector;
    this.el = null;
    this.next = 0;
    if (!selector) this.draw(null);
  }

  /** Whether there is an element to follow. */
  get active(): boolean {
    return this.selector !== null;
  }

  /** Per animation frame: says whether the mark moved. */
  update(now = performance.now()): boolean {
    if (!this.selector) return false;
    if (!this.el?.isConnected && now >= this.next) {
      this.el = this.find(this.selector);
      this.next = now + RETRY_MS;
    }
    return this.draw(this.el?.isConnected ? this.el.getBoundingClientRect() : null);
  }
}
