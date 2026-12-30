// A preview on every element written at one source place: an edit to a component shows on each instance of it. Only
// inline styles, as any preview (overrides.ts), in a layer under an element's own preview. The page is watched only
// while there is one, for instances drawn later.

import { kindOf } from '../shared/elementKind.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import { isSourcePlace, parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { nextFrame } from './frames.ts';
import { instanceRoot } from './instanceRoot.ts';
import { openRootsIn } from './openRoots.ts';
import type { Overrides } from './overrides.ts';

type SetStyle = Extract<ShellMessage, { type: 'set-style' }>;

/** At most this many instances are styled: the outlines' own cap (similar.ts). */
const MOST = 500;

interface Place {
  place: string;
  /** What was last said of the edit: its element, and whether only those listed with it are meant (`beside`). */
  last: SetStyle;
  values: Map<string, SetStyle>;
  /** What was styled, to take the preview off those that no longer match. */
  styled: Set<Element>;
}

function writtenAt(place: string): Element[] {
  const found: Element[] = [];
  for (const root of [document, ...openRootsIn(document)]) {
    for (const el of root.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)) {
      if (el.getAttribute(SOURCE_ATTRIBUTE) === place && found.length < MOST) found.push(el);
    }
  }
  return found;
}

/** The layer an edit's values are in on every element it is previewed on. */
const shared = (id: string) => ({ shared: id });

/**
 * Whether an element may be the edit's kind, by its opening tag: the same tag, and a class in common where it has any.
 * Less than the same classes, since a variant of the component takes the change too.
 */
function ofKind(html: string | undefined): (el: Element) => boolean {
  const kind = kindOf(html);
  if (!kind) return () => true;
  return (el) =>
    el.localName === kind.tag && (!kind.classes.length || kind.classes.some((c) => el.classList.contains(c)));
}

export class PlacePreviews {
  private readonly places = new Map<string, Place>();
  private watcher: MutationObserver | null = null;
  private waiting = false;

  constructor(
    private readonly overrides: Overrides,
    /** The element a message is about, for `beside`. */
    private readonly find: (msg: SetStyle) => Element | null,
  ) {}

  /** Preview a value on every element at `msg.alsoAt`, or take it off with `null`. A place that isn't one is ignored. */
  set(msg: SetStyle): void {
    const place = msg.alsoAt;
    if (!isSourcePlace(place)) return;
    const had = this.places.get(msg.id);
    const at: Place = had ?? { place, last: msg, values: new Map(), styled: new Set() };
    at.place = place;
    at.last = msg;
    const key = `${msg.prop}|${msg.media ?? ''}`;
    if (msg.value === null) at.values.delete(key);
    else at.values.set(key, msg);
    this.places.set(msg.id, at);
    if (msg.value === null)
      for (const el of at.styled) this.overrides.set(el, msg.prop, null, msg.media, shared(msg.id));
    this.style(at);
    if (!at.values.size) this.drop(msg.id);
    this.watch();
  }

  reset(id?: string): void {
    for (const key of id === undefined ? [...this.places.keys()] : [id]) this.drop(key);
    this.watch();
  }

  private drop(id: string): void {
    const at = this.places.get(id);
    if (!at) return;
    for (const el of at.styled) this.overrides.reset(el, shared(id));
    this.places.delete(id);
  }

  private matches({ place, last }: Place): Element[] {
    const picked = last.elsewhere ? null : this.find(last);
    // The code has moved since the edit was made: whatever is at the place now, it isn't known to be the same.
    if (picked && picked.getAttribute(SOURCE_ATTRIBUTE) !== place) return [];
    const all = writtenAt(place).filter(ofKind(last.html));
    if (!last.beside) return all;
    const lines = { file: parseSourcePlace(place)?.file ?? '', ...last.beside };
    const listOf = (el: Element) => instanceRoot(el, lines).parentElement;
    const list = picked && listOf(picked);
    return list ? all.filter((el) => listOf(el) === list) : [];
  }

  private style(at: Place): void {
    const now = new Set(this.matches(at));
    for (const el of at.styled) if (!now.has(el)) this.overrides.reset(el, shared(at.last.id));
    at.styled = now;
    for (const el of now) {
      for (const m of at.values.values()) this.overrides.set(el, m.prop, m.value, m.media, shared(m.id));
    }
  }

  private changed = (): void => {
    if (this.waiting) return;
    this.waiting = true;
    nextFrame(() => {
      this.waiting = false;
      for (const at of this.places.values()) this.style(at);
      this.watch();
    });
  };

  private watch(): void {
    if (!this.places.size) {
      this.watcher?.disconnect();
      this.watcher = null;
      return;
    }
    this.watcher ??= new MutationObserver(this.changed);
    // Each shadow root on its own: a change inside one isn't the document's. Observing a target again is harmless.
    for (const root of [document.documentElement, ...openRootsIn(document)]) {
      this.watcher.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [SOURCE_ATTRIBUTE],
      });
    }
  }
}
