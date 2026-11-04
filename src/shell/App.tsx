import { useEffect, useMemo, useRef, useState } from 'react';
import type { AskRequest } from '../shared/claude.ts';
import type { ProjectContext } from '../shared/context.ts';
import { draftSlug } from '../shared/drafts.ts';
import type { Action } from '../shared/input.ts';
import { mentionable } from '../shared/mentions.ts';
import { projectLabel } from '../shared/project.ts';
import type { InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import { AgentMarker, AgentStatusLine, useAgentStatus } from './AgentPresence.tsx';
import { AppDownNotice } from './AppDownNotice.tsx';
import { AskBar } from './AskBar.tsx';
import { askTarget } from './askTarget.ts';
import { boundsOf, deviceOf, type FrameModel, sizeOf } from './board.ts';
import { useInspectors } from './bridge.ts';
import { CommentPins } from './CommentPins.tsx';
import { runCanvasAction } from './canvasActions.ts';
import { type Scope, sendState } from './edits.ts';
import { handleInspectorMessage } from './inspectorMessages.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { nameIndex, selectionName } from './names.ts';
import { Panel, type PanelView } from './Panel.tsx';
import { SafeMode } from './SafeMode.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { Stage, type Tool } from './Stage.tsx';
import { scaleFor } from './scale.ts';
import { selectionBox, stillDrawn } from './selection.ts';
import { Toolbar } from './Toolbar.tsx';
import { useActivity } from './useActivity.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoard } from './useBoard.ts';
import { useBoardActions } from './useBoardActions.ts';
import { useBoardReports } from './useBoardReports.ts';
import { useCamera } from './useCamera.ts';
import { useCanvasConfig } from './useCanvasConfig.ts';
import { useClaude } from './useClaude.ts';
import { useCommentFlow } from './useCommentFlow.ts';
import { useComments } from './useComments.ts';
import { useDraftText } from './useDraftText.ts';
import { useEditSending } from './useEditSending.ts';
import { useEdits } from './useEdits.ts';
import { useFrameStatus } from './useFrameStatus.ts';
import { useInspectorSettings } from './useInspectorSettings.ts';
import { useLayers } from './useLayers.ts';
import { useOptions } from './useOptions.ts';
import { useProposals } from './useProposals.ts';
import { useSelection } from './useSelection.ts';
import { useSentEdits } from './useSentEdits.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useUndo } from './useUndo.ts';
import { useVerification } from './useVerification.ts';

const NO_FRAMES: FrameModel[] = [];

/** Breathing room between fitted content and the floating toolbar. */
const TOOLBAR_GAP = 8;

export function App() {
  const viewport = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const { target, appOrigin, safe, review, me, project, context } = useCanvasConfig();
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [labelFocus, setLabelFocus] = useState(0);
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [themeChoice, setThemeChoice] = useState<string | null>(null);
  const [copySignal, setCopySignal] = useState(0);
  const [panelView, setPanelView] = useState<PanelView>('design');
  const [askFocus, setAskFocus] = useState(0);
  const theme = context?.theme && context.theme.kind !== 'media' ? context.theme : null;
  const blocked = useBlockedNotices(!!safe);

  const boards = useBoard(target);
  const agentStatus = useAgentStatus();
  const { board, sizes } = boards;
  const { layers, show, toggle } = useLayers(target);
  // What's drawn: the board less anything hidden from view.
  const drawn = useMemo(() => board && visibleBoard(board, layers), [board, layers]);
  // Fitting keeps clear of the floating toolbar, measured rather than assumed.
  // Layout offsets ignore the slide-in transform, so this holds mid-animation too.
  const camera = useCamera(viewport, () => {
    const bar = toolbar.current;
    const stage = viewport.current;
    return uiHidden || !bar || !stage ? 0 : stage.clientHeight - bar.offsetTop + TOOLBAR_GAP;
  });
  const inspectors = useInspectors(appOrigin, onMessage);
  // Steps and payload values follow the detected CSS framework's scale.
  const scale = useMemo(() => scaleFor(project), [project]);
  const sentEdits = useSentEdits();
  const activity = useActivity();
  const comments = useComments();
  const edits = useEdits(board, inspectors, scale, project.framework, target);
  const status = useFrameStatus();
  const selection = useSelection(board, inspectors);
  const { active, elementSel, canvasSel, selFrame } = selection;
  const frames = board?.frames ?? NO_FRAMES;
  const sending = useEditSending({
    frames,
    edits,
    sentEdits,
    connected: status.connected,
    detached: status.detached,
  });
  const onMeasured = useVerification({
    edits: edits.edits,
    sent: sentEdits.sent,
    frames,
    connected: status.connected,
    inspectors,
    setStatus: sentEdits.setStatus,
    clearPreview: edits.clearPreview,
    restorePreview: edits.restorePreview,
  });
  useShortcuts(run, setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';
  // Breakpoint edits are limited to the device of the screen being edited.
  const scopeFrame = selFrame ?? active;
  const scopeDevice = scopeFrame ? deviceOf(scopeFrame) : null;
  const scope: Scope | null = scoped && scopeDevice ? { breakpoint: scopeDevice.name, media: scopeDevice.media } : null;

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(board?.frames ?? NO_FRAMES, status.titles, elementSel, edits.edits),
    [board?.frames, status.titles, elementSel, edits.edits],
  );
  useBoardReports(board, names);

  const sendSettings = useInspectorSettings(inspectors, board?.frames, mode, theme, themeChoice);
  const commentFlow = useCommentFlow({
    frames: board?.frames,
    sizes,
    connected: status.connected,
    activeFrame: active,
    comments,
    camera,
    inspectors,
    tool,
    setTool,
    setPanelView,
  });
  const actions = useBoardActions({
    boards,
    camera,
    selection,
    edits,
    sending,
    inspectors,
    appOrigin,
    show,
    setTool,
    setEditingNote,
    pageLeaving: status.pageLeaving,
    onDraftAdded: () => setAskFocus((n) => n + 1),
  });
  const claudeRuns = useClaude({
    onApproval: () => setPanelView('claude'),
    // A draft Claude changed by hand rather than with draft_screen hasn't reloaded yet.
    onFinished: (turn) => {
      if (turn.page && draftSlug(turn.page)) actions.reloadPage(turn.page);
    },
  });
  const askClaude = async (request: AskRequest) => {
    setPanelView('claude');
    await claudeRuns.ask(request);
  };

  // Text changed in place on a draft, and undo over that, the board and the edits.
  const draftText = useDraftText(actions.reloadPage);
  const snapshot = useMemo(
    () => board && { board, edits: edits.edits, drafts: draftText.drafts },
    [board, edits.edits, draftText.drafts],
  );
  const history = useUndo(snapshot, (to, from) => {
    boards.restore(to.board);
    edits.restore(to.edits);
    draftText.restore(to.drafts, from.drafts).catch(() => {});
    // A screen's page changing takes a load, unlike the rest of the board.
    for (const f of to.board.frames) {
      const was = from.board.frames.find((old) => old.id === f.id);
      if (was && was.path !== f.path) actions.navigate(f.id, f.path);
    }
    if (!stillDrawn(selection.selection, visibleBoard(to.board, layers), sizes)) selection.setSelection(null);
  });

  // Variants Claude proposes over MCP (propose_variant) appear beside their screen;
  // edits it suggests for a thread (suggest_edits) preview as unsent edits.
  const onDescribed = useProposals({
    frames,
    names,
    active,
    inspectors,
    groupOf: edits.groupOf,
    addVariant: boards.addVariant,
    addScreen: boards.addScreen,
    swapPage: actions.swapPage,
    reload: (frame) => actions.navigate(frame.id, frame.path),
    rename: (frame, name) => boards.updateFrame(frame.id, { name }),
    tagOption: (frame, optionOf) => boards.updateFrame(frame.id, { optionOf }),
    fork: edits.fork,
    propose: edits.propose,
    suggest: (frameId, el, prop, value, scope, thread) =>
      edits.change({ kind: 'element', frameId, el }, prop, value, scope, thread),
    reveal: actions.reveal,
  });

  const pickOption = useOptions({
    frames,
    checkpoint: history.checkpoint,
    removeFrames: boards.removeFrames,
    updateFrame: boards.updateFrame,
    discardVariant: sending.discardVariant,
    sendVersion: sending.sendVersion,
    readDraft: draftText.read,
    replaceDraft: draftText.replace,
    select: (id) => selection.selectItem({ kind: 'frame', id }),
    ask: askClaude,
  });

  // Something hidden lets go of the selection and any open comment.
  const toggleLayer = (layer: keyof Layers) => {
    const next = toggle(layer);
    if (next[layer]) return;
    if (layer === 'comments') commentFlow.closeFloating();
    if (board && !stillDrawn(selection.selection, visibleBoard(board, next), sizes)) selection.setSelection(null);
  };

  // Fit everything when the board first loads (instantly), and after hiding or
  // showing the UI (animated, alongside the toolbar sliding away).
  const loaded = !!board;
  const firstFit = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on load and on UI toggle only, not on every board change
  useEffect(() => {
    if (!drawn) return;
    const v = camera.fitting(boundsOf(drawn, sizes), 1);
    if (!v) return;
    if (firstFit.current) {
      firstFit.current = false;
      camera.jumpTo(v);
    } else {
      camera.animateTo(v);
    }
  }, [loaded, uiHidden]);

  // Read through a ref by the bridge, so it always sees the current render's state.
  function onMessage(frameId: string, msg: InspectorMessage) {
    handleInspectorMessage(frameId, msg, {
      boards,
      camera,
      commentFlow,
      edits,
      selection,
      status,
      inspectors,
      stage: viewport.current,
      inSource: sending.inSource,
      sendSettings,
      draftText: (frameId, page, change) => {
        history.checkpoint();
        draftText.commit(frameId, page, change).catch(() => {});
      },
      // Selecting an element shows its properties, but mustn't take Claude's conversation away mid-run.
      setPanelView: (view) => setPanelView((now) => (now === 'claude' ? now : view)),
      setSpaceHeld,
      run,
      onMeasured,
      onDescribed,
    });
  }

  function run(action: Action) {
    runCanvasAction(action, {
      boards,
      actions,
      camera,
      commentFlow,
      selection,
      inspectors,
      drawn,
      sizes,
      help,
      setHelp,
      undo: history.undo,
      redo: history.redo,
      setTool,
      show,
      toggleUi: () => setUiHidden((h) => !h),
      // The panel's name control does the copying, with its own feedback.
      copyName: () => {
        const kind = selection.selection?.kind;
        if (kind === 'element' || kind === 'frame') setCopySignal((n) => n + 1);
      },
    });
  }

  if (!board || !drawn || !active || !appOrigin) return <div className="app" />;

  const mentionNames = mentionable(comments.threads, me);
  const asking = askTarget(selection.selection, board);

  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}${boards.tidying ? ' is-tidying' : ''}`}>
      {/* The canvas fills the whole column; the controls float over it. */}
      <div className="stage-wrap">
        <Stage
          viewport={viewport}
          board={drawn}
          sizes={sizes}
          view={camera.view}
          setView={camera.setView}
          tool={tool}
          spaceHeld={spaceHeld}
          activeFrameId={active.id}
          selected={canvasSel}
          editingNote={editingNote}
          connected={status.connected}
          appOrigin={appOrigin}
          register={inspectors.register}
          onFrameLoad={inspectors.welcome}
          onBackgroundClick={(at) => {
            commentFlow.closeFloating();
            if (tool !== 'comment') return selection.clearSelection();
            commentFlow.placeComment({ kind: 'canvas', x: Math.round(at.x), y: Math.round(at.y) }, at);
          }}
          onSelect={selection.selectItem}
          onMove={boards.moveItem}
          onRenameFrame={actions.renameFrame}
          onFrameHeight={boards.setFrameHeight}
          onFitFrame={actions.fitFrame}
          onPick={(id) => pickOption(id).catch(() => {})}
          marker={<AgentMarker status={agentStatus} board={board} sizes={sizes} />}
          onEditNote={setEditingNote}
          onNoteChange={boards.updateNote}
          onConnect={actions.addConnector}
          onReconnect={boards.updateConnector}
          onEditLabel={() => {
            setPanelView('design');
            setLabelFocus((n) => n + 1);
          }}
        >
          <AgentStatusLine status={agentStatus} />
          <AppDownNotice target={target} />
          <CommentPins
            threads={layers.comments ? comments.threads : []}
            names={mentionNames}
            frames={board.frames}
            sizes={sizes}
            connected={status.connected}
            rects={commentFlow.pinRects}
            view={camera.view}
            selectedId={commentFlow.floating?.id ?? commentFlow.openThread}
            floating={commentFlow.floating}
            draft={commentFlow.draft?.at ?? null}
            onOpen={commentFlow.openFloating}
            onCloseFloating={commentFlow.closeFloating}
            onReply={comments.reply}
            onResolve={comments.resolve}
            onDelete={comments.remove}
            onPost={commentFlow.postComment}
            onCancel={commentFlow.cancelDraft}
          />
          <AskBar
            target={tool === 'inspect' && !uiHidden ? asking : null}
            box={selectionBox(selection.selection, board, sizes)}
            view={camera.view}
            stage={viewport.current}
            unavailable={claudeRuns.unavailable}
            focusSignal={askFocus}
            onAsk={askClaude}
          />
        </Stage>
        <div className="board-title" title={[target ?? '', ...project.notes, themeNote(context)].join('\n').trim()}>
          {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
          {projectLabel(project) && <span className="board-stack"> · {projectLabel(project)}</span>}
        </div>
        {safe && <SafeMode allow={safe.allow} notices={blocked} review={review} />}
        <Toolbar
          ref={toolbar}
          tool={tool}
          zoom={camera.view.z}
          canTidy={board.frames.length > 1}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          canZoomToSelection={!!selection.selection}
          hidden={uiHidden}
          theme={theme}
          themeChoice={themeChoice}
          onTheme={setThemeChoice}
          onTool={(t) => {
            if (t === 'comment') show('comments');
            if (t === 'connect') show('connectors');
            setTool(t);
          }}
          layers={layers}
          onToggleLayer={toggleLayer}
          run={run}
        />
      </div>

      {!uiHidden && (
        <Panel
          view={panelView}
          onView={setPanelView}
          comments={{
            threads: comments.threads,
            openId: commentFlow.openThread,
            page: active.path,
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
            me,
            names: mentionNames,
            linkedEdits: (id) =>
              edits.edits.filter((t) => t.edit.thread === id).map((t) => sendState(t, sentEdits.sent[t.edit.id])),
          }}
          claude={{
            unavailable: claudeRuns.unavailable,
            turns: claudeRuns.turns,
            approvals: claudeRuns.approvals,
            error: claudeRuns.error,
            working: claudeRuns.working,
            target: asking,
            onAsk: askClaude,
            onApprove: claudeRuns.approve,
            onStop: claudeRuns.stop,
            onClear: claudeRuns.clear,
          }}
          board={board}
          selection={selection.selection}
          selectionName={selectionName(selection.selection, names, board.frames)}
          copySignal={copySignal}
          host={target ?? ''}
          connected={status.connected}
          activeConnected={!!status.connected[active.id]}
          edits={edits.edits}
          scale={scale}
          scope={scope}
          scopeDevice={scopeDevice?.name ?? ''}
          changed={elementSel ? edits.changedProps(elementSel, scope) : new Set()}
          offScale={elementSel ? edits.offScaleProps(elementSel, scope) : new Set()}
          onScopeChange={setScoped}
          onStyle={(prop: StyleProp, value: string) => elementSel && edits.change(elementSel, prop, value, scope)}
          onSelectParent={() => run('select-parent')}
          onResetElement={sending.resetElement}
          onResetAll={sending.resetAll}
          sent={sentEdits.sent}
          onSend={sending.send}
          onWithdraw={(id) => sentEdits.withdraw([id]).catch(() => {})}
          onSelectEdit={(t) => inspectors.send(t.frameId, { type: 'select', id: t.elementId })}
          onFrameDevice={actions.resizeFrame}
          onDuplicateVariant={actions.duplicateAsVariant}
          onSendVersion={sending.sendVersion}
          versions={
            canvasSel?.kind === 'frame'
              ? sending.versionsOf(board.frames.find((f) => f.id === canvasSel.id) ?? active)
              : 0
          }
          held={sending.held}
          variantName={sending.variantName}
          isDetached={sending.isDetached}
          onOpenThread={(id) => {
            setPanelView('comments');
            commentFlow.openFromList(id);
          }}
          activity={activity}
          page={active.path}
          onRenameVariant={boards.renameVariant}
          onRenameFrame={actions.renameFrame}
          onFrameReady={(id, ready) => boards.updateFrame(id, { ready })}
          onFrameHeight={boards.setFrameHeight}
          frameHeight={(frame) => Math.round(sizeOf(frame, sizes).height)}
          heightSource={boards.heightSource}
          fullHeight={boards.fullHeight}
          onFitFrame={actions.fitFrame}
          onNavigate={actions.navigate}
          editingNote={editingNote}
          onNoteChange={boards.updateNote}
          onEditNote={setEditingNote}
          onConnectorChange={boards.updateConnector}
          labelFocus={labelFocus}
          onDelete={actions.deleteSelected}
          onHelp={() => setHelp(true)}
        />
      )}

      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

/** Why there's no theme menu when the app only follows the system setting. */
function themeNote(context: ProjectContext | null): string {
  return context?.theme?.kind === 'media'
    ? "The app's theme follows the system setting (prefers-color-scheme), which a page in a frame can't be given, so there's no theme menu."
    : '';
}
