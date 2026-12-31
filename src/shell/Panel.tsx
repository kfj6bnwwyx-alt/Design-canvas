import type { ComponentProps } from 'react';
import { sendState } from '../model/editSending.ts';
import { CommentsPanel } from './CommentsPanel.tsx';
import { ComponentsView } from './ComponentsView.tsx';
import { openCount } from './commentsList.ts';
import { componentPageProps } from './componentPageProps.ts';
import { DesignPanel } from './DesignPanel.tsx';
import type { CommentsDomain, EditsDomain, ShellDomains } from './domains.ts';
import { Grabber } from './Grabber.tsx';
import { PanelViews } from './PanelViews.tsx';
import type { Ready } from './ready.ts';
import { selectionKey } from './selection.ts';
import { sheetScreen } from './sheetRun.ts';
import './Panel.css';

interface PanelProps extends Omit<ShellDomains, 'config'> {
  ready: Ready;
  shown: boolean;
}

/** The document whose threads alone are listed, if its card is still on the board. */
function docShown(ready: Ready, { docFilter }: CommentsDomain, titleOf: (slug: string) => string | undefined) {
  const card = docFilter && ready.board.docs?.find((d) => d.id === docFilter.cardId);
  return card ? { slug: card.slug, title: titleOf(card.slug) ?? card.slug, fresh: docFilter.fresh } : null;
}

function commentsProps(
  ready: Ready,
  titleOf: (slug: string) => string | undefined,
  comments: CommentsDomain,
  edits: Pick<EditsDomain, 'list' | 'sent' | 'holds'>,
): ComponentProps<typeof CommentsPanel> {
  return {
    threads: comments.threads,
    load: comments.load,
    onReload: comments.reload,
    openId: comments.openThread,
    page: ready.active.path,
    doc: docShown(ready, comments, titleOf),
    onAllDocs: () => comments.showOnDoc(null),
    onDocShown: comments.docFilterShown,
    detached: comments.pins.detached,
    moved: new Set(comments.pins.spots.filter((s) => s.moved).map((s) => s.thread.id)),
    repinning: comments.repinning,
    onOpen: comments.openFromList,
    onReply: comments.reply,
    onResolve: comments.resolve,
    onAsk: comments.ask,
    onDelete: comments.remove,
    onRepin: comments.repin,
    error: comments.commentError,
    me: comments.me,
    names: comments.names,
    holds: edits.holds,
    linkedEdits: (id) => edits.list.filter((t) => t.edit.thread === id).map((t) => sendState(t, edits.sent[t.edit.id])),
  };
}

/** The right panel: the board's list, the element tree, Controls (properties, edits, activity), Components or Comments. */
export function Panel(props: PanelProps) {
  const { shown, ready, view, board, selection, outline, edits, comments, claude, components } = props;
  const showing = view.panels.view;
  // Closed, it stays mounted: what's asked of it as it opens (a name to copy, a label to write) finds it there.
  return (
    <aside className="panel" hidden={!shown} aria-label="Board, layers and controls">
      <Grabber kind="panel" label="Resize the panel" />
      <PanelViews
        panels={view.panels}
        outline={outline}
        components={components}
        openThreads={openCount(comments.threads)}
        resetKey={`${selectionKey(selection.selected)} ${components.openId ?? ''}`}
      >
        {showing === 'components' && (
          <ComponentsView
            components={components}
            sheetScreen={(path) => sheetScreen(ready.board.frames, path)?.id ?? null}
            page={componentPageProps(ready, props)}
          />
        )}
        {showing === 'comments' && (
          <CommentsPanel {...commentsProps(ready, (slug) => board.docs.bySlug[slug]?.title, comments, edits)} />
        )}
        {showing === 'controls' && (
          <DesignPanel
            ready={ready}
            view={view}
            board={board}
            selection={selection}
            edits={edits}
            comments={comments}
            working={claude.runs.working}
            sendAbove={view.panels.shown.claude}
            onScreen={shown}
          />
        )}
      </PanelViews>
    </aside>
  );
}
