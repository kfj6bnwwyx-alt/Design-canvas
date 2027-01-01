// Injected into every proxied HTML page. Inert unless the page is framed by the
// canvas shell, which answers its hello (see handshake.ts); then it wires the
// inspector's parts to the shell, on the shell's origin.

import { DRAFT_BASE } from '../shared/drafts.ts';
import { CHANNEL, type InspectMode, type InspectorMessage } from '../shared/protocol.ts';
import { watchContentHeight } from './contentHeight.ts';
import { readTree } from './elementTree.ts';
import { refreshOnPointer } from './embedShield.ts';
import { forwardCanvasGestures } from './gestures.ts';
import { listenToShell, waitForShell } from './handshake.ts';
import { InnerMotion } from './innerMotion.ts';
import { InstanceMarks } from './instanceMarks.ts';
import { BoardUse, hearChosen, pageHasFocus } from './inUse.ts';
import { reportLinks } from './links.ts';
import { tellMissingFonts } from './missingFonts.ts';
import { Overlay } from './overlay.ts';
import { ownScript } from './ownScript.ts';
import { reportModules } from './pageModules.ts';
import { PageSnapshots } from './pageSnapshots.ts';
import { Picker } from './picker.ts';
import { PinTracker } from './pins.ts';
import { Previews } from './previews.ts';
import { pageTitle } from './privateEchoes.ts';
import { countReach } from './reachCount.ts';
import { ElementRegistry } from './registry.ts';
import { RestyledReport } from './restyledReport.ts';
import { ScriptLoads } from './scriptLoads.ts';
import { SheetCells } from './sheetCells.ts';
import { handleShellMessage, type InspectorParts } from './shellMessages.ts';
import { SimilarMarks } from './similarMarks.ts';
import { resolveSelector } from './snapshot.ts';
import { StyleChanges } from './styleChanges.ts';
import { TextEditor } from './textEditor.ts';
import { ThemeOverride } from './theme.ts';
import { ThemeFollow } from './themeFollow.ts';
import { readTokenReport, TokenPreview } from './tokens.ts';
import { TreeWatch } from './treeWatch.ts';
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
const shellPort = ownScript()?.dataset.shellPort;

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
  const motion = holdMotionWhenIdle((held) => send({ type: 'motion-held', held }), new InnerMotion());
  const { parts, overlay, picker, pins, working, similar, instances, previews, chosen, use, styles, scripts } =
    createParts(send, motion.allow);
  redrawWhileBusy(loop, motion, {
    // Whether anything drawn moved: the loop runs every frame only while something does (redraw.ts).
    draw: () => {
      const boxes = picker.draw();
      picker.tellRect();
      const pinned = pins.update();
      const marked = working.update();
      const outlined = similar.update();
      const counted = instances.update();
      return boxes || pinned || marked || outlined || counted;
    },
    changed: () => {
      pins.pageChanged();
      similar.pageChanged();
      instances.pageChanged();
    },
    busy: () => picker.active || pins.active || working.active || similar.active || instances.active,
    // Claude working on something in it, focus in it, the board having chosen it or using it itself count as using it
    // (inUse.ts).
    inUse: () => picker.inUse || working.active || chosen() || use.active || pageHasFocus(),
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
  tellAsLeaving(previews, send);

  const ready = () => {
    overlay.mount();
    loop.start();
    // After the page's own first styles, which are no change.
    styles.start();
    scripts.start();
    reportModules((modules) => send({ type: 'modules-loaded', url: location.href, modules }));
    send({ type: 'ready', url: location.href, title: pageTitle() });
    // After `ready`, which is when the board forgets what the last page said.
    new SheetCells(send);
    tellMissingFonts(send);
    tellLinks();
  };
  whenParsed(ready);
}

/** As the page goes, say which edited elements it had: a reload that closes a dialog is told from a wrong change by it. */
function tellAsLeaving(previews: Previews, send: (msg: InspectorMessage) => void): void {
  // `beforeunload`, not `pagehide`: the board can't tell whose a message is once the document that sent it is gone.
  window.addEventListener('beforeunload', () => {
    const ids = previews.present();
    if (ids.length) send({ type: 'page-leaving', ids });
  });
}

/** The inspector's parts. Installed in this order: the gestures and the text editor before the picker, which swallows what they listen for. */
function createParts(send: (msg: InspectorMessage) => void, holdMotion: (hold: boolean) => void) {
  let mode: InspectMode = 'inspect';
  const currentMode = () => mode;

  const overlay = new Overlay();
  const registry = new ElementRegistry();
  // The picker is made below; a wheel can't come before it is.
  const { wheel, chosen } = hearChosen(forwardCanvasGestures(send, currentMode, undefined, () => picker.wheeled()));
  const previews = new Previews(
    registry,
    (el) => {
      if (el === picker.selected) picker.report();
    },
    (ids) => send({ type: 'detached', ids }),
    (id) => send({ type: 'attached', id }),
    (placed) => send({ type: 'placed', ...placed }),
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
  const similar = new SimilarMarks(
    send,
    (rects) => overlay.drawSimilar(rects),
    () => picker.selected,
  );
  const instances = new InstanceMarks(
    send,
    (rects) => overlay.drawInstances(rects),
    (el) => picker.select(el),
  );
  picker.beneath = (el) => previews.under(el);
  picker.onLost = () => similar.selectedLost();
  picker.takeOut = (x, y) => similar.takeAt(x, y);
  overlay.takeable = true;
  const use = new BoardUse();
  // A page that sets its own adoptedStyleSheets drops the preview; it is put back as the pointer comes over, as the shield is.
  const tokenPreview = new TokenPreview();
  refreshOnPointer(tokenPreview);
  const restyled = new RestyledReport(
    () => picker.selected,
    () => picker.report(),
  );
  restyled.follow(document);
  const styles = new StyleChanges(document, (count) => {
    send({ type: 'styles-changed', count });
    restyled.soon();
  });
  const scripts = new ScriptLoads();
  const themeFollow = new ThemeFollow(document, send);
  const treeWatch = new TreeWatch(document, () => send({ type: 'tree-changed' }));
  const parts: InspectorParts = {
    send,
    styles,
    scripts,
    setMode: (next) => {
      mode = next;
    },
    registry,
    previews,
    picker,
    theme: new ThemeOverride(),
    tree: { read: (ask) => readTree(document, registry, ask), follow: (on) => treeWatch.follow(on) },
    tokens: { preview: tokenPreview, read: readTokenReport },
    themeFollow,
    pins,
    working,
    similar,
    instances,
    countReach,
    use,
    holdMotion,
    windowUnits: new WindowUnits(),
    wheel,
    measureHeight: watchContentHeight((height, viewport, layer, rendered) =>
      send({ type: 'page-height', height, viewport, layer, rendered }),
    ),
    snapshots: new PageSnapshots(send, () => picker.inUse, {
      styleOf: (el) => previews.pageStyle(el),
      skip: (el) => el.localName.startsWith('canvas-inspector'),
    }),
  };
  return { parts, overlay, picker, pins, working, similar, instances, previews, chosen, use, styles, scripts };
}
