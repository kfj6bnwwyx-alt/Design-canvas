import { type Ref, useEffect, useRef, useState } from 'react';
import type { ThemeSwitch } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import {
  CommentIcon,
  ConnectorIcon,
  CursorIcon,
  DraftIcon,
  EyeIcon,
  FrameIcon,
  HandIcon,
  NoteIcon,
  PlayIcon,
  RedoIcon,
  TidyIcon,
  UndoIcon,
} from './icons.tsx';
import { LAYER_LABELS, type Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import './Toolbar.css';

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof CursorIcon }[] = [
  { tool: 'inspect', label: 'Inspect', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'Hand', key: 'H', Icon: HandIcon },
  { tool: 'interact', label: 'Interact with the page', key: 'I', Icon: PlayIcon },
  { tool: 'comment', label: 'Comment', key: 'C', Icon: CommentIcon },
  { tool: 'connect', label: 'Connector', key: 'L', Icon: ConnectorIcon },
];

interface Props {
  ref?: Ref<HTMLDivElement>;
  tool: Tool;
  zoom: number;
  canTidy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canZoomToSelection: boolean;
  hidden: boolean;
  /** How the app switches theme; the theme menu only shows for a class or attribute switch. */
  theme: ThemeSwitch | null;
  themeChoice: string | null;
  onTheme: (value: string | null) => void;
  onTool: (tool: Tool) => void;
  layers: Layers;
  onToggleLayer: (layer: keyof Layers) => void;
  run: (action: Action) => void;
}

/** The floating canvas toolbar: tools | insert | arrange | zoom. */
export function Toolbar(props: Props) {
  const {
    ref,
    tool,
    zoom,
    canTidy,
    canZoomToSelection,
    hidden,
    theme,
    themeChoice,
    onTheme,
    onTool,
    layers,
    onToggleLayer,
    run,
  } = props;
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
        onClick={() => run('add-draft')}
        title="Add a draft, a screen that isn't in the app yet  D"
        aria-label="Add a draft"
      >
        <DraftIcon />
      </button>
      <button
        type="button"
        className="tool"
        onClick={() => run('add-note')}
        title="Add a note  N"
        aria-label="Add a note"
      >
        <NoteIcon />
      </button>
      <span className="tool-sep" />
      <button
        type="button"
        className="tool"
        onClick={() => run('undo')}
        disabled={!props.canUndo}
        title="Undo  ⌘Z"
        aria-label="Undo"
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        className="tool"
        onClick={() => run('redo')}
        disabled={!props.canRedo}
        title="Redo  ⇧⌘Z"
        aria-label="Redo"
      >
        <RedoIcon />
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
      <ViewMenu layers={layers} onToggle={onToggleLayer} />
      {theme && theme.kind !== 'media' && (
        <>
          <span className="tool-sep" />
          <ThemeMenu theme={theme} choice={themeChoice} onChoose={onTheme} />
        </>
      )}
      <span className="tool-sep" />
      <ZoomMenu zoom={zoom} canZoomToSelection={canZoomToSelection} run={run} />
    </div>
  );
}

/** Show or hide comments, notes and lines; it stays open to change several. */
function ViewMenu({ layers, onToggle }: { layers: Layers; onToggle: (layer: keyof Layers) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const hiding = LAYER_LABELS.some(({ layer }) => !layers[layer]);
  return (
    <div className="zoom-menu" ref={ref}>
      <button
        type="button"
        className={`tool${hiding ? ' is-hiding' : ''}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Show or hide"
        title={hiding ? 'Show or hide: some things are hidden' : 'Show or hide comments, notes and connectors'}
      >
        <EyeIcon />
      </button>
      {open && (
        <div className="menu" role="menu">
          {LAYER_LABELS.map(({ layer, label }) => (
            <button
              type="button"
              key={layer}
              role="menuitemcheckbox"
              aria-checked={layers[layer]}
              onClick={() => onToggle(layer)}
            >
              <span>{label}</span>
              <span aria-hidden="true">{layers[layer] ? '✓' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The app's own themes, shown in every screen at once; "App default" leaves the page as it loads. */
function ThemeMenu({
  theme,
  choice,
  onChoose,
}: {
  theme: Exclude<ThemeSwitch, { kind: 'media' }>;
  choice: string | null;
  onChoose: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const values = theme.kind === 'class' ? ['light', theme.className] : theme.values;
  const items: { value: string | null; label: string }[] = [
    { value: null, label: 'App default' },
    ...values.map((v) => ({ value: v, label: titleCase(v) })),
  ];
  return (
    <div className="zoom-menu" ref={ref}>
      <button
        type="button"
        className="menu-select"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Theme shown in every screen"
      >
        {choice === null ? 'Theme' : titleCase(choice)}
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((it) => (
            <button
              type="button"
              key={it.label}
              role="menuitemradio"
              aria-checked={choice === it.value}
              onClick={() => {
                onChoose(it.value);
                setOpen(false);
              }}
            >
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A ref for a popup that closes on a press anywhere outside it. */
function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current();
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  return ref;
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
  const ref = useOutsideClose(open, () => setOpen(false));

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
