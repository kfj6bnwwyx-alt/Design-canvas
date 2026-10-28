// Injected into every proxied HTML page. Inert unless the page is the canvas
// shell's iframe.

import { keyBelongsToTarget, matchShortcut, normalizeWheel } from '../shared/input.ts';
import { CHANNEL, type InspectMode, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { Overlay } from './overlay.ts';
import { Overrides } from './overrides.ts';
import { parentOf, resolveSelector, snapshot } from './snapshot.ts';

declare global {
  interface Window {
    __canvasInspector?: true;
  }
}

function inCanvasFrame(): boolean {
  try {
    return window.parent !== window && window.parent.location.pathname.startsWith('/__canvas');
  } catch {
    return false; // cross-origin parent: not ours
  }
}

if (inCanvasFrame() && !window.__canvasInspector) {
  window.__canvasInspector = true;
  start();
}

function start(): void {
  const overlay = new Overlay();
  const overrides = new Overrides();
  // Ids live only here, never in the DOM. The prefix keeps them unique across reloads.
  const session = Math.random().toString(36).slice(2, 7);
  let nextId = 1;
  const ids = new WeakMap<Element, string>();
  const byId = new Map<string, WeakRef<Element>>();

  let mode: InspectMode = 'inspect';
  let hovered: Element | null = null;
  let selected: Element | null = null;

  const send = (msg: InspectorMessage) => window.parent.postMessage({ ...msg, channel: CHANNEL }, location.origin);

  const idOf = (el: Element) => {
    let id = ids.get(el);
    if (!id) {
      id = `${session}-${nextId++}`;
      ids.set(el, id);
      byId.set(id, new WeakRef(el));
    }
    return id;
  };
  const lookup = (id: string) => byId.get(id)?.deref() ?? null;
  // Elements standing in for another frame's (or an earlier load's) element,
  // keyed by that element's id, so later changes and resets find them.
  const mirrors = new Map<string, WeakRef<Element>>();
  const mirrorOf = (id: string, selector?: string) => {
    const known = mirrors.get(id)?.deref();
    if (known?.isConnected) return known;
    const el = selector ? resolveSelector(selector) : null;
    if (el) mirrors.set(id, new WeakRef(el));
    return el;
  };

  // Edits replayed on load often arrive before the app has rendered (React and
  // friends mount after DOMContentLoaded). Hold them and retry as the DOM fills in.
  type SetStyle = Extract<ShellMessage, { type: 'set-style' }>;
  let pending: SetStyle[] = [];
  let watcher: MutationObserver | null = null;
  const applyStyle = (msg: SetStyle): boolean => {
    const el = lookup(msg.id) ?? mirrorOf(msg.id, msg.selector);
    if (!el) return false;
    overrides.set(el, msg.prop, msg.value, msg.media);
    if (el === selected) report();
    return true;
  };
  const retryPending = () => {
    pending = pending.filter((m) => !applyStyle(m));
    if (!pending.length) {
      watcher?.disconnect();
      watcher = null;
    }
  };
  const hold = (msg: SetStyle) => {
    pending.push(msg);
    if (watcher) return;
    watcher = new MutationObserver(retryPending);
    watcher.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => {
      // The element never showed up (the page changed): give up quietly.
      pending = [];
      watcher?.disconnect();
      watcher = null;
    }, 10_000);
  };

  const report = () => {
    if (selected) send({ type: 'selected', element: snapshot(selected, idOf(selected), overrides.props(selected)) });
  };
  const select = (el: Element | null) => {
    selected = el;
    if (el) report();
    else send({ type: 'deselected' });
  };

  const isOurs = (el: Element) => el === overlay.host || el.tagName === 'CANVAS-INSPECTOR-OVERLAY';
  /** The deepest element under the pointer, piercing open shadow roots. */
  const pick = (e: Event): Element | null => {
    const el = e.composedPath().find((n): n is Element => n instanceof Element) ?? null;
    if (!el || isOurs(el) || el === document.documentElement) return null;
    return el;
  };

  // Middle-drag pans the canvas from anywhere, page included. Registered
  // before the Inspect-mode blocker below, which would otherwise swallow it.
  let middle: { x: number; y: number } | null = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 1) return;
      e.preventDefault(); // no autoscroll
      e.stopImmediatePropagation();
      middle = { x: e.screenX, y: e.screenY };
      // Keep receiving moves after the pointer leaves the frame.
      document.documentElement.setPointerCapture(e.pointerId);
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!middle) return;
      // screen deltas: page client coords shift as the canvas pans under the pointer
      send({ type: 'pan-by', dx: e.screenX - middle.x, dy: e.screenY - middle.y });
      middle = { x: e.screenX, y: e.screenY };
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (e.button === 1) middle = null;
    },
    true,
  );
  window.addEventListener(
    'auxclick',
    (e) => {
      if (e.button === 1) e.preventDefault();
    },
    true,
  );
  // Capture phase on window, so the app's own handlers never see clicks meant for selection.
  const block = (e: Event) => {
    if (mode !== 'inspect') return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'contextmenu', 'submit']) {
    window.addEventListener(type, block, true);
  }
  window.addEventListener(
    'click',
    (e) => {
      if (mode !== 'inspect') return;
      block(e);
      const el = pick(e);
      if (el) select(el);
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      hovered = mode === 'inspect' ? pick(e) : null;
    },
    true,
  );
  document.addEventListener('pointerleave', () => (hovered = null));
  // Canvas navigation belongs to the shell even with the pointer or focus in
  // the page. In Interact mode the page keeps plain scrolling and plain keys.
  window.addEventListener(
    'wheel',
    (e) => {
      const wheel = normalizeWheel(e);
      if (mode === 'interact' && !wheel.zoom) return;
      e.preventDefault();
      send({ type: 'wheel', wheel, x: e.clientX, y: e.clientY });
    },
    { passive: false, capture: true },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat && e.code === 'Space') return e.preventDefault();
      if (keyBelongsToTarget(e.target, e)) return;
      if (e.code === 'Space') {
        e.preventDefault(); // no page scroll while panning
        send({ type: 'pan-key', down: true });
        return;
      }
      const action = matchShortcut(e);
      if (!action || (mode === 'interact' && !e.metaKey && !e.ctrlKey)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      send({ type: 'shortcut', action });
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') send({ type: 'pan-key', down: false });
    },
    true,
  );

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== location.origin || !isEnvelope<ShellMessage>(e.data)) return;
    const msg = e.data;
    switch (msg.type) {
      case 'set-mode':
        mode = msg.mode;
        hovered = null;
        break;
      case 'set-style':
        if (!applyStyle(msg)) hold(msg);
        break;
      case 'reset': {
        pending = msg.id ? pending.filter((m) => m.id !== msg.id) : [];
        const el = msg.id ? (lookup(msg.id) ?? mirrorOf(msg.id)) : null;
        if (msg.id) {
          if (el) overrides.reset(el);
        } else {
          overrides.resetAll();
        }
        report();
        break;
      }
      case 'select': {
        const el = lookup(msg.id);
        if (el?.isConnected) select(el);
        break;
      }
      case 'select-child': {
        const child = selected?.firstElementChild ?? selected?.shadowRoot?.firstElementChild;
        if (child) select(child);
        break;
      }
      case 'select-parent': {
        const parent = selected && parentOf(selected);
        if (parent && parent !== document.documentElement) select(parent);
        break;
      }
      case 'deselect':
        select(null);
        break;
    }
  });

  // Redraw every frame: cheap, and keeps boxes right through scrolling,
  // animations, HMR and our own tweaks. Report a selection the app removed.
  const frame = () => {
    if (selected && !selected.isConnected) select(null);
    if (hovered && !hovered.isConnected) hovered = null;
    overlay.draw(hovered, selected);
    requestAnimationFrame(frame);
  };

  // The frame resizes when the canvas switches device (animated): re-resolve
  // breakpoint overrides every step, re-report the selection once it settles.
  let settle = 0;
  window.addEventListener('resize', () => {
    overrides.refresh();
    clearTimeout(settle);
    settle = window.setTimeout(report, 80);
  });

  // SPA navigation: poll rather than patch the app's history API.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    send({ type: 'navigated', url: location.href, title: document.title });
  }, 300);

  const ready = () => {
    overlay.mount();
    requestAnimationFrame(frame);
    send({ type: 'ready', url: location.href, title: document.title });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
}
