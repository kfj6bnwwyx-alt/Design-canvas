import { useCallback } from 'react';
import type { Doc } from '../model/board.ts';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { draftOnCanvas, draftOnDoc, draftOnScreen } from './commentDraft.ts';
import { type ShieldKind, whyNotInspectable } from './tools.ts';
import type { UnheardClick } from './unheardClick.ts';
import type { useNotice } from './useNotice.ts';
import type { usePictureTool } from './usePictureTool.ts';
import type { ViewerStateApi } from './useViewerState.ts';

interface Options {
  published: PublishedBoard;
  state: ViewerStateApi;
  notice: ReturnType<typeof useNotice>;
  pictures: Pick<ReturnType<typeof usePictureTool>, 'pick' | 'recorded'>;
  /** The page each linked screen shows now. */
  pages: Record<string, string>;
  /** Whether a screen's page loaded and has no inspector, so there's none to wait for. */
  noInspector: (screen: string) => boolean;
  askToOpen: (screen: string) => void;
  clearElement: () => void;
  showComments: () => void;
}

/**
 * What a click on the board does: on a screen's shield, on a document's card, on the board itself, on a pin, and on a
 * screen whose page never heard it.
 */
export function useBoardClicks(o: Options) {
  const { published, state, notice, pictures, noInspector, askToOpen, clearElement, showComments } = o;
  const { setDraft, selectThread } = state;

  const onShield = useCallback(
    (id: string, kind: ShieldKind, at: { x: number; y: number }) => {
      const frame = published.board.frames.find((f) => f.id === id);
      const source = published.sources[id];
      if (kind === 'open') askToOpen(id);
      else if (kind === 'why')
        notice.show(id, whyNotInspectable(source, pictures.recorded(id), !noInspector(id)), source?.kind === 'live');
      else if (kind === 'pick' || kind === 'pick-comment') void pictures.pick(id, kind, at);
      else if (frame) setDraft(draftOnScreen(frame, source, frame.path, at, null));
    },
    [published, askToOpen, notice, setDraft, pictures, noInspector],
  );

  const onBackgroundClick = (at: { x: number; y: number }) => {
    if (state.tool === 'comment') setDraft(draftOnCanvas(at));
    else if (state.element) clearElement();
  };

  /** With the Comment tool, a comment on the screen: only its page could say which element was there. */
  const onUnheard = ({ screen, at }: UnheardClick) => {
    const frame = published.board.frames.find((f) => f.id === screen);
    if (state.tool !== 'comment' || !frame) return;
    setDraft(draftOnScreen(frame, published.sources[screen], o.pages[screen] ?? frame.path, at, null));
  };

  /** A document's card, clicked with the Comment tool. */
  const onDoc = useCallback((card: Doc) => setDraft(draftOnDoc(published, card)), [published, setDraft]);

  const onPin = useCallback(
    (id: string) => {
      selectThread(id);
      showComments();
    },
    [selectThread, showComments],
  );

  return { onShield, onBackgroundClick, onUnheard, onDoc, onPin };
}
