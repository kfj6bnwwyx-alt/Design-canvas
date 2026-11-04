// Injected into every proxied HTML page. Inert unless the page is framed by the
// canvas shell, which answers its hello (see handshake.ts); then it wires the
// inspector's parts to the shell, on the shell's origin.

import { DRAFT_BASE } from '../shared/drafts.ts';
import { CHANNEL, type InspectMode, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { resolveAnchor } from './anchors.ts';
import { watchContentHeight } from './contentHeight.ts';
import { forwardCanvasGestures } from './gestures.ts';
import { waitForShell } from './handshake.ts';
import { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { PinTracker } from './pins.ts';
import { Previews } from './previews.ts';
import { ElementRegistry } from './registry.ts';
import { gapOf, resolveSelector, snapshot } from './snapshot.ts';
import { TextEditor } from './textEditor.ts';
import { ThemeOverride } from './theme.ts';
import { WindowUnits } from './windowUnits.ts';
import { WorkingMark } from './working.ts';

declare global {
  interface Window {
    __canvasInspector?: true;
  }
}

/** How often to check for SPA navigation (polled rather than patching the app's history API). */
const NAV_POLL = 300;
/** Wait for an animated frame resize to settle before re-reporting the selection. */
const RESIZE_SETTLE = 80;

// The canvas's port, from the tag the proxy injected (read while this script runs).
const shellPort = (document.currentScript as HTMLScriptElement | null)?.dataset.shellPort;

if (window.parent !== window && shellPort && !window.__canvasInspector) {
  waitForShell(shellPort, (shellOrigin) => {
    if (window.__canvasInspector) return;
    window.__canvasInspector = true;
    start(shellOrigin);
  });
}

function start(shellOrigin: string): void {
  const send = (msg: InspectorMessage) => window.parent.postMessage({ ...msg, channel: CHANNEL }, shellOrigin);
  let mode: InspectMode = 'inspect';
  const currentMode = () => mode;

  const overlay = new Overlay();
  const registry = new ElementRegistry();
  forwardCanvasGestures(send, currentMode); // before the picker: see forwardCanvasGestures
  const previews = new Previews(
    registry,
    (el) => {
      if (el === picker.selected) picker.report();
    },
    (ids) => send({ type: 'detached', ids }),
    (id) => send({ type: 'attached', id }),
  );
  // Before the picker, which swallows double-clicks. Only a draft has a file to write text to.
  const textEditor = location.pathname.startsWith(DRAFT_BASE) ? new TextEditor(send, currentMode) : null;
  const picker = new Picker(
    send,
    currentMode,
    registry,
    overlay,
    (el) => previews.props(el),
    (e) => !!textEditor?.owns(e),
  );

  const theme = new ThemeOverride();
  const pins = new PinTracker(send);
  const working = new WorkingMark((rect) => overlay.drawWorking(rect), resolveSelector);
  const windowUnits = new WindowUnits();
  const measureHeight = watchContentHeight((height, viewport) => send({ type: 'page-height', height, viewport }));
  const handle = (msg: ShellMessage) => {
    switch (msg.type) {
      case 'set-mode':
        mode = msg.mode;
        picker.clearHover();
        break;
      case 'set-style':
        previews.set(msg);
        break;
      case 'reset':
        previews.reset(msg.id, msg.selector ? { selector: msg.selector, text: msg.text, html: msg.html } : undefined);
        picker.report();
        break;
      case 'select': {
        const el = registry.own(msg.id);
        if (el?.isConnected) picker.select(el);
        break;
      }
      case 'select-parent':
        picker.selectParent();
        break;
      case 'select-child':
        picker.selectChild();
        break;
      case 'deselect':
        picker.select(null);
        break;
      case 'set-theme':
        theme.set(msg.theme, msg.value);
        picker.report();
        break;
      case 'describe': {
        const el = resolveSelector(msg.selector);
        const element = el ? snapshot(el, registry.idOf(el), previews.props(el)) : null;
        send({ type: 'described', requestId: msg.requestId, element });
        break;
      }
      case 'pin-window':
        windowUnits.pin(msg.height);
        break;
      case 'fit-height':
        measureHeight();
        break;
      case 'track-pins':
        pins.track(msg.pins);
        break;
      case 'working':
        working.set(msg.selector);
        break;
      case 'measure': {
        const el = resolveAnchor(msg)?.el ?? null;
        const cs = el ? getComputedStyle(el) : null;
        // Same reading as the snapshot the edit started from, so values compare like for like.
        const styles = Object.fromEntries(
          msg.props.map((p) => [p, cs ? (p === 'gap' ? gapOf(cs) : cs.getPropertyValue(p)) : '']),
        );
        send({ type: 'measured', requestId: msg.requestId, found: !!el, styles });
        break;
      }
    }
  };
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source === window.parent && e.origin === shellOrigin && isEnvelope<ShellMessage>(e.data)) handle(e.data);
  });

  // Redraw every frame: cheap, and keeps boxes right through scrolling,
  // animations, HMR and our own tweaks.
  const frame = () => {
    picker.draw();
    pins.update();
    working.update();
    requestAnimationFrame(frame);
  };

  // The frame resizes when the canvas switches device (animated): re-resolve
  // breakpoint previews every step, re-report the selection once it settles.
  let settle = 0;
  window.addEventListener('resize', () => {
    previews.refresh();
    clearTimeout(settle);
    settle = window.setTimeout(() => picker.report(), RESIZE_SETTLE);
  });

  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    send({ type: 'navigated', url: location.href, title: document.title });
  }, NAV_POLL);

  const ready = () => {
    overlay.mount();
    requestAnimationFrame(frame);
    send({ type: 'ready', url: location.href, title: document.title });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
}
