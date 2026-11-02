import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CommentAnchor } from '../shared/comment.ts';
import type { ProjectContext } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import { mentionable } from '../shared/mentions.ts';
import { type ProjectInfo, projectLabel, UNKNOWN_PROJECT } from '../shared/project.ts';
import type { ElementSnapshot, InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import { AgentMarker, AgentStatusLine, useAgentStatus } from './AgentPresence.tsx';
import { AppDownNotice } from './AppDownNotice.tsx';
import {
  boundsOf,
  type CanvasItem,
  type ConnectorEnd,
  deviceOf,
  type FrameModel,
  NOTE_SIZE,
  samePage,
  sizeOf,
} from './board.ts';
import { useInspectors } from './bridge.ts';
import { CommentPins } from './CommentPins.tsx';
import { boardNotes, connectorLine, connectorRoute } from './connectors.ts';
import { needsSending, type Scope, sendState, type TrackedEdit, toPayload, undecided } from './edits.ts';
import { ALL_LAYERS, type Layers, loadLayers, saveLayers, visibleBoard } from './layers.ts';
import { nameIndex, selectedName } from './names.ts';
import { Panel, type PanelView } from './Panel.tsx';
import { offsetIn, PinRectStore, pinRefsFor, placePins, statusOf } from './pins.ts';
import { SafeMode } from './SafeMode.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { Stage, type Tool } from './Stage.tsx';
import { scaleFor } from './scale.ts';
import { isElement, type Selection } from './selection.ts';
import { Toolbar } from './Toolbar.tsx';
import { useActivity } from './useActivity.ts';
import { useBlockedNotices } from './useBlockedNotices.ts';
import { useBoard } from './useBoard.ts';
import { useCamera } from './useCamera.ts';
import { useComments } from './useComments.ts';
import { useEdits } from './useEdits.ts';
import { useProposals } from './useProposals.ts';
import { useSentEdits } from './useSentEdits.ts';
import { useShortcuts } from './useShortcuts.ts';
import { useVerification } from './useVerification.ts';
import { applyWheel, type Box, LABEL_SPACE, stepZoom } from './viewport.ts';

/** `/__canvas/api/config`, as served by server/canvas.ts. */
interface CanvasConfig {
  target: string;
  /** The proxied app's port: its own origin, on the shell's host. */
  appPort: number;
  safe?: boolean;
  allow?: string[];
  /** Your name in comments (the project's git user name). */
  person?: string;
}

const NO_FRAMES: FrameModel[] = [];

/** Breathing room between fitted content and the floating toolbar. */
const TOOLBAR_GAP = 8;

export function App() {
  const viewport = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<string | null>(null);
  // Where screens load the app from: the shell's host, the app's own port (a separate origin).
  const [appOrigin, setAppOrigin] = useState<string | null>(null);
  const [activeId, setActiveId] = useState('');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [labelFocus, setLabelFocus] = useState(0);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [safe, setSafe] = useState<{ allow: string[] } | null>(null);
  const [project, setProject] = useState<ProjectInfo>(UNKNOWN_PROJECT);
  const [context, setContext] = useState<ProjectContext | null>(null);
  const [themeChoice, setThemeChoice] = useState<string | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [copySignal, setCopySignal] = useState(0);
  // Per screen, the element ids whose previews couldn't find their element on this load.
  const [detached, setDetached] = useState<Record<string, Set<string>>>({});
  // Comments: the thread open in the panel, a pin being written, and where each screen sees pinned elements.
  const [openThread, setOpenThread] = useState<string | null>(null);
  // The comment floating open beside its pin, and the screen whose pin it was.
  const [floating, setFloating] = useState<{ id: string; frameId: string | null } | null>(null);
  // Your name, for @mentions.
  const [me, setMe] = useState('');
  const [draft, setDraft] = useState<{
    anchor: CommentAnchor;
    breakpoint?: string;
    at: { x: number; y: number };
    frameId: string | null;
  } | null>(null);
  const pinRects = useMemo(() => new PinRectStore(), []);
  // Re-renders only when a pin is found, moved or lost: not as pages scroll.
  useSyncExternalStore(pinRects.subscribe, () => statusOf(pinRects.get()));
  // A thread waiting for a click to pin it somewhere new.
  const [repinning, setRepinning] = useState<string | null>(null);
  // A comment change that failed out of view (re-pinning), shown in the Comments panel.
  const [commentError, setCommentError] = useState('');
  const [panelView, setPanelView] = useState<PanelView>('design');
  const [layers, setLayers] = useState<Layers>(ALL_LAYERS);
  const tracked = useRef<Record<string, string>>({});
  const theme = context?.theme && context.theme.kind !== 'media' ? context.theme : null;
  const blocked = useBlockedNotices(!!safe);

  const boards = useBoard(target);
  const agentStatus = useAgentStatus();
  const { board, sizes } = boards;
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
  // Applied (being checked) and verified edits are in the source: their previews stay off.
  // Versions not chosen stay off screen too.
  const inSource = (t: TrackedEdit) =>
    !!t.notChosen || ['applied', 'verified'].includes(sendState(t, sentEdits.sent[t.edit.id]));
  // Pages with several versions and none picked: their edits wait for "Send this version".
  const held = undecided(edits.edits, samePage, inSource);
  const onMeasured = useVerification({
    edits: edits.edits,
    sent: sentEdits.sent,
    frames: board?.frames ?? NO_FRAMES,
    connected,
    inspectors,
    setStatus: sentEdits.setStatus,
    clearPreview: edits.clearPreview,
    restorePreview: edits.restorePreview,
  });
  useShortcuts(run, setSpaceHeld);

  // The inspector knows "inspect" (it owns clicks), "comment" (clicks drop pins) or "interact" (the page has them).
  const mode: InspectMode = tool === 'interact' ? 'interact' : tool === 'comment' ? 'comment' : 'inspect';
  const active = board?.frames.find((f) => f.id === activeId) ?? board?.frames[0];
  const elementSel = isElement(selection) ? selection : null;
  const canvasSel: CanvasItem | null = selection && !isElement(selection) ? selection : null;
  const selFrame = elementSel ? board?.frames.find((f) => f.id === elementSel.frameId) : undefined;
  // Breakpoint edits are limited to the device of the screen being edited.
  const scopeFrame = selFrame ?? active;
  const scopeDevice = scopeFrame ? deviceOf(scopeFrame) : null;
  const scope: Scope | null = scoped && scopeDevice ? { breakpoint: scopeDevice.name, media: scopeDevice.media } : null;

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: CanvasConfig) => {
        setTarget(c.target);
        setAppOrigin(`${location.protocol}//${location.hostname}:${c.appPort}`);
        setSafe(c.safe ? { allow: c.allow ?? [] } : null);
        setMe(c.person ?? '');
        setLayers(loadLayers(c.target));
      })
      .catch(() => setTarget('unknown'));
    fetch('/__canvas/api/project')
      .then((r) => r.json())
      .then((p: ProjectInfo) => setProject(p))
      .catch(() => setProject(UNKNOWN_PROJECT));
    fetch('/__canvas/api/context')
      .then((r) => r.json())
      .then((c: ProjectContext) => setContext(c))
      .catch(() => {});
  }, []);

  // Every screen and edited (or selected) element by name, kept on the server for resolve_name.
  const names = useMemo(
    () => nameIndex(board?.frames ?? NO_FRAMES, titles, elementSel, edits.edits),
    [board?.frames, titles, elementSel, edits.edits],
  );
  useEffect(() => {
    const t = setTimeout(() => {
      fetch('/__canvas/api/names', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ names }),
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [names]);

  // The notes and lines as Claude reads them (get_board_notes); moving things around doesn't change this text.
  const forClaude = board ? JSON.stringify(boardNotes(board, names)) : null;
  useEffect(() => {
    if (!forClaude) return;
    const t = setTimeout(() => {
      fetch('/__canvas/api/board', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: forClaude,
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [forClaude]);

  // Variants Claude proposes over MCP (propose_variant) appear beside their screen;
  // edits it suggests for a thread (suggest_edits) preview as unsent edits.
  const onDescribed = useProposals({
    frames: board?.frames ?? NO_FRAMES,
    names,
    active,
    inspectors,
    groupOf: edits.groupOf,
    addVariant: boards.addVariant,
    addScreen: boards.addScreen,
    reload: (frame) => navigate(frame.id, frame.path),
    rename: (frame, name) => boards.updateFrame(frame.id, { name }),
    fork: edits.fork,
    propose: edits.propose,
    suggest: (frameId, el, prop, value, scope, thread) =>
      edits.change({ kind: 'element', frameId, el }, prop, value, scope, thread),
    reveal: (frame) => {
      if (!board) return;
      const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, frame] }, sizes), 1);
      if (v) camera.animateTo(v);
    },
  });

  // One theme for every screen; screens that load later get it on `ready`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately not re-sent when screens change
  useEffect(() => {
    if (!theme) return;
    for (const f of board?.frames ?? []) inspectors.send(f.id, { type: 'set-theme', theme, value: themeChoice });
  }, [themeChoice, theme, inspectors]);

  // Tell every screen when the mode changes; screens that load later get it on `ready`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately not re-sent when screens change
  useEffect(() => {
    for (const f of board?.frames ?? []) inspectors.send(f.id, { type: 'set-mode', mode });
  }, [mode, inspectors]);

  // Each screen follows the elements its page's threads are pinned to; sent only when the list changes.
  useEffect(() => {
    for (const f of board?.frames ?? []) {
      if (!connected[f.id]) continue;
      const pins = pinRefsFor(comments.threads, f, floating?.id ?? openThread);
      const key = JSON.stringify(pins);
      if (tracked.current[f.id] === key) continue;
      tracked.current[f.id] = key;
      inspectors.send(f.id, { type: 'track-pins', pins });
    }
  }, [board?.frames, connected, comments.threads, openThread, floating?.id, inspectors]);

  // Re-pinning belongs to its open thread: leaving it (or the thread going) disarms it, so a
  // later click never moves a thread that's out of sight. A thread deleted elsewhere closes.
  useEffect(() => {
    const exists = (id: string | null) => !!id && comments.threads.some((t) => t.id === id);
    if (repinning && (repinning !== openThread || !exists(repinning))) setRepinning(null);
    if (openThread && !exists(openThread)) setOpenThread(null);
    if (floating && !exists(floating.id)) setFloating(null);
  }, [openThread, repinning, floating, comments.threads]);

  // A pin being written (or moved) goes when the Comment tool does; picking the tool shows the threads.
  useEffect(() => {
    if (tool === 'comment') setPanelView('comments');
    else {
      setDraft(null);
      setRepinning(null);
    }
  }, [tool]);

  // Using a tool or adding a note brings its kind back into view, so what's made is never invisible.
  const show = (layer: keyof Layers) => {
    if (layers[layer] || !target) return;
    const next = { ...layers, [layer]: true };
    setLayers(next);
    saveLayers(target, next);
  };
  // Something hidden lets go of the selection and any open comment.
  const toggleLayer = (layer: keyof Layers) => {
    const next = { ...layers, [layer]: !layers[layer] };
    setLayers(next);
    if (target) saveLayers(target, next);
    if (next[layer]) return;
    if (layer === 'comments') setFloating(null);
    const stillThere = (s: Selection | null) => {
      if (!s || !board || s.kind === 'element') return true;
      const now = visibleBoard(board, next);
      if (s.kind === 'note') return now.notes.some((n) => n.id === s.id);
      if (s.kind !== 'connector') return true;
      const line = now.connectors.find((c) => c.id === s.id);
      return !!line && !!connectorLine(now, line, sizes, {});
    };
    setSelection((s) => (stillThere(s) ? s : null));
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
    switch (msg.type) {
      case 'ready':
        setConnected((c) => ({ ...c, [frameId]: true }));
        boards.pageLoaded(frameId);
        inspectors.send(frameId, { type: 'fit-height' });
        setDetached((d) => ({ ...d, [frameId]: new Set() }));
        // A new page load follows its pins afresh (sent by the effect above).
        delete tracked.current[frameId];
        pinRects.set(frameId, null);
        setTitles((t) => ({ ...t, [frameId]: msg.title }));
        setSelection((s) => (isElement(s) && s.frameId === frameId ? null : s));
        boards.updateFrame(frameId, { path: pathOf(msg.url) });
        inspectors.send(frameId, { type: 'set-mode', mode });
        if (theme && themeChoice !== null) inspectors.send(frameId, { type: 'set-theme', theme, value: themeChoice });
        edits.replay(frameId, pathOf(msg.url), inSource);
        break;
      case 'navigated':
        boards.updateFrame(frameId, { path: pathOf(msg.url) });
        setTitles((t) => ({ ...t, [frameId]: msg.title }));
        break;
      case 'selected':
        // One selection on the canvas: picking in another screen clears the old one.
        if (elementSel && elementSel.frameId !== frameId) inspectors.send(elementSel.frameId, { type: 'deselect' });
        setSelection({ kind: 'element', frameId, el: msg.element });
        setFloating(null);
        setActiveId(frameId);
        setPanelView('design');
        break;
      case 'page-height':
        // Nothing rendered yet (an app still mounting) is no height to fit.
        if (msg.height > 0) boards.pageMeasured(frameId, { height: msg.height, viewport: msg.viewport });
        break;
      case 'deselected':
        setSelection((s) => (isElement(s) && s.frameId === frameId ? null : s));
        break;
      case 'wheel': {
        // Page coords → viewport coords: the iframe's rect is already transformed.
        const f = inspectors.iframe(frameId)?.getBoundingClientRect();
        const vp = viewport.current?.getBoundingClientRect();
        if (!f || !vp) break;
        camera.setView((v) => applyWheel(v, msg.wheel, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z));
        break;
      }
      case 'pan-by':
        camera.setView((v) => ({ ...v, x: v.x + msg.dx, y: v.y + msg.dy }));
        break;
      case 'pan-key':
        setSpaceHeld(msg.down);
        break;
      case 'shortcut':
        run(msg.action);
        break;
      case 'measured':
        onMeasured(msg);
        break;
      case 'described':
        onDescribed(msg);
        break;
      case 'comment-at':
        startComment(frameId, msg.x, msg.y, msg.element);
        break;
      case 'pin-rects':
        pinRects.set(frameId, msg.rects);
        break;
      case 'detached':
        setDetached((d) => ({ ...d, [frameId]: new Set([...(d[frameId] ?? []), ...msg.ids]) }));
        break;
      case 'attached':
        setDetached((d) => {
          const next = new Set(d[frameId]);
          next.delete(msg.id);
          return { ...d, [frameId]: next };
        });
        break;
    }
  }

  /** Start writing a comment where the Comment tool clicked in a screen: on an element, or on the screen itself. */
  function startComment(frameId: string, x: number, y: number, element: ElementSnapshot | null) {
    const frame = board?.frames.find((f) => f.id === frameId);
    if (!frame) return;
    const size = sizeOf(frame, sizes);
    const anchor: CommentAnchor = element
      ? {
          kind: 'element',
          page: element.page,
          selector: element.selector,
          text: element.text,
          html: element.html,
          offset: offsetIn(element.rect, x, y),
        }
      : { kind: 'screen', page: frame.path, offset: offsetIn({ x: 0, y: 0, ...size }, x, y) };
    placeComment(anchor, { x: frame.x + x, y: frame.y + y }, deviceOf(frame).name, frameId);
  }

  /** A click with the Comment tool: moves the thread being re-pinned there, or starts a new one. */
  function placeComment(anchor: CommentAnchor, at: { x: number; y: number }, breakpoint?: string, frameId?: string) {
    setFloating(null);
    if (repinning) {
      const id = repinning;
      setRepinning(null);
      setTool('inspect');
      setOpenThread(id);
      setCommentError('');
      comments.move(id, anchor, breakpoint).catch((err: Error) => setCommentError(`Couldn’t move it: ${err.message}`));
      return;
    }
    setOpenThread(null);
    setDraft({ anchor, breakpoint, at, frameId: frameId ?? null });
  }

  /** Open a thread from the panel, bringing its pin into view (on the active screen, if it's there). */
  const openFromList = (id: string | null) => {
    setFloating(null);
    setOpenThread(id);
    setCommentError('');
    if (!id) return;
    // Read now, not from the last render: pins move as pages scroll without re-rendering the shell.
    const now = placePins(comments.threads, board?.frames ?? NO_FRAMES, sizes, connected, pinRects.get());
    const spots = now.spots.filter((s) => s.thread.id === id);
    const spot = spots.find((s) => s.frameId === active?.id) ?? spots[0];
    if (!spot) return;
    const v = camera.fitting({ x: spot.x - 240, y: spot.y - 180, width: 480, height: 360 }, camera.view.z);
    if (v) camera.animateTo(v);
  };

  const repin = (id: string | null) => {
    setRepinning(id);
    if (id) setTool('comment');
  };

  const postComment = async (body: string) => {
    if (!draft) return;
    const thread = await comments.create(draft.anchor, body, draft.breakpoint);
    setDraft(null);
    if (thread) setFloating({ id: thread.id, frameId: draft.frameId });
  };

  const mentionNames = mentionable(comments.threads, me);
  const pins = placePins(comments.threads, board?.frames ?? NO_FRAMES, sizes, connected, pinRects.get());

  // Discarding an edit Claude already has takes it back, so it isn't applied after all.
  const resetElement = (elementId: string) => {
    const id = edits.edits.find((t) => t.elementId === elementId)?.edit.id;
    edits.resetElement(elementId);
    if (id && sentEdits.sent[id]) sentEdits.withdraw([id]).catch(() => {});
  };
  const resetAll = () => {
    const ids = edits.edits.map((t) => t.edit.id).filter((id) => sentEdits.sent[id]);
    edits.resetAll();
    if (ids.length) sentEdits.withdraw(ids).catch(() => {});
  };
  /** An edit whose element no screen showing it could find again (it changed beyond recognition, or is gone). */
  const isDetached = (t: TrackedEdit) => {
    const showing = (board?.frames ?? []).filter(
      (f) => connected[f.id] && (t.group ? f.id === t.group : !f.variant) && samePage(f.path, t.edit.element.page),
    );
    return showing.length > 0 && showing.every((f) => detached[f.id]?.has(t.elementId));
  };

  const variantName = (group: string) => {
    const v = board?.frames.find((f) => f.id === group)?.variant;
    return v ? v.name.trim() || 'Variant' : undefined;
  };
  const send = () => sentEdits.send(toPayload(needsSending(edits.edits, sentEdits.sent, held), variantName));

  /** Versions of a frame's page that have edits: the ordinary screens' ('') and each variant's. */
  const versionsOf = (frame: FrameModel) =>
    new Set(edits.edits.filter((t) => samePage(t.edit.element.page, frame.path)).map((t) => t.group)).size;

  /**
   * Send one version of a page (this frame's): its edits go to Claude, the
   * others are marked not chosen, and any of theirs already sent are withdrawn.
   */
  const sendVersion = async (frameId: string) => {
    const frame = board?.frames.find((f) => f.id === frameId);
    if (!frame) return;
    const group = frame.variant ? frame.id : '';
    const next = edits.choose(group, frame.path, inSource);
    // Withdraw only what Claude hasn't acted on; applied and verified edits are already in the source.
    const dropped = next
      .filter((t) => t.notChosen && sentEdits.sent[t.edit.id]?.status === 'pending')
      .map((t) => t.edit.id);
    if (dropped.length) await sentEdits.withdraw(dropped);
    const chosen = next.filter((t) => t.group === group && samePage(t.edit.element.page, frame.path));
    const toSend = needsSending(chosen, sentEdits.sent);
    if (toSend.length) await sentEdits.send(toPayload(toSend, variantName));
  };

  const clearElement = () => {
    if (elementSel) inspectors.send(elementSel.frameId, { type: 'deselect' });
  };

  const clearSelection = () => {
    clearElement();
    setSelection(null);
  };

  const selectItem = (item: CanvasItem) => {
    clearElement();
    setSelection(item);
    if (item.kind === 'frame') setActiveId(item.id);
  };

  const selectionBox = (): Box | null => {
    if (!board || !selection) return null;
    if (selection.kind === 'element') {
      if (!selFrame) return null;
      const r = selection.el.rect;
      return { x: selFrame.x + r.x, y: selFrame.y + r.y, width: r.width, height: r.height };
    }
    if (selection.kind === 'frame') {
      const f = board.frames.find((x) => x.id === selection.id);
      if (!f) return null;
      const s = sizeOf(f, sizes);
      return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
    }
    if (selection.kind === 'connector') {
      const c = board.connectors.find((x) => x.id === selection.id);
      const line = c && connectorLine(board, c, sizes, {});
      if (!line) return null;
      const route = connectorRoute(line);
      const xs = route.map((p) => p.x);
      const ys = route.map((p) => p.y);
      const [x, y] = [Math.min(...xs), Math.min(...ys)];
      return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    }
    if (selection.kind === 'note') {
      const n = board.notes.find((x) => x.id === selection.id);
      return n ? { x: n.x, y: n.y, ...NOTE_SIZE } : null;
    }
    return null;
  };

  const addFrame = () => {
    if (!board || !active) return;
    const frame = boards.addFrame(active);
    if (!frame) return;
    selectItem({ kind: 'frame', id: frame.id });
    const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, frame] }, sizes), 1);
    if (v) camera.animateTo(v);
  };

  /** Copy a screen as a variant (with its page's edits, see useEdits.fork) and bring it into view. */
  const duplicateAsVariant = (frameId: string) => {
    const source = board?.frames.find((f) => f.id === frameId);
    if (!board || !source) return;
    const frame = boards.addVariant(source);
    if (!frame) return;
    edits.fork(source, frame, inSource);
    selectItem({ kind: 'frame', id: frame.id });
    const v = camera.fitting(boundsOf({ ...board, frames: [...board.frames, frame] }, sizes), 1);
    if (v) camera.animateTo(v);
  };

  const addNote = () => {
    show('notes');
    const c = camera.worldCenter();
    const note = boards.addNote(c.x - NOTE_SIZE.width / 2, c.y - NOTE_SIZE.height / 2);
    if (!note) return;
    selectItem({ kind: 'note', id: note.id });
    setEditingNote(note.id);
  };

  /** A line the Connector tool just drew: selected, ready to style or delete, with the tool put down. */
  const addConnector = (from: ConnectorEnd, to: ConnectorEnd) => {
    const connector = boards.addConnector(from, to);
    if (!connector) return;
    selectItem({ kind: 'connector', id: connector.id });
    setTool('inspect');
  };

  const deleteSelected = () => {
    const variant = canvasSel?.kind === 'frame' && board?.frames.find((f) => f.id === canvasSel.id)?.variant;
    if (!canvasSel || !boards.removeItem(canvasSel)) return;
    // A discarded variant takes its edits with it (and back from Claude, if sent).
    if (variant) {
      const mine = edits.edits.filter((t) => t.group === canvasSel.id);
      const ids = mine.map((t) => t.edit.id);
      // If this was the chosen version, the others on its page come back into play.
      const page = board?.frames.find((f) => f.id === canvasSel.id)?.path;
      const wasChosen = mine.length > 0 && mine.every((t) => !t.notChosen);
      if (page && wasChosen && edits.edits.some((t) => t.notChosen && samePage(t.edit.element.page, page))) {
        edits.reopen(page);
      }
      edits.removeGroup(canvasSel.id);
      const sent = ids.filter((id) => sentEdits.sent[id]);
      if (sent.length) sentEdits.withdraw(sent).catch(() => {});
    }
    // Edits made in a deleted screen stay in the list; their elements just aren't on screen.
    if (canvasSel.kind === 'frame' && canvasSel.id === activeId) setActiveId('');
    setSelection(null);
  };

  /** A variant's name is its variant's; any other screen's is its own. */
  const renameFrame = (frameId: string, name: string) => {
    if (board?.frames.find((f) => f.id === frameId)?.variant) boards.renameVariant(frameId, name);
    else boards.updateFrame(frameId, { name });
  };

  const fitFrame = (frameId: string) => {
    boards.fitToPage(frameId);
    inspectors.send(frameId, { type: 'fit-height' });
  };

  const resizeFrame = (frameId: string, device: string) => {
    const frame = board?.frames.find((f) => f.id === frameId);
    const to = boards.resizeFrame(frameId, device);
    // With one screen the camera follows it; with several it stays put, as in Figma.
    if (!frame || !to || board?.frames.length !== 1) return;
    const v = camera.fitting(
      { x: frame.x, y: frame.y - LABEL_SPACE, width: to.width, height: to.height + LABEL_SPACE },
      1,
    );
    if (v) camera.animateTo(v);
  };

  const navigate = (frameId: string, to: string) => {
    const path = to.startsWith('/') ? to : `/${to}`;
    setConnected((c) => ({ ...c, [frameId]: false }));
    boards.updateFrame(frameId, { path });
    // Allowed across origins: the shell can send its frame elsewhere, though it can't read the frame.
    if (appOrigin) inspectors.iframe(frameId)?.contentWindow?.location.replace(appOrigin + path);
  };

  function run(action: Action) {
    switch (action) {
      case 'tool-inspect':
        return setTool('inspect');
      case 'tool-hand':
        return setTool('hand');
      case 'tool-interact':
        return setTool('interact');
      case 'tool-comment':
        show('comments');
        return setTool('comment');
      case 'tool-connect':
        show('connectors');
        return setTool('connect');
      case 'zoom-in':
        return camera.zoomTo((z) => stepZoom(z, 1));
      case 'zoom-out':
        return camera.zoomTo((z) => stepZoom(z, -1));
      case 'zoom-100':
        return camera.zoomTo(() => 1);
      case 'zoom-fit': {
        const v = drawn && camera.fitting(boundsOf(drawn, sizes), 1);
        if (v) camera.animateTo(v);
        return;
      }
      case 'zoom-selection': {
        const v = camera.fitting(selectionBox(), 4, 64);
        if (v) camera.animateTo(v);
        return;
      }
      case 'deselect':
        if (help) return setHelp(false);
        if (draft) return setDraft(null);
        if (repinning) return setRepinning(null);
        if (floating) return setFloating(null);
        if (openThread) return setOpenThread(null);
        return clearSelection();
      case 'select-parent':
        if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-parent' });
        return;
      case 'select-child':
        if (elementSel) inspectors.send(elementSel.frameId, { type: 'select-child' });
        return;
      case 'toggle-ui':
        return setUiHidden((h) => !h);
      case 'add-frame':
        return addFrame();
      case 'add-note':
        return addNote();
      case 'delete':
        return deleteSelected();
      case 'tidy-up':
        return boards.tidy();
      case 'help':
        return setHelp((h) => !h);
      case 'copy-name':
        // The panel's name control does the copying, with its own feedback.
        if (selection?.kind === 'element' || selection?.kind === 'frame') setCopySignal((n) => n + 1);
        return;
    }
  }

  if (!board || !drawn || !active || !appOrigin) return <div className="app" />;

  const selectionName =
    (elementSel
      ? (names.find(
          (n) => n.kind === 'element' && n.selector === elementSel.el.selector && n.page === elementSel.el.page,
        )?.name ?? selectedName(elementSel, board.frames))
      : canvasSel?.kind === 'frame'
        ? names.find((n) => n.kind === 'screen' && n.frameId === canvasSel.id)?.name
        : undefined) ?? '';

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
          connected={connected}
          appOrigin={appOrigin}
          register={inspectors.register}
          onFrameLoad={inspectors.welcome}
          onBackgroundClick={(at) => {
            setFloating(null);
            if (tool !== 'comment') return clearSelection();
            placeComment({ kind: 'canvas', x: Math.round(at.x), y: Math.round(at.y) }, at);
          }}
          onSelect={selectItem}
          onMove={boards.moveItem}
          onRenameFrame={renameFrame}
          onFrameHeight={boards.setFrameHeight}
          onFitFrame={fitFrame}
          marker={<AgentMarker status={agentStatus} board={board} sizes={sizes} />}
          onEditNote={setEditingNote}
          onNoteChange={boards.updateNote}
          onConnect={addConnector}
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
            connected={connected}
            rects={pinRects}
            view={camera.view}
            selectedId={floating?.id ?? openThread}
            floating={floating}
            draft={draft?.at ?? null}
            onOpen={(id, frameId) => {
              setOpenThread(null);
              setFloating({ id, frameId });
            }}
            onCloseFloating={() => setFloating(null)}
            onReply={comments.reply}
            onResolve={comments.resolve}
            onDelete={comments.remove}
            onPost={postComment}
            onCancel={() => setDraft(null)}
          />
        </Stage>
        <div className="board-title" title={[target ?? '', ...project.notes, themeNote(context)].join('\n').trim()}>
          {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
          {projectLabel(project) && <span className="board-stack"> · {projectLabel(project)}</span>}
        </div>
        {safe && <SafeMode allow={safe.allow} notices={blocked} />}
        <Toolbar
          ref={toolbar}
          tool={tool}
          zoom={camera.view.z}
          canTidy={board.frames.length > 1}
          canZoomToSelection={!!selection}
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
            openId: openThread,
            page: active.path,
            detached: pins.detached,
            moved: new Set(pins.spots.filter((s) => s.moved).map((s) => s.thread.id)),
            repinning,
            onOpen: openFromList,
            onReply: comments.reply,
            onResolve: comments.resolve,
            onAsk: comments.ask,
            onDelete: comments.remove,
            onRepin: repin,
            error: commentError,
            me,
            names: mentionNames,
            linkedEdits: (id) =>
              edits.edits.filter((t) => t.edit.thread === id).map((t) => sendState(t, sentEdits.sent[t.edit.id])),
          }}
          board={board}
          selection={selection}
          selectionName={selectionName}
          copySignal={copySignal}
          host={target ?? ''}
          connected={connected}
          activeConnected={!!connected[active.id]}
          edits={edits.edits}
          scale={scale}
          scope={scope}
          scopeDevice={scopeDevice?.name ?? ''}
          changed={elementSel ? edits.changedProps(elementSel, scope) : new Set()}
          offScale={elementSel ? edits.offScaleProps(elementSel, scope) : new Set()}
          onScopeChange={setScoped}
          onStyle={(prop: StyleProp, value: string) => elementSel && edits.change(elementSel, prop, value, scope)}
          onSelectParent={() => run('select-parent')}
          onResetElement={resetElement}
          onResetAll={resetAll}
          sent={sentEdits.sent}
          onSend={send}
          onWithdraw={(id) => sentEdits.withdraw([id]).catch(() => {})}
          onSelectEdit={(t) => inspectors.send(t.frameId, { type: 'select', id: t.elementId })}
          onFrameDevice={resizeFrame}
          onDuplicateVariant={duplicateAsVariant}
          onSendVersion={sendVersion}
          versions={
            canvasSel?.kind === 'frame' ? versionsOf(board.frames.find((f) => f.id === canvasSel.id) ?? active) : 0
          }
          held={held}
          variantName={variantName}
          isDetached={isDetached}
          onOpenThread={(id) => {
            setPanelView('comments');
            openFromList(id);
          }}
          activity={activity}
          page={active.path}
          onRenameVariant={boards.renameVariant}
          onRenameFrame={renameFrame}
          onFrameReady={(id, ready) => boards.updateFrame(id, { ready })}
          onFrameHeight={boards.setFrameHeight}
          frameHeight={(frame) => Math.round(sizeOf(frame, sizes).height)}
          heightSource={boards.heightSource}
          onFitFrame={fitFrame}
          onNavigate={navigate}
          editingNote={editingNote}
          onNoteChange={boards.updateNote}
          onEditNote={setEditingNote}
          onConnectorChange={boards.updateConnector}
          labelFocus={labelFocus}
          onDelete={deleteSelected}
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

function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}
