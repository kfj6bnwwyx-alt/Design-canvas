// Which screens have an inspector the board can talk to, and what their pages send. A message is a screen's when it
// comes from that screen's window and from the origin its page must have (screenOrigin.ts): a sandboxed page's is
// opaque ("null"), so the window is what tells screens apart, and the origin keeps out a page the frame was taken to on
// another site. Everything it says is checked before anything acts on it.

import { type InspectorMessage, isEnvelope } from '../shared/protocol.ts';
import { parseInspectorMessage } from '../shell/inspectorParse.ts';

/** What the inspector that only reads sends (src/inspector/view.ts); anything else from a page is ignored. */
const HEARD: ReadonlySet<InspectorMessage['type']> = new Set<InspectorMessage['type']>([
  'hello',
  'ready',
  'navigated',
  'selected',
  'deselected',
  'pointer-over',
  'comment-at',
  'pin-rects',
  'wheel',
  'wheel-kept',
  'pan-by',
  'pan-key',
  'shortcut',
]);

/**
 * A message from a screen's page, checked, with the screen it came from; null for anything else. `originOf` is the
 * origin a screen's messages must come from, null for a screen that has no page to send any.
 */
export function readScreenMessage(
  e: { data: unknown; source: MessageEventSource | null; origin: string },
  screenOf: (win: MessageEventSource | null) => string | null,
  originOf: (screen: string) => string | null,
): { screen: string; msg: InspectorMessage; ticket?: unknown } | null {
  if (!isEnvelope<unknown>(e.data)) return null;
  const screen = screenOf(e.source);
  if (!screen || e.origin !== originOf(screen)) return null;
  const msg = parseInspectorMessage(e.data);
  return msg && HEARD.has(msg.type) ? { screen, msg, ticket: e.data.ticket } : null;
}

/** Linked screens: each one's page address, as its inspector last said. */
export type Links = Readonly<Record<string, string>>;

export const linked = (links: Links, screen: string, url: string): Links =>
  links[screen] === url ? links : { ...links, [screen]: url };

export function unlinked(links: Links, screen: string): Links {
  if (!Object.hasOwn(links, screen)) return links;
  const { [screen]: _, ...rest } = links;
  return rest;
}

/** Screens whose page finished loading and had no inspector to say hello: what's not linked there is not coming. */
export type Bare = ReadonlySet<string>;

export const withBare = (bare: Bare, screen: string): Bare => (bare.has(screen) ? bare : new Set(bare).add(screen));

export function withoutBare(bare: Bare, screen: string): Bare {
  if (!bare.has(screen)) return bare;
  const rest = new Set(bare);
  rest.delete(screen);
  return rest;
}

/** How long after a page loads its hello may still arrive: the two come from different processes, in either order. */
const HELLO_GRACE_MS = 1000;

/**
 * Whether a screen's inspector went with its page. A page with one says hello as it loads; one that loads and doesn't
 * has none, so whatever was linked belonged to the page that left. The board may hear the frame's load before the
 * page's hello or after it, so a load waits a moment for a hello that hasn't come yet.
 */
export class LoadWatch {
  /** Screens whose page said hello before the board heard it load. */
  private readonly early = new Set<string>();
  private readonly waiting = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly gone: (screen: string) => void,
    private readonly wait = HELLO_GRACE_MS,
  ) {}

  hello(screen: string): void {
    const pending = this.waiting.get(screen);
    if (pending === undefined) {
      this.early.add(screen);
      return;
    }
    // The hello of the page that just loaded.
    clearTimeout(pending);
    this.waiting.delete(screen);
  }

  /** A screen's frame finished loading a page. */
  loaded(screen: string): void {
    if (this.early.delete(screen)) return;
    clearTimeout(this.waiting.get(screen));
    this.waiting.set(
      screen,
      setTimeout(() => {
        this.waiting.delete(screen);
        this.gone(screen);
      }, this.wait),
    );
  }

  stop(): void {
    for (const t of this.waiting.values()) clearTimeout(t);
    this.waiting.clear();
  }
}
