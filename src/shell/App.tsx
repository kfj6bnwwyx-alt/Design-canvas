import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Action, isTyping, keyBelongsToTarget, matchShortcut, SHORTCUTS } from '../shared/input.ts';
import type { ElementSnapshot, InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import {
  type Board,
  boundsOf,
  type CanvasItem,
  deviceOf,
  loadBoard,
  newId,
  placeFrame,
  STICKY_SIZE,
  type Sticky,
  samePage,
  saveBoard,
  sizeOf,
  tidyUp,
} from './board.ts';
import { useInspectors } from './bridge.ts';
import { CameraSpring, type Size, SizeSpring } from './camera.ts';
import { clipboardSink } from './delivery.ts';
import { EditsList } from './EditsList.tsx';
import { type EditContext, formatEditId, originalValue, recordChange, type Scope, type TrackedEdit } from './edits.ts';
import { FramePanel, StickyPanel } from './ItemPanels.tsx';
import { CursorIcon, FrameIcon, HandIcon, PlayIcon, StickyIcon, TidyIcon } from './icons.tsx';
import { SelectionPanel } from './SelectionPanel.tsx';
import { Stage, type Tool } from './Stage.tsx';
import { rawCss } from './scale.ts';
import { applyWheel, type Box, DEVICES, fitRect, LABEL_SPACE, stepZoom, type View, zoomAt } from './viewport.ts';

// Phase 2 replaces these with framework detection and a matching scale.
const scale = rawCss;
const DETECTED = { framework: 'unknown', css: scale.css } as const;

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof CursorIcon }[] = [
  { tool: 'inspect', label: 'Inspect', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'Hand', key: 'H', Icon: HandIcon },
  { tool: 'interact', label: 'Interact with the page', key: 'I', Icon: PlayIcon },
];

/** Height kept clear at the bottom of the canvas for the floating toolbar when fitting. */
const TOOLBAR_INSET = 56;

interface Selection {
  frameId: string;
  el: ElementSnapshot;
}

