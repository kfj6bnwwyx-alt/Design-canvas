import type { ComponentProps } from 'react';
import { CommentsPanel } from './CommentsPanel.tsx';
import { DesignPanel } from './DesignPanel.tsx';
import type { CommentsDomain, EditsDomain, ShellDomains } from './domains.ts';
import { sendState } from './editSending.ts';
import { Grabber } from './Grabber.tsx';
import { RightPanelIcon } from './icons.tsx';
import { turnAndFocus } from './panelFocus.ts';
import type { Ready } from './ready.ts';
import type { PanelsApi } from './usePanels.ts';
import './Panel.css';

const TAB_NAMES = { controls: 'Controls', comments: 'Comments' };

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

interface TabsProps {
  panels: PanelsApi;
  openCount: number;
}

const TABS = ['controls', 'comments'] as const;

function Tabs({ panels, openCount }: TabsProps) {
  const selected = panels.view === 'comments' ? 'comments' : 'controls';
  return (
    <div className="panel-tabs" role="tablist" aria-label="Panel">
      {TABS.map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={selected === v}
          className={selected === v ? 'on' : ''}
          onClick={() => panels.showRight(v)}
        >
          {TAB_NAMES[v]}
          {v === 'comments' && openCount > 0 && <span className="count">{openCount}</span>}
        </button>
      ))}
      <button
        type="button"
        className="icon"
        aria-label="Hide panel"
        title="Hide panel"
        onClick={() => turnAndFocus(panels.closeRight, '.panel-open.is-right')}
      >
        <RightPanelIcon />
      </button>
    </div>
  );
}

/** The right panel: Controls (the selection's properties, the edits, activity) or Comments. */
export function Panel({ shown, ready, view, board, selection, edits, comments, claude }: PanelProps) {
  const openCount = comments.threads.filter((t) => !t.resolved).length;
  // Closed, it stays mounted: what's asked of it as it opens (a name to copy, a label to write) finds it there.
  return (
    <aside className="panel" hidden={!shown}>
      <Grabber kind="panel" label="Resize the panel" />
      <Tabs panels={view.panels} openCount={openCount} />
      {view.panels.view === 'comments' ? (
        <CommentsPanel {...commentsProps(ready, (slug) => board.docs.bySlug[slug]?.title, comments, edits)} />
      ) : (
        <DesignPanel
          ready={ready}
          view={view}
          board={board}
          selection={selection}
          edits={edits}
          comments={comments}
          working={claude.runs.working}
          sendAbove={view.panels.shown.claude}
        />
      )}
    </aside>
  );
}
