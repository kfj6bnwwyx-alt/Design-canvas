import type { Action } from '../shared/input.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { deviceOf } from './board.ts';
import type { Inspectors } from './bridge.ts';
import type { TrackedEdit } from './edits.ts';
import type { useBoard } from './useBoard.ts';
import type { useCamera } from './useCamera.ts';
import type { useCommentFlow } from './useCommentFlow.ts';
import type { TextChange } from './useDraftText.ts';
import type { useEdits } from './useEdits.ts';
import type { useFrameStatus } from './useFrameStatus.ts';
import type { useSelection } from './useSelection.ts';
import type { PanelView } from './useUiState.ts';
import { applyWheel } from './viewport.ts';

type Message<T extends InspectorMessage['type']> = Extract<InspectorMessage, { type: T }>;

export interface MessageContext {
  boards: Pick<ReturnType<typeof useBoard>, 'board' | 'pageLoaded' | 'pageMeasured' | 'updateFrame'>;
  camera: Pick<ReturnType<typeof useCamera>, 'setView'>;
  commentFlow: Pick<ReturnType<typeof useCommentFlow>, 'closeFloating' | 'pageLoaded' | 'pinRects' | 'startComment'>;
  edits: Pick<ReturnType<typeof useEdits>, 'replay'>;
  selection: Pick<ReturnType<typeof useSelection>, 'elementGone' | 'elementSel' | 'setActiveId' | 'setSelection'>;
  status: Pick<ReturnType<typeof useFrameStatus>, 'elementAttached' | 'elementsDetached' | 'pageLoaded' | 'setTitle'>;
  inspectors: Inspectors;
  stage: HTMLElement | null;
  inSource: (t: TrackedEdit) => boolean;
  /** Tell a screen that just loaded the current mode and theme. */
  sendSettings: (frameId: string) => void;
  /** Someone changed text in place on a draft. */
  draftText: (frameId: string, page: string, change: TextChange) => void;
  setPanelView: (view: PanelView) => void;
  setPointerOver: (frameId: string, page: boolean, selection: boolean) => void;
  working: { pageLoaded: (frameId: string) => void };
  setSpaceHeld: (down: boolean) => void;
  run: (action: Action) => void;
  onMeasured: (msg: Message<'measured'>) => void;
  onDescribed: (msg: Message<'described'>) => void;
}

/** What the shell does about each message from a screen's inspector. */
export function handleInspectorMessage(frameId: string, msg: InspectorMessage, ctx: MessageContext): void {
  const { boards, camera, commentFlow, selection, status, inspectors } = ctx;
  const frame = boards.board?.frames.find((f) => f.id === frameId);
  switch (msg.type) {
    case 'ready':
      // A page that's reloaded under the pointer never said it left.
      ctx.setPointerOver(frameId, false, false);
      status.pageLoaded(frameId, msg.title);
      boards.pageLoaded(frameId);
      if (frame) inspectors.send(frameId, { type: 'pin-window', height: deviceOf(frame).height });
      inspectors.send(frameId, { type: 'fit-height' });
      commentFlow.pageLoaded(frameId);
      ctx.working.pageLoaded(frameId);
      selection.elementGone(frameId);
      boards.updateFrame(frameId, { path: pathOf(msg.url) });
      ctx.sendSettings(frameId);
      ctx.edits.replay(frameId, pathOf(msg.url), ctx.inSource);
      break;
    case 'draft-text':
      if (frame) ctx.draftText(frameId, frame.path, msg);
      break;
    case 'navigated':
      boards.updateFrame(frameId, { path: pathOf(msg.url) });
      status.setTitle(frameId, msg.title);
      break;
    case 'selected': {
      // One selection on the canvas: picking in another screen clears the old one.
      const { elementSel } = selection;
      if (elementSel && elementSel.frameId !== frameId) inspectors.send(elementSel.frameId, { type: 'deselect' });
      selection.setSelection({ kind: 'element', frameId, el: msg.element });
      commentFlow.closeFloating();
      selection.setActiveId(frameId);
      ctx.setPanelView('design');
      break;
    }
    case 'page-height':
      // Nothing rendered yet (an app still mounting) is no height to fit.
      if (msg.height > 0) boards.pageMeasured(frameId, { height: msg.height, viewport: msg.viewport });
      break;
    case 'deselected':
      selection.elementGone(frameId);
      break;
    case 'wheel': {
      // Page coords → viewport coords: the iframe's rect is already transformed.
      const f = inspectors.iframe(frameId)?.getBoundingClientRect();
      const vp = ctx.stage?.getBoundingClientRect();
      if (!f || !vp) break;
      camera.setView((v) => applyWheel(v, msg.wheel, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z));
      break;
    }
    case 'pan-by':
      camera.setView((v) => ({ ...v, x: v.x + msg.dx, y: v.y + msg.dy }));
      break;
    case 'pan-key':
      ctx.setSpaceHeld(msg.down);
      break;
    case 'shortcut':
      ctx.run(msg.action);
      break;
    case 'pointer-over':
      ctx.setPointerOver(frameId, msg.page, msg.selection);
      break;
    case 'measured':
      ctx.onMeasured(msg);
      break;
    case 'described':
      ctx.onDescribed(msg);
      break;
    case 'comment-at':
      commentFlow.startComment(frameId, msg.x, msg.y, msg.element);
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
  }
}

function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}
