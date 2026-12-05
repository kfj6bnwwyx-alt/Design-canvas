import { randomUUID } from 'node:crypto';

/** Where to open a connection to `url`, as `http.request` takes it: an IPv6 address without its brackets. */
export function connectionOf(url: URL): { protocol: string; hostname: string; port: string } {
  const { protocol, hostname, port } = url;
  // A name under .localhost is this machine by definition, whatever a resolver might say.
  const host = hostname.endsWith('.localhost') ? 'localhost' : hostname.replace(/^\[|\]$/g, '');
  return { protocol, hostname: host, port: port || (protocol === 'https:' ? '443' : '80') };
}

/** Going back to where it was within this long is the same move. */
const SAME_MOVE = 60_000;

/**
 * The app the canvas shows, by the address it was pointed at, and where it's reached now. They differ only when the
 * dev script the canvas started came up on another port of this machine (Vite takes 5174 when 5173 is busy). The named
 * address stays the app's name everywhere (the board's storage, Claude's context, the screens' pages); only what opens
 * a connection to the app (the proxy, the page check, the up check) uses `live`, so nothing is split between two.
 */
export class AppAddress {
  readonly named: URL;
  private moved: URL | null = null;
  private move: string | null = null;
  /** The last move, and when it ended: going back there soon after is the same move, not news. */
  private last: { origin: string; id: string; at: number } | null = null;

  constructor(
    target: string | URL,
    private readonly now: () => number = Date.now,
  ) {
    this.named = new URL(target);
  }

  /** Where to reach the app now. */
  get live(): URL {
    return this.moved ?? this.named;
  }

  /** The origin it's reached on, when that isn't the named one. */
  get movedTo(): string | null {
    return this.moved?.origin ?? null;
  }

  /** Reach it at `to` from now on: only another port or loopback name of this machine, with the same protocol. */
  moveTo(to: URL): void {
    if (to.protocol !== this.named.protocol) throw new Error(`Not moving the app to another protocol: ${to.href}`);
    if (to.origin === this.moved?.origin) return;
    if (this.moved) this.reset();
    this.moved = to.origin === this.named.origin ? null : new URL(to.origin);
    const last = this.last;
    const again = last && last.origin === this.moved?.origin && this.now() - last.at < SAME_MOVE;
    this.move = this.moved && (again ? last.id : randomUUID());
  }

  /** Which move this is, so that someone who has read about one isn't told again, but is told about the next. */
  get moveId(): string | null {
    return this.move;
  }

  /** Where to open a connection to it, as `http.request` takes it: an IPv6 address without its brackets. */
  connection(): { protocol: string; hostname: string; port: string } {
    return connectionOf(this.live);
  }

  /** Back to the address it was pointed at. */
  reset(): void {
    if (this.moved && this.move) this.last = { origin: this.moved.origin, id: this.move, at: this.now() };
    this.moved = null;
    this.move = null;
  }

  /** `url` with the live origin taken off the front, whichever of the two it starts with; null if neither. */
  pathOf(url: string): string | null {
    for (const origin of [this.live.origin, this.named.origin]) {
      if (url === origin || (url.startsWith(origin) && /^[/?#]/.test(url.slice(origin.length)))) {
        return url.slice(origin.length) || '/';
      }
    }
    return null;
  }
}
