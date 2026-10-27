// Injected into every proxied HTML page. Inert unless the page is the canvas
// shell's iframe.
import {
  CHANNEL,
  isEnvelope,
  type InspectMode,
  type InspectorMessage,
  type ShellMessage,
} from '../shared/protocol.ts';
import { Overlay } from './overlay.ts';
import { Overrides } from './overrides.ts';
import { parentOf, snapshot } from './snapshot.ts';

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
  window.addEventListener(
    'keydown',
    (e) => {
      if (mode === 'inspect' && e.key === 'Escape' && selected) {
        block(e);
        select(null);
      }
    },
    true,
  );

  // Canvas navigation gestures belong to the shell, even with the pointer over the page.
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return; // plain scrolling still scrolls the page
      e.preventDefault();
      send({ type: 'zoom-gesture', deltaY: e.deltaY, x: e.clientX, y: e.clientY });
    },
    { passive: false, capture: true },
  );
  // Space still types, and still presses a focused button.
  const usesSpace = (t: EventTarget | null) =>
    t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName));
  for (const type of ['keydown', 'keyup'] as const) {
    window.addEventListener(
      type,
      (e) => {
        if (e.code !== 'Space' || e.repeat || usesSpace(e.target)) return;
        e.preventDefault(); // no page scroll while panning
        send({ type: 'pan-key', down: type === 'keydown' });
      },
      true,
    );
  }

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent || e.origin !== location.origin || !isEnvelope<ShellMessage>(e.data)) return;
    const msg = e.data;
    switch (msg.type) {
      case 'set-mode':
        mode = msg.mode;
        hovered = null;
        break;
      case 'set-style': {
        const el = lookup(msg.id);
        if (!el) break;
        overrides.set(el, msg.prop, msg.value);
        if (el === selected) report();
        break;
      }
      case 'reset': {
        const el = msg.id ? lookup(msg.id) : null;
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
