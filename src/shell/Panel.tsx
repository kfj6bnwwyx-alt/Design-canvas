import type { ComponentProps } from 'react';
import { ClaudePanel } from './ClaudePanel.tsx';
import { CommentsPanel } from './CommentsPanel.tsx';
import { DesignPanel } from './DesignPanel.tsx';
import { sendState } from './editSending.ts';
import type { Ready, Shell } from './useShell.ts';
import type { PanelView } from './useUiState.ts';
import './Panel.css';

const TAB_NAMES: Record<PanelView, string> = { design: 'Design', comments: 'Comments', claude: 'Claude' };

interface Props {
  shell: Shell;
  ready: Ready;
}

function commentsProps({ shell, ready }: Props): ComponentProps<typeof CommentsPanel> {
  const { comments, commentFlow, editing } = shell;
  return {
    threads: comments.threads,
    openId: commentFlow.openThread,
    page: ready.active.path,
    detached: commentFlow.pins.detached,
    moved: new Set(commentFlow.pins.spots.filter((s) => s.moved).map((s) => s.thread.id)),
    repinning: commentFlow.repinning,
    onOpen: commentFlow.openFromList,
    onReply: comments.reply,
    onResolve: comments.resolve,
    onAsk: comments.ask,
    onDelete: comments.remove,
    onRepin: commentFlow.repin,
    error: commentFlow.commentError,
    me: shell.config.me,
    names: shell.mentionNames,
    linkedEdits: (id) =>
      editing.edits.edits
        .filter((t) => t.edit.thread === id)
        .map((t) => sendState(t, editing.sentEdits.sent[t.edit.id])),
  };
}

function claudeProps({ claude, asking }: Shell): ComponentProps<typeof ClaudePanel> {
  const { runs } = claude;
  return {
    unavailable: runs.unavailable,
    turns: runs.turns,
    approvals: runs.approvals,
    error: runs.error,
    notice: runs.notice,
    working: runs.working,
    target: asking,
    onAsk: claude.ask,
    onApprove: runs.approve,
    onStop: runs.stop,
    onClear: runs.clear,
  };
}

function Tabs({ shell }: { shell: Shell }) {
  const { panelView, setPanelView } = shell.ui;
  const openCount = shell.comments.threads.filter((t) => !t.resolved).length;
  const waiting = shell.claude.runs.approvals.length;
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
          {TAB_NAMES[v]}
          {v === 'comments' && openCount > 0 && <span className="count">{openCount}</span>}
          {v === 'claude' && waiting > 0 && <span className="count">{waiting}</span>}
        </button>
      ))}
    </div>
  );
}

/** The right panel: Design (the selection's properties, the edits, activity), Comments or Claude. */
export function Panel({ shell, ready }: Props) {
  const view = shell.ui.panelView;
  return (
    <aside className="panel">
      <Tabs shell={shell} />
      {view === 'claude' ? (
        <ClaudePanel {...claudeProps(shell)} />
      ) : view === 'comments' ? (
        <CommentsPanel {...commentsProps({ shell, ready })} />
      ) : (
        <DesignPanel shell={shell} ready={ready} />
      )}
    </aside>
  );
}
