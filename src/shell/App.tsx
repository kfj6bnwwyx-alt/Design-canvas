import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTyping, keyBelongsToTarget, matchShortcut, SHORTCUTS, type Action } from '../shared/input.ts';
import type { ElementSnapshot, InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import { useInspector } from './bridge.ts';
import { clipboardSink } from './delivery.ts';
import { EditsList } from './EditsList.tsx';
import { formatEditId, originalValue, recordChange, type EditContext, type TrackedEdit } from './edits.ts';
import { CursorIcon, HandIcon, PlayIcon, ReloadIcon } from './icons.tsx';
import { rawCss } from './scale.ts';
import { SelectionPanel } from './SelectionPanel.tsx';
import { Stage, type Tool } from './Stage.tsx';
import { applyWheel, DEVICES, fitRect, fitView, stepZoom, zoomAt, type View } from './viewport.ts';

// Phase 2 replaces these with framework detection and a matching scale.
const scale = rawCss;
const DETECTED = { framework: 'unknown', css: scale.css } as const;

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof CursorIcon }[] = [
  { tool: 'inspect', label: 'Inspect', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'Hand', key: 'H', Icon: HandIcon },
  { tool: 'interact', label: 'Interact with the page', key: 'I', Icon: PlayIcon },
];

export function App() {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const [device, setDevice] = useState(DEVICES[1]);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [path, setPath] = useState('/');
  const [frameSrc, setFrameSrc] = useState('/');
  const [connected, setConnected] = useState(false);
  const [selection, setSelection] = useState<ElementSnapshot | null>(null);
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  // The inspector only knows "inspect" (it owns clicks) or "interact" (the page does).
  const mode: InspectMode = tool === 'interact' ? 'interact' : 'inspect';
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const runRef = useRef<(a: Action) => void>(() => {});

  useEffect(() => {
    fetch('/__canvas/api/config')
      .then((r) => r.json())
      .then((c: { target: string }) => setTarget(c.target))
      .catch(() => setTarget(null));
  }, []);

  const onMessage = useCallback((msg: InspectorMessage) => {
    switch (msg.type) {
      case 'ready':
        setConnected(true);
        setSelection(null);
        setPath(pathOf(msg.url));
        send({ type: 'set-mode', mode: modeRef.current });
        break;
      case 'navigated':
        setPath(pathOf(msg.url));
        break;
      case 'selected':
        setSelection(msg.element);
        break;
      case 'deselected':
        setSelection(null);
        break;
      case 'wheel': {
        // Page coords → viewport coords: the iframe's rect is already transformed.
        const f = frame.current?.getBoundingClientRect();
        const vp = viewport.current?.getBoundingClientRect();
        if (!f || !vp) break;
        setView((v) => applyWheel(v, msg.wheel, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z));
        break;
      }
      case 'pan-by':
        setView((v) => ({ ...v, x: v.x + msg.dx, y: v.y + msg.dy }));
        break;
      case 'pan-key':
        setSpaceHeld(msg.down);
        break;
      case 'shortcut':
        runRef.current(msg.action);
        break;
    }
    // `send` is stable, so the handler never needs to change.
  }, []);
  const send = useInspector(frame, onMessage);
  useEffect(() => send({ type: 'set-mode', mode }), [mode, send]);

  const viewportSize = () => viewport.current?.getBoundingClientRect() ?? null;
  const fit = useCallback(() => {
    const r = viewport.current?.getBoundingClientRect();
    if (r) setView(fitView(device, r.width, r.height));
  }, [device]);
  // Fit on load, on device change, and when hiding/showing UI resizes the stage.
  useEffect(fit, [fit, uiHidden]);

  const zoomTo = (z: number) => {
    const r = viewportSize();
    if (r) setView((v) => zoomAt(v, r.width / 2, r.height / 2, z));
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
        return zoomTo(stepZoom(view.z, 1));
      case 'zoom-out':
        return zoomTo(stepZoom(view.z, -1));
      case 'zoom-100':
        return zoomTo(1);
      case 'zoom-fit':
        return fit();
      case 'zoom-selection': {
        const r = viewportSize();
        // The frame sits at the world origin, so page coords are world coords.
        if (r && selection) setView(fitRect(selection.rect, r.width, r.height, 64));
        return;
      }
      case 'deselect':
        return help ? setHelp(false) : send({ type: 'deselect' });
      case 'select-parent':
        return send({ type: 'select-parent' });
      case 'select-child':
        return send({ type: 'select-child' });
      case 'toggle-ui':
        return setUiHidden((h) => !h);
      case 'help':
        return setHelp((h) => !h);
    }
  };
  runRef.current = run;

  // Shortcuts while focus is in the shell; the page forwards its own.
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
    const original = originalValue(edits, selection.id, prop) ?? selection.styles[prop];
    // Going back to the original value removes the override instead of pinning it.
    send({ type: 'set-style', id: selection.id, prop, value: value === original ? null : value });
    setEdits((list) =>
      recordChange(list, selection, prop, scale.describe(prop, selection.styles[prop]), scale.describe(prop, value), ctx),
    );
  };

  const resetElement = (elementId: string) => {
    send({ type: 'reset', id: elementId });
    setEdits((list) => list.filter((t) => t.elementId !== elementId));
  };

  const resetAll = () => {
    send({ type: 'reset' });
    setEdits([]);
  };

  const navigate = (to: string) => {
    const p = to.startsWith('/') ? to : `/${to}`;
    setPath(p);
    setFrameSrc(p);
    setConnected(false);
    // Same src twice still needs a reload.
    if (frame.current && p === frameSrc) frame.current.contentWindow?.location.replace(p);
  };

  const changed = useMemo(() => {
    const t = selection && edits.find((e) => e.elementId === selection.id);
    return new Set(t ? t.edit.changes.map((c) => c.prop) : []);
  }, [edits, selection]);

  return (
    <div className={`app${uiHidden ? ' ui-hidden' : ''}`}>
      {!uiHidden && (
        <header className="toolbar">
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
          <form
            className="address"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(path);
            }}
          >
            <span className={`dot${connected ? ' on' : ''}`} title={connected ? 'Inspector connected' : 'Waiting for the page'} />
            <span className="origin">{target ? new URL(target).host : '…'}</span>
            <input value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} aria-label="Path" />
            <button type="button" className="icon" onClick={() => navigate(path)} title="Reload the page" aria-label="Reload">
              <ReloadIcon />
            </button>
          </form>
          <select
            className="menu-select"
            value={device.name}
            onChange={(e) => setDevice(DEVICES.find((d) => d.name === e.target.value) ?? DEVICES[0])}
            aria-label="Device size"
            title="Frame size"
          >
            {DEVICES.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name} {d.width}×{d.height}
              </option>
            ))}
          </select>
          <ZoomMenu zoom={view.z} canZoomToSelection={!!selection} run={run} />
        </header>
      )}

      <Stage
        frame={frame}
        viewport={viewport}
        src={frameSrc}
        device={device}
        view={view}
        setView={setView}
        tool={tool}
        spaceHeld={spaceHeld}
        onBackgroundClick={() => send({ type: 'deselect' })}
      />

      {!uiHidden && (
        <aside className="panel">
          {selection ? (
            <SelectionPanel
              el={selection}
              scale={scale}
              changed={changed}
              onChange={change}
              onSelectParent={() => send({ type: 'select-parent' })}
              onReset={() => resetElement(selection.id)}
            />
          ) : (
            <p className="placeholder">
              {connected ? 'Select an element' : 'Waiting for the page…'}
              <button className="link-btn" onClick={() => setHelp(true)}>
                Shortcuts <kbd>?</kbd>
              </button>
            </p>
          )}
          <EditsList
            edits={edits}
            selectedId={selection?.id ?? null}
            sink={clipboardSink}
            onSelect={(id) => send({ type: 'select', id })}
            onRemove={(t) => resetElement(t.elementId)}
            onResetAll={resetAll}
          />
        </aside>
      )}

      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

function ZoomMenu({ zoom, canZoomToSelection, run }: { zoom: number; canZoomToSelection: boolean; run: (a: Action) => void }) {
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
      <button className="menu-select" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="Zoom">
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
