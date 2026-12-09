// Injected into every proxied HTML page. Inert unless the page is framed by the
// canvas shell, which answers its hello (see handshake.ts); then it wires the
// inspector's parts to the shell, on the shell's origin.

import { DRAFT_BASE } from '../shared/drafts.ts';
import { CHANNEL, type InspectMode, type InspectorMessage } from '../shared/protocol.ts';
import { watchContentHeight } from './contentHeight.ts';
import { forwardCanvasGestures } from './gestures.ts';
import { listenToShell, waitForShell } from './handshake.ts';
import { reportLinks } from './links.ts';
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
import {
  followFrameResizes,
  holdMotionWhenIdle,
  redrawWhileBusy,
  reportNavigation,
  wakeOnPointer,
  whenParsed,
} from './wiring.ts';
import { WorkingMark } from './working.ts';

declare global {
  interface Window {
    __canvasInspector?: true;
  }
}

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
  // Before the parts: the picker stops a click from reaching listeners added after its own.
  const loop = wakeOnPointer();
  const motion = holdMotionWhenIdle();
  const { parts, overlay, picker, pins, working, previews } = createParts(send, motion.allow);
  redrawWhileBusy(loop, motion, {
    draw: () => {
      picker.draw();
      pins.update();
      working.update();
    },
    busy: () => picker.active || pins.active || working.active,
    inUse: () => picker.inUse,
  });
  listenToShell(shellOrigin, (msg) => {
    handleShellMessage(msg, parts);
    loop.wake();
  });
  followFrameResizes(
    () => previews.refresh(),
    () => picker.report(),
  );
  const tellLinks = reportLinks(send);
  reportNavigation(send, tellLinks);

  const ready = () => {
    overlay.mount();
    loop.start();
    send({ type: 'ready', url: location.href, title: document.title });
    tellLinks();
  };
  whenParsed(ready);
}

/** The inspector's parts. Installed in this order: the gestures and the text editor before the picker, which swallows what they listen for. */
function createParts(send: (msg: InspectorMessage) => void, holdMotion: (hold: boolean) => void) {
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
    true,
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
    holdMotion,
    windowUnits: new WindowUnits(),
    measureHeight: watchContentHeight((height, viewport) => send({ type: 'page-height', height, viewport })),
  };
  return { parts, overlay, picker, pins, working, previews };
}
