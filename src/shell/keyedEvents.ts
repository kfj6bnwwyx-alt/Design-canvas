// The canvas's event stream. A browser's own `EventSource` sends no header, so it could show no page's key
// (server/routes/keyless.ts), and a key is never put in an address nor in a cookie, which every port here would be sent.

import { eventFrames } from './eventFrames.ts';
import { acting, actingAloud } from './pageKey.ts';

/** How long after a stream ends, or couldn't be had, it's asked for again. */
export const AGAIN_MS = 2000;

/** One stream, heard as an `EventSource` is: an event for each the server sends, asked for again whenever it ends. */
export class KeyedEvents extends EventTarget {
  private readonly closing = new AbortController();
  /** That this page was refused is said once, not at every try. */
  private said = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly url: string) {
    super();
    void this.listen();
  }

  close(): void {
    clearTimeout(this.timer);
    this.closing.abort();
  }

  private async listen(): Promise<void> {
    await this.hear().catch(() => {});
    if (!this.closing.signal.aborted) this.timer = setTimeout(() => void this.listen(), AGAIN_MS);
  }

  /** Until it ends: the canvas stopped, or wouldn't let this page listen. */
  private async hear(): Promise<void> {
    const ask = this.said ? acting : actingAloud;
    const res = await ask(this.url, { signal: this.closing.signal });
    this.said = !res.ok;
    if (!res.ok || !res.body) return;
    const take = eventFrames((event, data) => this.dispatchEvent(new MessageEvent(event, { data })));
    const text = new TextDecoder();
    const reader = res.body.getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      if (this.closing.signal.aborted) return;
      take(text.decode(next.value, { stream: true }));
    }
  }
}
