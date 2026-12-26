import type { ComponentProps } from 'react';
import { useAgentName } from './agentName.ts';
import { ClaudePanel } from './ClaudePanel.tsx';
import { CommentsPanel } from './CommentsPanel.tsx';
import { DesignPanel } from './DesignPanel.tsx';
import type { ClaudeDomain, CommentsDomain, EditsDomain, ShellDomains, ViewDomain } from './domains.ts';
import { sendState } from './editSending.ts';
import { Grabber } from './Grabber.tsx';
import type { Ready } from './ready.ts';
import './Panel.css';

const TAB_NAMES = { design: 'Design', comments: 'Comments' };

interface PanelProps extends Omit<ShellDomains, 'config'> {
  ready: Ready;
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

function claudeProps({ runs, sayings, target, ask }: ClaudeDomain): ComponentProps<typeof ClaudePanel> {
  return {
    unavailable: runs.unavailable,
    turns: runs.turns,
    approvals: runs.approvals,
    error: runs.error,
    notice: runs.notice,
    agent: runs.agent,
    agents: runs.agents,
    working: runs.working,
    sayings,
    target,
    onAsk: ask,
    onApprove: runs.approve,
    onAnswer: runs.answer,
    onStop: runs.stop,
    onReword: runs.reword,
    onUnqueue: runs.unqueue,
    onClear: runs.clear,
    onChoose: runs.choose,
  };
}

interface TabsProps {
  view: Pick<ViewDomain, 'panelView' | 'setPanelView'>;
  openCount: number;
  waiting: number;
}

function Tabs({ view, openCount, waiting }: TabsProps) {
  const { panelView, setPanelView } = view;
  const agent = useAgentName();
  return (
    <div className="panel-tabs" role="tablist" aria-label="Panel">
      {(['design', 'comments', 'claude'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={panelView === v}
          className={panelView === v ? 'on' : ''}
          onClick={() => setPanelView(v)}
        >
          {v === 'claude' ? agent : TAB_NAMES[v]}
          {v === 'comments' && openCount > 0 && <span className="count">{openCount}</span>}
          {v === 'claude' && waiting > 0 && <span className="count">{waiting}</span>}
        </button>
      ))}
    </div>
  );
}

/** The right panel: Design (the selection's properties, the edits, activity), Comments or Claude. */
export function Panel({ ready, view, board, selection, edits, comments, claude }: PanelProps) {
  const openCount = comments.threads.filter((t) => !t.resolved).length;
  return (
    <aside className="panel">
      <Grabber kind="panel" label="Resize the panel" />
      <Tabs view={view} openCount={openCount} waiting={claude.runs.approvals.length} />
      {view.panelView === 'claude' ? (
        <ClaudePanel {...claudeProps(claude)} />
      ) : view.panelView === 'comments' ? (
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
        />
      )}
    </aside>
  );
}
