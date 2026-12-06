// Open shadow roots as the page makes them, for the embed shield (embedShield.ts), which adopts its sheet into each: a
// component defined by a module script (lit, Shoelace) makes its root after the inspector has looked, and nothing in
// the document says so. The early script (early.ts) puts this proxy of the browser's `attachShadow` in place before
// the page's scripts run; it returns what the browser's own does, throws what it throws, and only tells of an open
// root. A closed root is never looked at beyond its mode, nor kept. Until the inspector takes them, roots wait held
// weakly, at most `MAX_WAITING` of them.

import { replace } from './frameWrap.ts';
import { bareHandler, callWith, NativeProxy } from './realm.ts';

/** Where the control waits for the inspector, which takes it away (pageRoots in openRoots.ts). */
export const ROOTS_KEY = '__canvasRoots';
export const MAX_WAITING = 2000;

export interface RootControl {
  /** Hands over the open roots made so far that are still alive, then each one as it's made. */
  take(fn: (root: ShadowRoot) => void): void;
}

type RootWindow = Pick<typeof globalThis, 'Element' | 'ShadowRoot' | 'WeakRef'>;

export function wrapAttachShadow(win: RootWindow): RootControl | null {
  const proto = win.Element?.prototype;
  const native = proto?.attachShadow;
  const modeOf = Object.getOwnPropertyDescriptor(win.ShadowRoot?.prototype ?? {}, 'mode')?.get;
  const Ref = win.WeakRef;
  const deref = Ref?.prototype.deref;
  if (typeof native !== 'function' || !modeOf || !Ref || !deref) return null;

  let waiting: WeakRef<ShadowRoot>[] = [];
  let heard: ((root: ShadowRoot) => void) | null = null;
  const tell = (root: ShadowRoot) => {
    try {
      heard?.(root);
    } catch {
      // The canvas's trouble is never the page's.
    }
  };
  const made = (root: unknown) => {
    try {
      if (callWith(modeOf, root, []) !== 'open') return;
      if (heard) tell(root as ShadowRoot);
      else if (waiting.length < MAX_WAITING) waiting[waiting.length] = new Ref(root as ShadowRoot);
    } catch {
      // Not a root after all.
    }
  };
  const proxy = new NativeProxy(
    native,
    bareHandler<typeof native>({
      apply(target, self, args: unknown[]) {
        const root = callWith(target, self, args);
        made(root);
        return root;
      },
    }),
  );
  replace(proto, 'attachShadow', proxy);
  return {
    take(fn) {
      heard = fn;
      const had = waiting;
      waiting = [];
      for (const ref of had) {
        const root = callWith(deref, ref, []) as ShadowRoot | undefined;
        if (root) tell(root);
      }
    },
  };
}
