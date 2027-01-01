import { flushSync } from 'react-dom';
import { deviceOf, type FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { applyWheel } from '../model/viewport.ts';
import type { Action } from '../shared/input.ts';
import { samePage } from '../shared/paths.ts';
import type { ClickedElement, ElementSnapshot, InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { boardWheel } from './boardWheel.ts';
import type { Inspectors } from './bridge.ts';
import { classAnswers } from './classAnswers.ts';
import { clickAgain } from './clickAgain.ts';
import { type MenuAt, pagePointInWindow } from './contextMenu.ts';
import { departures } from './departures.ts';
import { firstAddresses } from './firstAddresses.ts';
import { frameHearing } from './frameHearing.ts';
import { type FrameOrigins, frameUrl, pagePath } from './frameOrigins.ts';
import { type FramePointer, screenPointer } from './framePointer.ts';
import { type FrameGate, screenGate } from './frameShortcuts.ts';
import { type HeldScreens, heldScreens } from './heldScreens.ts';
import { instanceCounts } from './instanceCounts.ts';
import { lateMoves } from './lateMoves.ts';
import { matchReads } from './matchReads.ts';
import { menuPicks } from './menuPicks.ts';
import { fontsMissing } from './missingFonts.ts';
import { otherReads } from './otherReads.ts';
import { pageModules } from './pageModules.ts';
import { placedInstances } from './placedInstances.ts';
import { reachAnswered } from './reachStore.ts';
import { letGoOnEscape, screenComments, screenKeys, screenPresses } from './screenFocus.ts';
import { screenHover } from './screenHover.ts';
import { tellScreen } from './screenLife.ts';
import { type ScreenMenuGate, screenMenus } from './screenMenus.ts';
import { moveOf } from './screenMoves.ts';
import { selectionRects } from './selectionRect.ts';
import { sheetReads } from './sheetReads.ts';
import { similarCounts } from './similarCounts.ts';
import { followAcrossLoad, followedPick, followReplaced } from './similarFollow.ts';
import { linkMove, noSnapshotNote } from './snapshotLinks.ts';
import { SNAPSHOT_FROM } from './snapshotMessages.ts';
import { carryOver } from './snapshotReading.ts';
import { snapshotStore } from './snapshotStore.ts';
import { snapshotTrail } from './snapshotTrail.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import { styleChanges } from './styleChanges.ts';
import { textHolds } from './textHolds.ts';
import type { BoardApi } from './useBoard.ts';
import type { CameraApi } from './useCamera.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import type { TextChange } from './useDraftText.ts';
import type { EditsApi } from './useEdits.ts';
import type { FrameStatusApi } from './useFrameStatus.ts';
import type { SelectionApi } from './useSelection.ts';

type Message<T extends InspectorMessage['type']> = Extract<InspectorMessage, { type: T }>;

export interface MessageContext {
  boards: Pick<BoardApi, 'board' | 'pageLoaded' | 'pageMeasured' | 'updateFrame'>;
  camera: Pick<CameraApi, 'setView' | 'getView'>;
  commentFlow: Pick<CommentFlowApi, 'closeFloating' | 'followAgain' | 'pageLoaded' | 'pinRects' | 'startComment'>;
  edits: Pick<EditsApi, 'replay' | 'followPage'>;
  selection: Pick<SelectionApi, 'elementGone' | 'elementSel' | 'setActiveId' | 'setSelection'>;
  status: Pick<FrameStatusApi, 'elementAttached' | 'elementsDetached' | 'pageLoaded' | 'setTitle'>;
  inspectors: Inspectors;
  origins: FrameOrigins | null;
  stage: HTMLElement | null;
  inSource: (t: TrackedEdit) => boolean;
  /** Tell a screen that just loaded the current mode and theme. */
  sendSettings: (frameId: string) => void;
  /** A page took its screen to another address by itself: not a step for undo (pageMoves.ts). */
  pageMoved: (frameId: string, from: string, to: string) => void;
  /** Someone pressed or typed in a screen's page: Claude's step for undo ends there, as it does on the board. Absent in tests. */
  personActed?: () => void;
  /** Someone changed text in place on a draft. */
  draftText: (frameId: string, page: string, change: TextChange) => Promise<void> | void;
  /** Load a screen's page again: a reload that was held while text was typed on it. */
  reloadScreen: (frameId: string) => void;
  /** An element was picked in a page: the right panel shows its controls, if it shows at all. */
  pickedInPage: () => void;
  /** Paths a page links to, to suggest as pages. */
  seePages: (links: string[]) => void;
  setPointerOver: (frameId: string, page: boolean, selection: boolean) => void;
  working: { pageLoaded: (frameId: string) => void };
  setSpaceHeld: (down: boolean) => void;
  run: (action: Action) => void;
  onMeasured: (msg: Message<'measured'>) => void;
  onTokensRead: (msg: Message<'tokens-read'>) => void;
  /** A screen's page changed its root's class or attributes by itself, while the Tokens panel follows it. */
  onRootChanged: () => void;
  onTreeRead: (frameId: string, msg: Message<'tree-read'>) => void;
  /** A screen's elements changed, while the Layers tab follows it. */
  onTreeChanged: (frameId: string) => void;
  /** A page, not a snapshot, loaded in a screen. Absent in tests. */
  onPageReady?: (frameId: string) => void;
  /** A page says an element is selected, other than one measured again. Absent in tests. */
  onElementSelected?: (frameId: string, elementId: string) => boolean;
  onDescribed: (msg: Message<'described'>, frameId: string) => void;
  onCandidates: (msg: Message<'candidates'>) => void;
  openMenu: (at: MenuAt) => void;
  /** A line over the board. */
  say: (text: string) => void;
  /** The mode the board is in, which decides what a click a screen made as the mode changed meant. Absent in tests. */
  mode?: InspectMode;
  /** The Interact tool is on: a page's right-clicks are its own, whatever its inspector says. */
  interacting: boolean;
  /** For tests: the gate a screen's shortcuts pass, what has focus in the shell, the menus' own gate, and the pointer. */
  gate?: FrameGate;
  focused?: () => Element | null;
  menuGate?: ScreenMenuGate;
  pointer?: Pick<FramePointer, 'isOver'>;
  /** For tests: which screens have something held still. */
  held?: Pick<HeldScreens, 'set'>;
}

/** What has the focus in the shell. */
const focusedIn = (ctx: MessageContext): Element | null => (ctx.focused ? ctx.focused() : document.activeElement);

/**
 * The screen's menu, asked for by a right-click in its page (at `point`, in page px) or the menu key pressed there (at
 * the screen's corner). A page's script could post either. A right-click counts while the shell's own pointer events
 * have the pointer on that screen (framePointer.ts); the key takes what a shortcut that saves takes (a real press in a
 * screen, not just the shell's own). Then both take what a menu from a screen takes (screenMenus.ts). The point is kept
 * on the screen, so a forged one can't put the menu out of sight.
 */
function screenMenu(
  frameId: string,
  point: { x: number; y: number; element?: ClickedElement } | null,
  ctx: MessageContext,
): void {
  const iframe = ctx.inspectors.iframe(frameId);
  if (!iframe) return;
  if (point && ctx.interacting) return;
  const allowed = point
    ? (ctx.pointer ?? screenPointer).isOver(iframe)
    : (ctx.gate ?? screenGate).mayRun('context-menu');
  if (!allowed) return;
  if (!(ctx.menuGate ?? screenMenus).mayOpen(focusedIn(ctx))) return;
  const box = iframe.getBoundingClientRect();
  const item = { kind: 'frame' as const, id: frameId };
  if (point)
    ctx.openMenu({
      item,
      ...pagePointInWindow(box, point.x, point.y, ctx.camera.getView().z),
      fromScreen: true,
      ...(point.element && { element: point.element }),
    });
  else ctx.openMenu({ item, x: box.left, y: box.top, fromScreen: true, byKey: true });
}

/** How many instances of a component an edit previews on in a screen's page. */
function placedHeard(frameId: string, msg: Message<'placed'>, ctx: MessageContext): void {
  const path = ctx.boards.board?.frames.find((f) => f.id === frameId)?.path;
  if (path !== undefined) placedInstances.heard(frameId, path, msg);
}

/** The address a page says it is at: the screen shows that now, and undo doesn't count the move as a step. */
function pageAddress(frameId: string, from: string | undefined, path: string, ctx: MessageContext): void {
  ctx.boards.updateFrame(frameId, { path });
  if (from !== undefined && from !== path) ctx.pageMoved(frameId, from, path);
  // One that moves after its add was answered is waited for again (lateMoves.ts).
  lateMoves.moved(frameId, from, path);
  // A screen Claude has just added is waited for until its page has said where it is (firstAddresses.ts).
  firstAddresses.reported(frameId);
}

/**
 * Text is being typed in a draft's screen, or that stopped. While it's typed the screen isn't loaded again (a change
 * of the file would take what's typed away); when it stops, and what was typed is in the file, the page is loaded if a
 * load was asked for meanwhile.
 */
function typing(frameId: string, active: boolean, ctx: MessageContext): void {
  if (active) {
    textHolds.begin(frameId);
    return;
  }
  void textHolds.end(frameId).then((owed) => owed && ctx.reloadScreen(frameId));
}

/**
 * The screen shows another page's snapshot, as a page's own move does (no step of undo's); its live page, which the app
 * being down left where it was, is sent to the page the screen shows once the app is back (snapshotTrail.ts).
 */
function showSnapshotOf(frameId: string, from: string, to: string, ctx: MessageContext): void {
  pageAddress(frameId, from, to, ctx);
  const { origins } = ctx;
  if (!origins) return;
  snapshotStore.whenBack(() => {
    const at = snapshotTrail.liveAt(frameId);
    const path = snapshotTrail.settle(frameId);
    if (path !== null) sendLivePage(frameId, at, frameUrl(origins, path), path);
  });
}

/** Sends a screen's live page, under its snapshot, to the page the screen now shows. */
function sendLivePage(frameId: string, at: string | undefined, url: string, path: string): void {
  const live = document.querySelector(`[data-canvas-item="frame:${frameId}"] > iframe`) as HTMLIFrameElement | null;
  if (!live?.contentWindow) return;
  // To the same document at a hash, the same one included, is a load with no hello to come.
  if (moveOf(at, path) !== 'load') frameHearing.movingWithin(frameId);
  live.contentWindow.location.replace(url);
}

/** Back on a screen's name bar: to the snapshot the last link followed was on, while the app is down. */
export function snapshotBack(frameId: string, ctx: MessageContext): void {
  const from = ctx.boards.board?.frames.find((f) => f.id === frameId)?.path;
  if (from === undefined || snapshotStore.isAppUp()) return;
  const to = snapshotTrail.back(frameId, from);
  if (to !== null) showSnapshotOf(frameId, from, to, ctx);
}

/**
 * A link clicked in a screen's snapshot (snapshotLinks.ts): the screen goes to that page's snapshot, with a way back on
 * its name bar. Where there's no snapshot of that page the screen stays and says so.
 */
function snapshotLinkClicked(frameId: string, frame: FrameModel, url: string, ctx: MessageContext): void {
  const width = deviceOf(frame).width;
  const move = linkMove(url, {
    appOrigin: ctx.origins?.app ?? null,
    current: frame.path,
    appDown: !snapshotStore.isAppUp(),
    interacting: ctx.interacting,
    asked: snapshotWindows.takeAsk(frameId),
    has: (path) => !!snapshotStore.frame(path, width).snapshot,
  });
  if (move.kind === 'missing') ctx.say(noSnapshotNote(move.path));
  if (move.kind !== 'go') return;
  snapshotTrail.followed(frameId, frame.path, move.path);
  showSnapshotOf(frameId, frame.path, move.path, ctx);
}

/** A page finished loading in a screen. Its address only counts if it's its own, and the rest is true of any load. */
function pageReady(frameId: string, msg: Message<'ready'>, from: string, ctx: MessageContext): void {
  const { boards, commentFlow, inspectors, selection, status } = ctx;
  const frame = boards.board?.frames.find((f) => f.id === frameId);
  const path = pagePath(msg.url, from);
  // What was picked on the screen's snapshot, which this page replaces: read before the selection is let go.
  const carried = carryOver(selection.elementSel, frameId);
  // What Show similar looks from, found again on the new page: the selection is kept until it is.
  const again = followAcrossLoad(similarCounts, selection.elementSel, frameId);
  tellScreen('loaded', frameId, {
    pointerLeft: (id) => ctx.setPointerOver(id, false, false),
    status: { pageLoaded: (id) => status.pageLoaded(id, msg.title) },
    sizes: boards,
    pins: commentFlow,
    working: ctx.working,
    held: ctx.held,
  });
  ctx.onPageReady?.(frameId);
  if (frame) inspectors.send(frameId, { type: 'pin-window', height: deviceOf(frame).height });
  inspectors.send(frameId, { type: 'fit-height' });
  if (!again) selection.elementGone(frameId);
  if (path) pageAddress(frameId, frame?.path, path, ctx);
  ctx.sendSettings(frameId);
  if (carried) snapshotWindows.handOver(frameId);
  const find = carried ?? again;
  if (find) inspectors.send(frameId, find);
  if (path) ctx.edits.replay(frameId, path, ctx.inSource);
  snapshotStore.pageReady(frameId, from, ctx.origins, (m) => inspectors.send(frameId, m));
}

/**
 * A screen's snapshot can be inspected: its inspector is up and its page has loaded. Its pins are followed afresh in it,
 * and it's given the mode and focus the live page has. Nothing else a page's load means applies: it has no address,
 * height or title of its own, and the live page's are still the screen's.
 */
function snapshotReady(frameId: string, ctx: MessageContext): void {
  ctx.commentFlow.followAgain(frameId);
  snapshotWindows.ready(frameId);
  ctx.sendSettings(frameId);
  // What was picked on the snapshot this one replaced, or on the one before the screen was last live, is picked again.
  const carried = carryOver(ctx.selection.elementSel, frameId);
  if (carried) ctx.inspectors.send(frameId, carried);
}

/** A page, or a screen's snapshot, finished loading in a screen. */
function pageOrSnapshotReady(frameId: string, msg: Message<'ready'>, from: string, ctx: MessageContext): void {
  if (from === SNAPSHOT_FROM) snapshotReady(frameId, ctx);
  else pageReady(frameId, msg, from, ctx);
}

/** Someone pressed or typed in a screen's page: where it goes from now is theirs, and Claude's step for undo ends. */
function acted(frameId: string, ctx: MessageContext): void {
  lateMoves.forget(frameId);
  ctx.personActed?.();
}

const runFromScreen = (frameId: string, action: Action, ctx: MessageContext) => {
  if (action === 'context-menu') return screenMenu(frameId, null, ctx);
  // Stepping takes the keyboard from wherever it is, so only for a key pressed in a page, which leaves the focus there,
  // and never while pages are being used, when a plain key is theirs and isn't sent on.
  if (action === 'step-through' && (ctx.interacting || focusedIn(ctx)?.tagName !== 'IFRAME')) return;
  if (!(ctx.gate ?? screenGate).mayRun(action)) return;
  // Esc pressed in a page lets go of the screen a comment chose, as Esc on the board does.
  if (action === 'deselect') screenComments.forget();
  ctx.run(action);
};

/** The selection is this element now, and its box is the one followed until it's measured again. */
function selectElement(frameId: string, el: ElementSnapshot, snapshot: boolean, ctx: MessageContext): void {
  ctx.selection.setSelection({ kind: 'element', frameId, el, ...(snapshot && { snapshot }) });
  selectionRects.measured(frameId, el.id, el.rect);
}

/** An element picked in a screen: the one selection on the canvas, its properties shown. */
function elementPicked(frameId: string, msg: Message<'selected'>, ctx: MessageContext, snapshot: boolean): void {
  const { selection, inspectors, commentFlow } = ctx;
  // One selection on the canvas: picking in another screen clears the old one.
  const { elementSel } = selection;
  if (elementSel && elementSel.frameId !== frameId) inspectors.send(elementSel.frameId, { type: 'deselect' });
  selectElement(frameId, msg.element, snapshot, ctx);
  commentFlow.closeFloating();
  selection.setActiveId(frameId);
  ctx.pickedInPage();
}

/** What's selected in a page, or in a screen's snapshot, which is read and never edited. */
function picked(frameId: string, msg: Message<'selected'>, from: string, ctx: MessageContext): void {
  const snapshot = from === SNAPSHOT_FROM;
  // A row picked in the tree is the person's click too, though its answer says no mode.
  const fromTree = !snapshot && !msg.again && !!ctx.onElementSelected?.(frameId, msg.element.id);
  // A click made just as the mode changed was the screen's old mode's, not what the person meant now: it picks nothing.
  if (!msg.again && msg.under && ctx.mode && msg.under !== ctx.mode) staleClick(frameId, msg, ctx);
  else if (msg.again) selectionMeasured(frameId, msg, ctx, snapshot);
  else if (!followed(frameId, msg, ctx, snapshot, !!msg.under || fromTree)) elementPicked(frameId, msg, ctx, snapshot);
}

/** What's selected in a page, and then what a row of the right-click menu wanted it selected for (menuPicks.ts). */
function pickedFor(frameId: string, msg: Message<'selected'>, from: string, ctx: MessageContext): void {
  const then = menuPicks.taken(frameId, msg);
  if (then) {
    // On the board and in the panel before it acts: it acts on what's selected.
    flushSync(() => picked(frameId, msg, from, ctx));
    then();
  } else picked(frameId, msg, from, ctx);
}

/**
 * The element Show similar looks from, found again after its page loaded: the selection moves to it and nothing else
 * changes, unlike a pick someone made.
 */
function followed(
  frameId: string,
  msg: Message<'selected'>,
  ctx: MessageContext,
  snapshot: boolean,
  clicked: boolean,
): boolean {
  const found = { kind: 'element' as const, frameId, el: msg.element, ...(snapshot && { snapshot }) };
  const ask = followedPick(similarCounts, found, clicked);
  if (!ask) return false;
  selectElement(frameId, msg.element, snapshot, ctx);
  const screens = ask.all ? (ctx.boards.board?.frames.map((f) => f.id) ?? []) : [frameId];
  for (const id of screens) ctx.inspectors.send(id, { type: 'show-similar', ask: similarCounts.ask() });
  return true;
}

/** Nothing is selected in a screen any more: let go of, or gone from its page, where Show similar looks for it again. */
function deselected(frameId: string, msg: Message<'deselected'>, ctx: MessageContext): void {
  const find = msg.gone ? followReplaced(similarCounts, ctx.selection.elementSel, frameId) : null;
  if (find) ctx.inspectors.send(frameId, find);
  else ctx.selection.elementGone(frameId);
}

/**
 * A click the screen took for a pick in the mode it was still in. It picks nothing; and if the board had just entered
 * Comment, the person meant a pin, which is dropped where the click was, so a click right after `C` isn't lost.
 */
function staleClick(frameId: string, msg: Message<'selected'>, ctx: MessageContext): void {
  ctx.inspectors.send(frameId, { type: 'deselect' });
  if (ctx.mode !== 'comment' || !msg.at) return;
  const onPage = msg.element.tag.toLowerCase() === 'body';
  ctx.commentFlow.startComment(frameId, msg.at.x, msg.at.y, onPage ? null : msg.element);
}

/**
 * The selected element measured again, as its page resized or a preview changed it. Nobody picked anything, so only
 * its snapshot changes: the panel stays where the person left it, Claude's answer included.
 */
function selectionMeasured(frameId: string, msg: Message<'selected'>, ctx: MessageContext, snapshot: boolean): void {
  const { elementSel } = ctx.selection;
  if (elementSel?.frameId === frameId) selectElement(frameId, msg.element, snapshot, ctx);
}

/** A click that asked for a comment pin: not when the board left Comment as it was made (it picks nothing either). */
function commentClicked(frameId: string, msg: Message<'comment-at'>, ctx: MessageContext): void {
  if (ctx.mode && ctx.mode !== 'comment') return;
  ctx.commentFlow.startComment(frameId, msg.x, msg.y, msg.element);
  // The click chooses the screen for the wheel, as a click in Interact does, though it picks nothing.
  screenComments.pressed(frameId, ctx.inspectors.iframe(frameId), performance.now());
}

/** How tall a page's content is. Nothing rendered yet (an app still mounting) is no height to fit. */
function pageHeight(frameId: string, msg: Message<'page-height'>, ctx: MessageContext): void {
  if (msg.height <= 0) return;
  const { height, viewport, layer, rendered } = msg;
  ctx.boards.pageMeasured(frameId, { height, viewport, layer, rendered });
}

/** A wheel turned in a screen's page that the board takes: it pans or zooms the board. */
function wheelOnBoard(frameId: string, msg: Message<'wheel'>, ctx: MessageContext): void {
  // No more than a real wheel could give: the page could have made it up.
  const now = performance.now();
  const iframe = ctx.inspectors.iframe(frameId);
  const wheel = boardWheel.fromScreen(frameId, iframe, msg.wheel, now);
  // Page coords → viewport coords: the iframe's rect is already transformed.
  const f = iframe?.getBoundingClientRect();
  const vp = ctx.stage?.getBoundingClientRect();
  if (!wheel || !f || !vp) return;
  ctx.camera.setView((v) => applyWheel(v, wheel, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z));
  boardWheel.moved(now, frameId);
}

/** Text of a draft changed in place, to write to its file. */
function draftTextTyped(
  frameId: string,
  frame: FrameModel | undefined,
  msg: Message<'draft-text'>,
  from: string,
  ctx: MessageContext,
): void {
  // A draft's own scripts don't run on the drafts' origin, so only the inspector can say this from there.
  if (frame && from === ctx.origins?.draft)
    textHolds.track(frameId, Promise.resolve(ctx.draftText(frameId, frame.path, msg)));
}

/** A page went to another address with no load: a route of its own, or a hash. */
function pageNavigated(
  frameId: string,
  frame: FrameModel | undefined,
  msg: Message<'navigated'>,
  from: string,
  ctx: MessageContext,
): void {
  const path = pagePath(msg.url, from);
  if (!path) return;
  pageAddress(frameId, frame?.path, path, ctx);
  // No load comes for it, so its edits are put on now; a plain #anchor is the page it was on.
  if (!frame || !samePage(frame.path, path)) ctx.edits.followPage(frameId, path, ctx.inSource);
  ctx.status.setTitle(frameId, msg.title);
  // A page that says where it is is there, whatever load its iframe fired for it (a change of hash fires one).
  frameHearing.alive(frameId);
}

/** How many times a page's stylesheets have changed, told as it happens or as the answer to a question. */
function stylesChanged(frameId: string, msg: Message<'styles-changed'>): void {
  styleChanges.set(frameId, msg.count, msg.scriptAt);
  if (msg.requestId) styleChanges.answered(msg.requestId);
}

/** The modules a page has loaded: only the app's own pages are made from the project's code. */
function noteModules(
  msg: Extract<InspectorMessage, { type: 'modules-loaded' }>,
  from: string,
  origins: FrameOrigins | null,
) {
  if (origins && from === origins.app) pageModules.note(pagePath(msg.url, from), msg.modules);
}

/** What a screen says of *Show similar*: its count, or a match the person took out there. */
function similarHeard(
  frameId: string,
  msg: Message<'similar-found' | 'similar-taken-out'>,
  ctx: MessageContext,
  from: string,
): void {
  if (msg.type === 'similar-found') similarCounts.answered(frameId, msg, from === SNAPSHOT_FROM);
  else similarCounts.takeOut(msg, ctx.boards.board?.frames ?? []);
}

/**
 * What the shell does about each message from a screen's inspector. `from` is the origin it came from: a page's own
 * scripts can post anything the inspector can, so what changes saved things is checked against it.
 */
export function handleInspectorMessage(
  frameId: string,
  msg: InspectorMessage,
  from: string,
  ctx: MessageContext,
): void {
  const { boards, camera, commentFlow, status, inspectors } = ctx;
  const frame = boards.board?.frames.find((f) => f.id === frameId);
  switch (msg.type) {
    case 'ready':
      pageOrSnapshotReady(frameId, msg, from, ctx);
      break;
    case 'draft-text':
      draftTextTyped(frameId, frame, msg, from, ctx);
      break;
    case 'text-editing':
      if (from === ctx.origins?.draft) typing(frameId, msg.active, ctx);
      break;
    case 'page-links':
      ctx.seePages(msg.links);
      break;
    case 'navigated':
      pageNavigated(frameId, frame, msg, from, ctx);
      break;
    case 'selected':
      pickedFor(frameId, msg, from, ctx);
      break;
    case 'page-height':
      pageHeight(frameId, msg, ctx);
      break;
    case 'deselected':
      deselected(frameId, msg, ctx);
      break;
    case 'wheel':
      wheelOnBoard(frameId, msg, ctx);
      break;
    case 'wheel-kept':
      boardWheel.kept(frameId, inspectors.iframe(frameId), performance.now());
      break;
    case 'click-again':
      clickAgain.say(frameId, msg.at);
      break;
    case 'pressed':
      clickAgain.press();
      if (screenPresses.pressed(frameId, inspectors.iframe(frameId), performance.now())) acted(frameId, ctx);
      break;
    case 'keyed':
      if (screenKeys.keyed(frameId, inspectors.iframe(frameId), performance.now())) acted(frameId, ctx);
      break;
    case 'escaped':
      letGoOnEscape(inspectors.iframe(frameId), ctx.run);
      break;
    case 'pan-by':
      camera.setView((v) => ({ ...v, x: v.x + msg.dx, y: v.y + msg.dy }));
      break;
    case 'pan-key':
      ctx.setSpaceHeld(msg.down);
      break;
    case 'shortcut':
      runFromScreen(frameId, msg.action, ctx);
      break;
    case 'selected-rect':
      selectionRects.moved(frameId, msg.id, msg.rect, msg.scrolled);
      break;
    case 'pointer-over':
      ctx.setPointerOver(frameId, msg.page, msg.selection);
      // A screen at rest wakes when the pointer stays on it (restingFacts.ts).
      screenHover.pointerOn(frameId, msg.page);
      break;
    case 'context-menu':
      if (frame) screenMenu(frameId, msg, ctx);
      break;
    case 'measured':
      ctx.onMeasured(msg);
      break;
    case 'tokens-read':
      ctx.onTokensRead(msg);
      break;
    case 'root-changed':
      ctx.onRootChanged();
      break;
    case 'tree-read':
      ctx.onTreeRead(frameId, msg);
      break;
    case 'tree-changed':
      ctx.onTreeChanged(frameId);
      break;
    case 'described':
      ctx.onDescribed(msg, frameId);
      break;
    case 'candidates':
      ctx.onCandidates(msg);
      break;
    case 'classes-probed':
      classAnswers.answered(frameId, msg);
      break;
    case 'styles-changed':
      stylesChanged(frameId, msg);
      break;
    case 'matches-read':
      matchReads.answered(msg);
      break;
    case 'measured-at':
      otherReads.answered(msg);
      break;
    case 'reach-counted':
      reachAnswered(frameId, msg);
      break;
    case 'placed':
      placedHeard(frameId, msg, ctx);
      break;
    case 'fonts-missing':
      fontsMissing(frameId, msg.fonts);
      break;
    case 'sheet-cells':
      sheetReads.set(frameId, msg.sheet);
      break;
    case 'instances-found':
      instanceCounts.answered(frameId, msg);
      break;
    case 'similar-found':
    case 'similar-taken-out':
      similarHeard(frameId, msg, ctx, from);
      break;
    case 'comment-at':
      commentClicked(frameId, msg, ctx);
      break;
    case 'motion-held':
      (ctx.held ?? heldScreens).set(frameId, msg.held);
      break;
    case 'pin-rects':
      commentFlow.pinRects.set(frameId, msg.rects);
      break;
    case 'detached':
      status.elementsDetached(frameId, msg.ids);
      break;
    case 'attached':
      status.elementAttached(frameId, msg.id);
      break;
    case 'page-leaving':
      departures.note(frameId, msg.ids);
      break;
    case 'link-clicked':
      if (frame && from === SNAPSHOT_FROM) snapshotLinkClicked(frameId, frame, msg.url, ctx);
      break;
    case 'modules-loaded':
      noteModules(msg, from, ctx.origins);
      break;
    case 'page-snapshot':
      snapshotStore.save(frameId, msg, from, ctx.origins, frame ? deviceOf(frame).width : null);
      break;
  }
}
