import { type Ref, useEffect, useRef, useState } from 'react';
import type { Action } from '../shared/input.ts';
import { CursorIcon, FrameIcon, HandIcon, PlayIcon, StickyIcon, TidyIcon } from './icons.tsx';
import type { Tool } from './Stage.tsx';
import './Toolbar.css';

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof CursorIcon }[] = [
  { tool: 'inspect', label: 'Inspect', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'Hand', key: 'H', Icon: HandIcon },
  { tool: 'interact', label: 'Interact with the page', key: 'I', Icon: PlayIcon },
];

interface Props {
  ref?: Ref<HTMLDivElement>;
  tool: Tool;
  zoom: number;
  canTidy: boolean;
  canZoomToSelection: boolean;
  hidden: boolean;
  onTool: (tool: Tool) => void;
  run: (action: Action) => void;
}

/** The floating canvas toolbar: tools | insert | arrange | zoom. */
export function Toolbar({ ref, tool, zoom, canTidy, canZoomToSelection, hidden, onTool, run }: Props) {
  return (
    <div ref={ref} className="toolbar" role="toolbar" aria-label="Canvas tools" inert={hidden}>
      <div className="tools" role="radiogroup" aria-label="Tool">
        {TOOLS.map(({ tool: t, label, key, Icon }) => (
          <button
            type="button"
            key={t}
            role="radio"
            aria-checked={tool === t}
            aria-label={label}
            title={`${label}  ${key}`}
            className={`tool${tool === t ? ' on' : ''}`}
            onClick={() => onTool(t)}
          >
            <Icon />
          </button>
        ))}
      </div>
      <span className="tool-sep" />
      <button
        type="button"
        className="tool"
        onClick={() => run('add-frame')}
        title="Add a screen  F"
        aria-label="Add a screen"
      >
        <FrameIcon />
      </button>
      <button
        type="button"
        className="tool"
        onClick={() => run('add-sticky')}
        title="Add a sticky note  S"
        aria-label="Add a sticky note"
      >
        <StickyIcon />
      </button>
      <span className="tool-sep" />
      <button
        type="button"
        className="tool"
        onClick={() => run('tidy-up')}
        disabled={!canTidy}
        title="Tidy up screens into a row  ⌃⌥T"
        aria-label="Tidy up screens"
      >
        <TidyIcon />
      </button>
      <span className="tool-sep" />
      <ZoomMenu zoom={zoom} canZoomToSelection={canZoomToSelection} run={run} />
    </div>
  );
}

const ZOOM_ITEMS: { action: Action; label: string; keys: string }[] = [
  { action: 'zoom-in', label: 'Zoom in', keys: '⌘+' },
  { action: 'zoom-out', label: 'Zoom out', keys: '⌘−' },
  { action: 'zoom-100', label: 'Zoom to 100%', keys: '⇧0' },
  { action: 'zoom-fit', label: 'Zoom to fit', keys: '⇧1' },
  { action: 'zoom-selection', label: 'Zoom to selection', keys: '⇧2' },
];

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

  // Close on a press anywhere outside the menu.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="zoom-menu" ref={ref}>
      <button
        type="button"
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
          {ZOOM_ITEMS.map((it) => (
            <button
              type="button"
              key={it.action}
              role="menuitem"
              disabled={it.action === 'zoom-selection' && !canZoomToSelection}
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
