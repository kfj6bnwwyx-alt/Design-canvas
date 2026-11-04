// Injected into every proxied HTML page. Inert unless the page is framed by the
// canvas shell, which answers its hello (see handshake.ts); then it wires the
// inspector's parts to the shell, on the shell's origin.

import { DRAFT_BASE } from '../shared/drafts.ts';
import { CHANNEL, type InspectMode, type InspectorMessage, isEnvelope, type ShellMessage } from '../shared/protocol.ts';
import { watchContentHeight } from './contentHeight.ts';
import { forwardCanvasGestures } from './gestures.ts';
import { waitForShell } from './handshake.ts';
import { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { PinTracker } from './pins.ts';
import { Previews } from './previews.ts';
import { ElementRegistry } from './registry.ts';
import { handleShellMessage, type InspectorParts } from './shellMessages.ts';
import { resolveSelector } from './snapshot.ts';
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
  const { parts, overlay, picker, pins, working, previews } = createParts(send);
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source === window.parent && e.origin === shellOrigin && isEnvelope<ShellMessage>(e.data)) {
      handleShellMessage(e.data, parts);
    }
  });
  followFrameResizes(previews, picker);
  reportNavigation(send);

  // Redraw every frame: cheap, and keeps boxes right through scrolling,
  // animations, HMR and our own tweaks.
  const frame = () => {
    picker.draw();
    pins.update();
    working.update();
    requestAnimationFrame(frame);
  };
  const ready = () => {
    overlay.mount();
    requestAnimationFrame(frame);
    send({ type: 'ready', url: location.href, title: document.title });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
}

/** The inspector's parts. Installed in this order: the gestures and the text editor before the picker, which swallows what they listen for. */
function createParts(send: (msg: InspectorMessage) => void) {
  let mode: InspectMode = 'inspect';
  const currentMode = () => mode;

  const overlay = new Overlay();
  const registry = new ElementRegistry();
  forwardCanvasGestures(send, currentMode);
  const previews = new Previews(
    registry,
    (el) => {
      if (el === picker.selected) picker.report();
    },
    (ids) => send({ type: 'detached', ids }),
    (id) => send({ type: 'attached', id }),
  );
  // Only a draft has a file to write text to.
  const textEditor = location.pathname.startsWith(DRAFT_BASE) ? new TextEditor(send, currentMode) : null;
  const picker = new Picker(
    send,
    currentMode,
    registry,
    overlay,
    (el) => previews.props(el),
    (e) => !!textEditor?.owns(e),
  );
  const pins = new PinTracker(send);
  const working = new WorkingMark((rect) => overlay.drawWorking(rect), resolveSelector);
  const parts: InspectorParts = {
    send,
    setMode: (next) => {
      mode = next;
    },
    registry,
    previews,
    picker,
    theme: new ThemeOverride(),
    pins,
    working,
    windowUnits: new WindowUnits(),
    measureHeight: watchContentHeight((height, viewport) => send({ type: 'page-height', height, viewport })),
  };
  return { parts, overlay, picker, pins, working, previews };
}

/** The frame resizes when the canvas switches device (animated): re-resolve breakpoint previews every step, re-report the selection once it settles. */
function followFrameResizes(previews: Previews, picker: Picker): void {
  let settle = 0;
  window.addEventListener('resize', () => {
    previews.refresh();
    clearTimeout(settle);
    settle = window.setTimeout(() => picker.report(), RESIZE_SETTLE);
  });
}

function reportNavigation(send: (msg: InspectorMessage) => void): void {
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    send({ type: 'navigated', url: location.href, title: document.title });
  }, NAV_POLL);
}
