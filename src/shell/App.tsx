import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ElementSnapshot, InspectMode, InspectorMessage, StyleProp } from '../shared/protocol.ts';
import { useInspector } from './bridge.ts';
import { clipboardSink } from './delivery.ts';
import { EditsList } from './EditsList.tsx';
import { formatEditId, originalValue, recordChange, type EditContext, type TrackedEdit } from './edits.ts';
import { rawCss } from './scale.ts';
import { SelectionPanel } from './SelectionPanel.tsx';
import { Stage } from './Stage.tsx';
import { DEVICES, fitView, wheelFactor, zoomAt, type View } from './viewport.ts';

// Phase 2 replaces these with framework detection and a matching scale.
const scale = rawCss;
const DETECTED = { framework: 'unknown', css: scale.css } as const;

export function App() {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const [device, setDevice] = useState(DEVICES[1]);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [path, setPath] = useState('/');
  const [frameSrc, setFrameSrc] = useState('/');
  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState<InspectMode>('inspect');
  const [selection, setSelection] = useState<ElementSnapshot | null>(null);
  const [edits, setEdits] = useState<TrackedEdit[]>([]);
  const modeRef = useRef(mode);
  modeRef.current = mode;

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
      case 'zoom-gesture': {
        // Page coords → viewport coords: the iframe's rect is already transformed.
        const f = frame.current?.getBoundingClientRect();
        const vp = viewport.current?.getBoundingClientRect();
        if (!f || !vp) break;
        setView((v) => zoomAt(v, f.left - vp.left + msg.x * v.z, f.top - vp.top + msg.y * v.z, v.z * wheelFactor(msg.deltaY)));
        break;
      }
      case 'pan-key':
        setSpaceHeld(msg.down);
        break;
    }
    // `send` is stable, so the handler never needs to change.
  }, []);
  const send = useInspector(frame, onMessage);
  useEffect(() => send({ type: 'set-mode', mode }), [mode, send]);

  const fit = useCallback(() => {
    const r = viewport.current?.getBoundingClientRect();
    if (r) setView(fitView(device, r.width, r.height));
  }, [device]);
  useEffect(fit, [fit]);

  // Shortcuts while focus is in the shell (the page forwards Space and pinch itself).
  useEffect(() => {
    const zoomBy = (factor: number) => {
      const r = viewport.current?.getBoundingClientRect();
      if (r) setView((v) => zoomAt(v, r.width / 2, r.height / 2, v.z * factor));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) setSpaceHeld(true);
      } else if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+' || e.key === '-')) {
        e.preventDefault(); // not the browser's page zoom
        zoomBy(e.key === '-' ? 1 / 1.25 : 1.25);
      } else if (e.shiftKey && e.code === 'Digit1') fit();
      else if (e.shiftKey && e.code === 'Digit0') zoomBy(1 / view.z);
      else if (e.key === 'i') setMode((m) => (m === 'inspect' ? 'interact' : 'inspect'));
      else if (e.key === 'Escape') send({ type: 'deselect' });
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
  }, [send, fit, view.z]);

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
    <div className="app">
      <header className="toolbar">
        <div className="brand">Canvas</div>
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
          <button type="button" className="btn ghost small" onClick={() => navigate(path)} title="Reload the page">
            ↻
          </button>
        </form>
        <select
          className="device-select"
          value={device.name}
          onChange={(e) => setDevice(DEVICES.find((d) => d.name === e.target.value) ?? DEVICES[0])}
          aria-label="Device size"
        >
          {DEVICES.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name} {d.width}×{d.height}
            </option>
          ))}
        </select>
        <div className="segmented" role="radiogroup" aria-label="Mode">
          {(['inspect', 'interact'] as const).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
              {m === 'inspect' ? 'Inspect' : 'Interact'}
            </button>
          ))}
        </div>
      </header>

      <Stage
        frame={frame}
        viewport={viewport}
        src={frameSrc}
        device={device}
        view={view}
        setView={setView}
        onFit={fit}
        spaceHeld={spaceHeld}
      />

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
          <section className="placeholder">
            <p>{connected ? 'Click an element in the page to inspect it.' : 'Waiting for the page to load…'}</p>
            <p className="hint">
              <kbd>I</kbd> toggles Inspect / Interact. <kbd>Esc</kbd> clears the selection.
            </p>
            <p className="hint">
              Scroll the background or hold <kbd>Space</kbd> and drag to pan. Pinch or <kbd>⌘</kbd> + scroll to zoom;{' '}
              <kbd>⇧1</kbd> fits, <kbd>⇧0</kbd> is 100%.
            </p>
          </section>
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
    </div>
  );
}

function pathOf(url: string): string {
  const u = new URL(url);
  return u.pathname + u.search + u.hash;
}
