// For tests of what the shell reads from the canvas: a page that has its key already, and the events it hears.

/** Stands in for `keyedEvents.ts`: `vi.mock('./keyedEvents.ts', () => import('./testPage.ts'))`. Nothing is asked of a server. */
export class KeyedEvents extends EventTarget {
  /** The one opened last. */
  static last: KeyedEvents | null = null;

  constructor() {
    super();
    KeyedEvents.last = this;
  }

  close(): void {}

  say(event: string, data: unknown = {}): void {
    this.dispatchEvent(new MessageEvent(event, { data: JSON.stringify(data) }));
  }
}

/** This page has the canvas's key, so it asks for none. */
export const givePageKey = (): void => localStorage.setItem(`canvas:page-key:${location.port}`, 'key');
