import type { Thread } from '../shared/comment.ts';
import { CommentsList } from './CommentsList.tsx';
import { ElementPanel } from './ElementPanel.tsx';
import type { ElementPanel as Panel } from './elementPanel.ts';

interface Props {
  /** The picked element's panel, when one is picked. */
  panel: Panel | null;
  saved: string | null;
  copySignal: number;
  onParent: () => void;
  onChild: () => void;
  onClearElement: () => void;
  commentsOpen: boolean;
  threads: Thread[];
  numbers: Map<string, number>;
  placed: Set<string>;
  selectedThread: string | null;
  onSelectThread: (threadId: string | null) => void;
}

/** The column beside the board: the picked element's values, and the comments. Nothing is drawn when neither shows. */
export function ViewerSide(p: Props) {
  if (!p.panel && !p.commentsOpen) return null;
  return (
    <aside className="viewer-side">
      {p.panel && (
        <ElementPanel
          panel={p.panel}
          saved={p.saved}
          copySignal={p.copySignal}
          onParent={p.onParent}
          onChild={p.onChild}
          onClose={p.onClearElement}
        />
      )}
      {p.commentsOpen && (
        <CommentsList
          threads={p.threads}
          numbers={p.numbers}
          placed={p.placed}
          selectedId={p.selectedThread}
          onSelect={p.onSelectThread}
        />
      )}
    </aside>
  );
}
