import type { ComponentProps } from 'react';
import { ClaudePanel } from './ClaudePanel.tsx';
import { CommentsPanel } from './CommentsPanel.tsx';
import { DesignPanel, type DesignPanelProps } from './DesignPanel.tsx';
import { sendState } from './editSending.ts';
import type { AskClaudeApi } from './useAskClaude.ts';
import type { CommentFlowApi } from './useCommentFlow.ts';
import type { CommentsApi } from './useComments.ts';
import type { PanelView, UiApi } from './useUiState.ts';
import './Panel.css';

const TAB_NAMES: Record<PanelView, string> = { design: 'Design', comments: 'Comments', claude: 'Claude' };

export interface PanelProps extends DesignPanelProps {
  ui: DesignPanelProps['ui'] & Pick<UiApi, 'panelView'>;
  comments: Pick<CommentsApi, 'threads' | 'reply' | 'resolve' | 'ask' | 'remove'>;
  commentFlow: DesignPanelProps['commentFlow'] &
    Pick<CommentFlowApi, 'openThread' | 'pins' | 'repinning' | 'repin' | 'commentError'>;
  claude: Pick<AskClaudeApi, 'ask' | 'runs'>;
  /** What asking Claude would be about. */
  asking: ComponentProps<typeof ClaudePanel>['target'];
  /** Your name, and those you can mention. */
  me: string;
  mentionNames: string[];
}

function commentsProps(props: PanelProps): ComponentProps<typeof CommentsPanel> {
  const { comments, commentFlow, editing, ready } = props;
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
    me: props.me,
    names: props.mentionNames,
    linkedEdits: (id) =>
      editing.edits.edits
        .filter((t) => t.edit.thread === id)
        .map((t) => sendState(t, editing.sentEdits.sent[t.edit.id])),
  };
}

function claudeProps({ claude, asking }: Pick<PanelProps, 'claude' | 'asking'>): ComponentProps<typeof ClaudePanel> {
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

function Tabs({ ui, comments, claude }: Pick<PanelProps, 'ui' | 'comments' | 'claude'>) {
  const { panelView, setPanelView } = ui;
  const openCount = comments.threads.filter((t) => !t.resolved).length;
  const waiting = claude.runs.approvals.length;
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
export function Panel(props: PanelProps) {
  const view = props.ui.panelView;
  return (
    <aside className="panel">
      <Tabs ui={props.ui} comments={props.comments} claude={props.claude} />
      {view === 'claude' ? (
        <ClaudePanel {...claudeProps(props)} />
      ) : view === 'comments' ? (
        <CommentsPanel {...commentsProps(props)} />
      ) : (
        <DesignPanel {...props} />
      )}
    </aside>
  );
}