export function App() {
  const [target, setTarget] = useState<string | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  // Frame sizes mid-animation; a frame without an entry is its device's size.
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const [activeId, setActiveId] = useState('');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [selected, setSelected] = useState<CanvasItem | null>(null);
  const [editingSticky, setEditingSticky] = useState<string | null>(null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [tidying, setTidying] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  const viewport = useRef<HTMLElement>(null);

  // The inspector only knows "inspect" (it owns clicks) or "interact" (the page does).
  const mode: InspectMode = tool === 'interact' ? 'interact' : 'inspect';
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const runRef = useRef<(a: Action) => void>(() => {});
  const viewRef = useRef(view);
  viewRef.current = view;
  const editsRef = useRef(edits);
  editsRef.current = edits;

  const active = board?.frames.find((f) => f.id === activeId) ?? board?.frames[0];
  const selFrame = selection && board?.frames.find((f) => f.id === selection.frameId);
  const scopeDevice = deviceOf(selFrame ?? active ?? { id: '', path: '/', device: '', x: 0, y: 0 });
  const selectedFrame = selected?.kind === 'frame' ? board?.frames.find((f) => f.id === selected.id) : undefined;
  const selectedSticky = selected?.kind === 'sticky' ? board?.stickies.find((s) => s.id === selected.id) : undefined;
  const scope: Scope | null = scoped ? { breakpoint: scopeDevice.name, media: scopeDevice.media } : null;

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: { target: string }) => setTarget(c.target))
      .catch(() => setTarget('unknown'));
  }, []);

  useEffect(() => {
    if (!target) return;
    const b = loadBoard(target);
    setBoard(b);
    setActiveId(b.frames[0].id);
  }, [target]);

  // Save the layout (debounced) whenever it changes.
  useEffect(() => {
    if (!target || !board) return;
    const t = setTimeout(() => saveBoard(target, board), 300);
    return () => clearTimeout(t);
  }, [target, board]);

  const updateFrame = (id: string, patch: Partial<Board['frames'][number]>) =>
    setBoard((b) => b && { ...b, frames: b.frames.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const updateSticky = (id: string, patch: Partial<Sticky>) =>
    setBoard((b) => b && { ...b, stickies: b.stickies.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  // Camera and per-frame size springs.
  const camera = useMemo(() => new CameraSpring(setView), []);
  const sizeSprings = useRef(new Map<string, SizeSpring>());
  useEffect(
    () => () => {
      camera.cancel();
      sizeSprings.current.forEach((s) => s.cancel());
    },
    [camera],
  );
  /** Direct manipulation (wheel, drag, pinch) takes the camera immediately. */
  const userSetView = useCallback(
    (update: (v: View) => View) => {
      camera.cancel();
      setView(update);
    },
    [camera],
  );
  const viewportBox = () => viewport.current?.getBoundingClientRect() ?? null;
  const animateView = (to: View) => {
    const r = viewportBox();
    if (r) camera.animate(viewRef.current, to, r.width, r.height);
  };
  // Fitting leaves the strip under the floating toolbar clear.
  const fitBox = (box: Box | null, maxZoom: number, pad = 40) => {
    const r = viewportBox();
    const inset = uiHidden ? 0 : TOOLBAR_INSET;
    return r && box ? fitRect(box, r.width, r.height - inset, pad, maxZoom) : null;
  };

  const onMessage = useCallback((frameId: string, msg: InspectorMessage) => {
    switch (msg.type) {
      case 'ready':
        setConnected((c) => ({ ...c, [frameId]: true }));
        setSelection((s) => (s?.frameId === frameId ? null : s));
        updateFrame(frameId, { path: pathOf(msg.url) });
        inspectors.send(frameId, { type: 'set-mode', mode: modeRef.current });
        replay(frameId, pathOf(msg.url));
        break;
      case 'navigated':
        updateFrame(frameId, { path: pathOf(msg.url) });
        break;
      case 'selected':
        setSelection((prev) => {
          // One selection on the canvas: picking in another frame clears the old one.
          if (prev && prev.frameId !== frameId) inspectors.send(prev.frameId, { type: 'deselect' });
          return { frameId, el: msg.element };
        });
        setActiveId(frameId);
        setSelected(null);
        break;
      case 'deselected':
        setSelection((s) => (s?.frameId === frameId ? null : s));
        break;
      case 'wheel': {
        // Page coords → viewport coords: the iframe's rect is already transformed.
        const f = inspectors.iframe(frameId)?.getBoundingClientRect();
        const vp = viewport.current?.getBoundingClientRect();
        if (!f || !vp) break;
        userSetView((v) => applyWheel(v, msg.wheel, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z));
        break;
      }
      case 'pan-by':
        userSetView((v) => ({ ...v, x: v.x + msg.dx, y: v.y + msg.dy }));
        break;
      case 'pan-key':
        setSpaceHeld(msg.down);
        break;
      case 'shortcut':
        runRef.current(msg.action);
        break;
    }
    // `inspectors` and `userSetView` are stable.
  }, []);
  const inspectors = useInspectors(onMessage);

  /**
   * Re-apply the recorded edits for `page` in a frame that just loaded it: a
   * new frame, one that navigated there, or the original after a reload.
   * The elements are found again by selector.
   */
  function replay(frameId: string, page: string) {
    for (const t of editsRef.current) {
      if (!samePage(t.edit.element.page, page)) continue;
      for (const c of t.edit.changes) {
        inspectors.send(frameId, {
          type: 'set-style',
          id: t.elementId,
          selector: t.edit.element.selector,
          prop: c.prop as StyleProp,
          value: c.to,
          media: c.media ?? null,
        });
      }
    }
  }

  useEffect(() => {
    board?.frames.forEach((f) => inspectors.send(f.id, { type: 'set-mode', mode }));
    // Only on mode change; new frames get the mode when they report ready.
  }, [mode, inspectors]);

  // Fit everything when the board first loads (instantly) and after hiding or
  // showing the UI (animated, alongside the toolbar sliding away).
  const loaded = !!board;
  const firstFit = useRef(true);
  useEffect(() => {
    if (!board) return;
    const v = fitBox(boundsOf(board, sizes), 1);
    if (!v) return;
    if (firstFit.current) {
      firstFit.current = false;
      camera.cancel();
      setView(v);
    } else {
      animateView(v);
    }
  }, [loaded, uiHidden]);

  const setDevice = (frameId: string, name: string) => {
    const frame = board?.frames.find((f) => f.id === frameId);
    const device = DEVICES.find((d) => d.name === name);
    if (!board || !frame || !device) return;
    const from = sizeOf(frame, sizes);
    const to = { width: device.width, height: device.height };
    let spring = sizeSprings.current.get(frameId);
    if (!spring) {
      spring = new SizeSpring((size) => setSizes((s) => ({ ...s, [frameId]: size })));
      sizeSprings.current.set(frameId, spring);
    }
    spring.animate(from, to);
    updateFrame(frameId, { device: name });
    // With one screen the camera follows it; with several it stays put, as in Figma.
    if (board.frames.length === 1) {
      const v = fitBox({ x: frame.x, y: frame.y - LABEL_SPACE, width: to.width, height: to.height + LABEL_SPACE }, 1);
      if (v) animateView(v);
    }
  };

  const zoomTo = (z: (current: number) => number) => {
    const r = viewportBox();
    if (!r) return;
    const base = camera.target ?? view;
    animateView(zoomAt(base, r.width / 2, r.height / 2, z(base.z)));
  };

  const selectionBox = (): Box | null => {
    if (!board) return null;
    if (selection && selFrame) {
      const r = selection.el.rect;
      return { x: selFrame.x + r.x, y: selFrame.y + r.y, width: r.width, height: r.height };
    }
    const f = selected?.kind === 'frame' && board.frames.find((x) => x.id === selected.id);
    if (f) return { x: f.x, y: f.y - LABEL_SPACE, ...withLabel(sizeOf(f, sizes)) };
    const s = selected?.kind === 'sticky' && board.stickies.find((x) => x.id === selected.id);
    return s ? { x: s.x, y: s.y, ...STICKY_SIZE } : null;
  };

  const clearSelection = () => {
    if (selection) inspectors.send(selection.frameId, { type: 'deselect' });
    setSelection(null);
    setSelected(null);
  };

  const selectItem = (item: CanvasItem) => {
    if (selection) inspectors.send(selection.frameId, { type: 'deselect' });
    setSelection(null);
    setSelected(item);
    if (item.kind === 'frame') setActiveId(item.id);
  };

  const addFrame = () => {
    if (!board || !active) return;
    const frame = placeFrame(board, active.path, active.device, sizes);
    const next = { ...board, frames: [...board.frames, frame] };
    setBoard(next);
    selectItem({ kind: 'frame', id: frame.id });
    setActiveId(frame.id);
    const v = fitBox(boundsOf(next, sizes), 1);
    if (v) animateView(v);
  };

  const addSticky = () => {
    const r = viewportBox();
    if (!board || !r) return;
    // Centre of the viewport in world px.
    const x = (r.width / 2 - view.x) / view.z - STICKY_SIZE.width / 2;
    const y = (r.height / 2 - view.y) / view.z - STICKY_SIZE.height / 2;
    const sticky: Sticky = { id: newId('s'), x, y, text: '', color: 'yellow' };
    setBoard({ ...board, stickies: [...board.stickies, sticky] });
    selectItem({ kind: 'sticky', id: sticky.id });
    setEditingSticky(sticky.id);
  };

  const deleteSelected = () => {
    if (!board || !selected) return;
    if (selected.kind === 'sticky') {
      setBoard({ ...board, stickies: board.stickies.filter((s) => s.id !== selected.id) });
    } else if (board.frames.length > 1) {
      // Its edits stay in the list; the elements just aren't on screen any more.
      const frames = board.frames.filter((f) => f.id !== selected.id);
      setBoard({ ...board, frames });
      sizeSprings.current.get(selected.id)?.cancel();
      if (activeId === selected.id) setActiveId(frames[0].id);
    }
    setSelected(null);
  };

  const tidy = () => {
    if (!board) return;
    setTidying(true);
    setBoard({ ...board, frames: tidyUp(board.frames) });
    setTimeout(() => setTidying(false), 450);
  };

  const run = (action: Action) => {
    switch (action) {
      case 'tool-inspect':
        return setTool('inspect');
      case 'tool-hand':
        return setTool('hand');
      case 'tool-interact':
        return setTool('interact');
      case 'zoom-in':
        return zoomTo((z) => stepZoom(z, 1));
      case 'zoom-out':
        return zoomTo((z) => stepZoom(z, -1));
      case 'zoom-100':
        return zoomTo(() => 1);
      case 'zoom-fit': {
        const v = board && fitBox(boundsOf(board, sizes), 1);
        return v && animateView(v);
      }
      case 'zoom-selection': {
        const v = fitBox(selectionBox(), 4, 64);
        return v && animateView(v);
      }
      case 'deselect':
        return help ? setHelp(false) : clearSelection();
      case 'select-parent':
        return selection && inspectors.send(selection.frameId, { type: 'select-parent' });
      case 'select-child':
        return selection && inspectors.send(selection.frameId, { type: 'select-child' });
      case 'toggle-ui':
        return setUiHidden((h) => !h);
      case 'add-frame':
        return addFrame();
      case 'add-sticky':
        return addSticky();
      case 'delete':
        return deleteSelected();
      case 'tidy-up':
        return tidy();
      case 'help':
        return setHelp((h) => !h);
    }
  };
  runRef.current = run;

  // Shortcuts while focus is in the shell; the pages forward their own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // In the shell Space pans even with a toolbar button focused, as in Figma.
      if (e.code === 'Space' && !isTyping(e.target)) {
        e.preventDefault();
        if (!e.repeat) setSpaceHeld(true);
        return;
      }
      if (keyBelongsToTarget(e.target, e)) return;
      const action = matchShortcut(e);
      if (!action) return;
      e.preventDefault(); // e.g. not the browser's own ⌘+ page zoom
      runRef.current(action);
    };
    const onKeyUp = (e: KeyboardEvent) => e.code === 'Space' && setSpaceHeld(false);
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const ctx: EditContext = useMemo(() => {
    const ids = new Map<string, string>();
    return {
      ...DETECTED,
      idFor: (elementId) => {
        if (!ids.has(elementId)) ids.set(elementId, formatEditId(ids.size + 1));
        return ids.get(elementId)!;
      },
    };
  }, []);

  const change = (prop: StyleProp, value: string) => {
    if (!selection) return;
    const { frameId, el } = selection;
    const original = originalValue(edits, el.id, prop, scope) ?? el.styles[prop];
    // Going back to the original value removes the override instead of pinning it.
    const msg = {
      type: 'set-style',
      id: el.id,
      selector: el.selector,
      prop,
      value: value === original ? null : value,
      media: scope?.media ?? null,
    } as const;
    // Preview in every frame showing this page; the others find the element by selector.
    for (const f of board?.frames ?? []) {
      if (f.id === frameId || samePage(f.path, el.page)) inspectors.send(f.id, msg);
    }
    setEdits((list) =>
      recordChange(
        list,
        el,
        prop,
        scale.describe(prop, el.styles[prop]),
        scale.describe(prop, value),
        ctx,
        scope,
        frameId,
      ),
    );
  };

  const resetElement = (elementId: string) => {
    // Every frame: mirrors of the element may be anywhere.
    board?.frames.forEach((f) => inspectors.send(f.id, { type: 'reset', id: elementId }));
    setEdits((list) => list.filter((t) => t.elementId !== elementId));
  };

  const resetAll = () => {
    board?.frames.forEach((f) => inspectors.send(f.id, { type: 'reset' }));
    setEdits([]);
  };

  const navigate = (frameId: string, to: string) => {
    const p = to.startsWith('/') ? to : `/${to}`;
    setConnected((c) => ({ ...c, [frameId]: false }));
    updateFrame(frameId, { path: p });
    inspectors.iframe(frameId)?.contentWindow?.location.replace(p);
  };

  const changed = useMemo(() => {
    const t = selection && edits.find((e) => e.elementId === selection.el.id);
    const inScope = t ? t.edit.changes.filter((c) => (c.media ?? null) === (scope?.media ?? null)) : [];
    return new Set(inScope.map((c) => c.prop));
  }, [edits, selection, scope?.media]);

  if (!board || !active) return <div className="app" />;

  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}${tidying ? ' is-tidying' : ''}`}>
      {/* The canvas fills the whole column; the controls float over it. */}
      <div className="stage-wrap">
        <Stage
          viewport={viewport}
          board={board}
          sizes={sizes}
          view={view}
          setView={userSetView}
          tool={tool}
          spaceHeld={spaceHeld}
          activeFrameId={active.id}
          selected={selected}
          editingSticky={editingSticky}
          connected={connected}
          register={inspectors.register}
          onBackgroundClick={clearSelection}
          onSelect={selectItem}
          onMove={(item, x, y) =>
            item.kind === 'frame' ? updateFrame(item.id, { x, y }) : updateSticky(item.id, { x, y })
          }
          onEditSticky={setEditingSticky}
          onStickyChange={updateSticky}
        />
        <div className="board-title" title={target ?? ''}>
          {target && target !== 'unknown' ? new URL(target).host : 'Canvas'}
        </div>
        <div className="toolbar" role="toolbar" aria-label="Canvas tools" inert={uiHidden}>
          <div className="tools" role="radiogroup" aria-label="Tool">
            {TOOLS.map(({ tool: t, label, key, Icon }) => (
              <button
                key={t}
                role="radio"
                aria-checked={tool === t}
                aria-label={label}
                title={`${label}  ${key}`}
                className={`tool${tool === t ? ' on' : ''}`}
                onClick={() => setTool(t)}
              >
                <Icon />
              </button>
            ))}
          </div>
          <span className="tool-sep" />
          <button className="tool" onClick={addFrame} title="Add a screen  F" aria-label="Add a screen">
            <FrameIcon />
          </button>
          <button className="tool" onClick={addSticky} title="Add a sticky note  S" aria-label="Add a sticky note">
            <StickyIcon />
          </button>
          <span className="tool-sep" />
          <button
            className="tool"
            onClick={tidy}
            disabled={board.frames.length < 2}
            title="Tidy up screens into a row  ⌃⌥T"
            aria-label="Tidy up screens"
          >
            <TidyIcon />
          </button>
          <span className="tool-sep" />
          <ZoomMenu zoom={view.z} canZoomToSelection={!!(selection || selected)} run={run} />
        </div>
      </div>

      {!uiHidden && (
        <aside className="panel">
          {selection ? (
            <SelectionPanel
              el={selection.el}
              scale={scale}
              changed={changed}
              scope={scope}
              device={scopeDevice.name}
              onScopeChange={setScoped}
              onChange={change}
              onSelectParent={() => inspectors.send(selection.frameId, { type: 'select-parent' })}
              onReset={() => resetElement(selection.el.id)}
            />
          ) : selectedFrame ? (
            <FramePanel
              key={`${selectedFrame.id}:${selectedFrame.path}`}
              frame={selectedFrame}
              host={target ?? ''}
              connected={!!connected[selectedFrame.id]}
              canDelete={board.frames.length > 1}
              onDevice={(name) => setDevice(selectedFrame.id, name)}
              onNavigate={(path) => navigate(selectedFrame.id, path)}
              onDelete={deleteSelected}
            />
          ) : selectedSticky ? (
            <StickyPanel
              sticky={selectedSticky}
              onColor={(color) => updateSticky(selectedSticky.id, { color })}
              onEdit={() => setEditingSticky(selectedSticky.id)}
              onDelete={deleteSelected}
            />
          ) : (
            <p className="placeholder">
              {connected[active.id] ? 'Nothing selected' : 'Waiting for the page…'}
              <button className="link-btn" onClick={() => setHelp(true)}>
                Shortcuts <kbd>?</kbd>
              </button>
            </p>
          )}
          <EditsList
            edits={edits}
            selectedId={selection?.el.id ?? null}
            sink={clipboardSink}
            onSelect={(t) => inspectors.send(t.frameId, { type: 'select', id: t.elementId })}
            onRemove={(t) => resetElement(t.elementId)}
            onResetAll={resetAll}
          />
        </aside>
      )}

      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

const withLabel = (s: Size) => ({ width: s.width, height: s.height + LABEL_SPACE });

function ZoomMenu({
  zoom,
  canZoomToSelection,
  run,
}: {
  zoom: number;
  canZoomToSelection: boolean;
  run: (a: Action) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const items: { action: Action; label: string; keys: string; disabled?: boolean }[] = [
    { action: 'zoom-in', label: 'Zoom in', keys: '⌘+' },
    { action: 'zoom-out', label: 'Zoom out', keys: '⌘−' },
    { action: 'zoom-100', label: 'Zoom to 100%', keys: '⇧0' },
    { action: 'zoom-fit', label: 'Zoom to fit', keys: '⇧1' },
    { action: 'zoom-selection', label: 'Zoom to selection', keys: '⇧2', disabled: !canZoomToSelection },
  ];
  return (
    <div className="zoom-menu" ref={ref}>
      <button
        className="menu-select"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Zoom"
      >
        {Math.round(zoom * 100)}%
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((it) => (
            <button
              key={it.action}
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                run(it.action);
                setOpen(false);
              }}
            >
              <span>{it.label}</span>
              <kbd>{it.keys}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="help-backdrop" onPointerDown={onClose}>
      <div className="help" role="dialog" aria-label="Keyboard shortcuts" onPointerDown={(e) => e.stopPropagation()}>
        <h2>Shortcuts</h2>
        <dl>
          {SHORTCUTS.map((s) => (
            <div key={s.keys + s.label}>
              <dt>{s.label}</dt>
              <dd>
                <kbd>{s.keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}
