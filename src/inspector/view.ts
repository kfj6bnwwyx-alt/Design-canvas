// The inspector that only reads (SPEC.md phase 8, "Inspecting"), for a published board. There is no proxy: a
// published draft carries its tag, and a site of the person's own can add it. It stays inert unless the page is
// framed by a board its tag names (boardOrigin.ts), and then it points, selects, comments and follows pins,
// reusing the full inspector's parts, but changes nothing on the page.

import { BOARD_ONLY_ACTIONS } from '../shared/input.ts';
import { CHANNEL, type InspectMode, type InspectorMessage } from '../shared/protocol.ts';
import { BOARD_ATTRIBUTE, SNAPSHOT_ATTRIBUTE } from '../shared/published.ts';
import { isReadingMessage } from '../shared/viewMessages.ts';
import { boardOrigins, isBoardOrigin } from './boardOrigin.ts';
import { watchContentHeight } from './contentHeight.ts';
import { forwardCanvasGestures } from './gestures.ts';
import { listenToShell, waitForWelcome } from './handshake.ts';
import { Overlay } from './overlay.ts';
import { ownScript } from './ownScript.ts';
import { Picker } from './picker.ts';
import { PinTracker } from './pins.ts';
import { pageTitle } from './privateEchoes.ts';
import { ElementRegistry } from './registry.ts';
import { handleShellMessage, type InspectorParts } from './shellMessages.ts';
import { SimilarMarks } from './similarMarks.ts';
import { reportLinkAt } from './snapshotLinks.ts';
import {
  followFrameResizes,
  holdMotionWhenIdle,
  redrawWhileBusy,
  reportNavigation,
  wakeOnPointer,
  whenParsed,
} from './wiring.ts';

// Read while this script runs: later there's no telling which tag it came from.
const tag = ownScript();
const boards = boardOrigins(tag?.getAttribute(BOARD_ATTRIBUTE), location.href);
// The server marks the tag of a last-seen snapshot's page; a published draft or a person's site has no such mark.
const snapshotPage = !!tag?.hasAttribute(SNAPSHOT_ATTRIBUTE);

if (window.parent !== window && boards && !window.__canvasInspector) {
  // As a `defer`red tag would: a snapshot carries this script in its own text, which runs before the page is parsed.
  afterParsing(() =>
    waitForWelcome(
      (origin) => isBoardOrigin(origin, boards),
      (boardOrigin, ticket) => {
        // The full inspector, injected by a local canvas, got there first.
        if (window.__canvasInspector) return;
        window.__canvasInspector = true;
        start(boardOrigin, ticket);
      },
    ),
  );
}

function afterParsing(fn: () => void): void {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}

function start(boardOrigin: string, ticket?: string): void {
  const envelope = ticket ? { channel: CHANNEL, ticket } : { channel: CHANNEL };
  const send = (msg: InspectorMessage) => window.parent.postMessage({ ...msg, ...envelope }, boardOrigin);
  // Before the parts: the picker stops a click from reaching listeners added after its own.
  const loop = wakeOnPointer();
  const motion = holdMotionWhenIdle();
  const { parts, overlay, picker, pins, similar } = createParts(send, motion.allow);
  redrawWhileBusy(loop, motion, {
    draw: () => {
      picker.draw();
      pins.update();
      similar.update();
    },
    changed: () => {
      pins.pageChanged();
      similar.pageChanged();
    },
    busy: () => picker.active || pins.active || similar.active,
    inUse: () => picker.inUse,
  });
  listenToShell(boardOrigin, (msg) => {
    if (!isReadingMessage(msg, snapshotPage)) return;
    handleShellMessage(msg, parts);
    loop.wake();
  });
  followFrameResizes(
    () => {},
    () => picker.report(),
  );
  reportNavigation(send);
  whenParsed(() => {
    overlay.mount();
    loop.start();
    send({ type: 'ready', url: location.href, title: pageTitle() });
  });
}

const ignore = () => {};

/**
 * The parts a board may use. The rest are stand-ins that do nothing, behind the allow-list: there are no previews,
 * so nothing is ever overridden.
 */
function createParts(send: (msg: InspectorMessage) => void, holdMotion: (hold: boolean) => void) {
  // Not `inspect`: a person's own site carrying the tag behaves as it always does until the board asks to inspect.
  let mode: InspectMode = 'interact';
  const currentMode = () => mode;

  const overlay = new Overlay();
  const registry = new ElementRegistry();
  // Before the picker, which swallows what it listens for.
  // Unchosen until the board says so (`set-focus`): Inspect and Comment hand every linked screen the pointer.
  const wheel = forwardCanvasGestures(send, currentMode, (action) => !BOARD_ONLY_ACTIONS.has(action));
  const picker = new Picker(send, currentMode, registry, overlay, () => []);
  const pins = new PinTracker(send);
  const similar = new SimilarMarks(
    send,
    (rects) => overlay.drawSimilar(rects),
    () => picker.selected,
  );
  const parts: InspectorParts = {
    send,
    setMode: (next) => {
      mode = next;
    },
    registry,
    previews: { set: ignore, reset: ignore, props: () => [], wears: () => false },
    picker,
    theme: { set: ignore },
    pins,
    working: { set: ignore },
    similar: snapshotPage ? similar : undefined,
    use: { set: ignore },
    holdMotion,
    windowUnits: { pin: ignore },
    measureHeight: watchContentHeight((height, viewport, layer, rendered) =>
      send({ type: 'page-height', height, viewport, layer, rendered }),
    ),
    wheel,
    replayPresses: snapshotPage,
    linkAt: snapshotPage ? (x, y) => reportLinkAt(send, x, y) : undefined,
  };
  return { parts, overlay, picker, pins, similar };
}
