import type { Ref } from 'react';
import type { ThemeSwitch } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import { AddPagesMenu } from './AddPagesMenu.tsx';
import type { NewScreen } from './addPages.ts';
import type { FrameModel } from './board.ts';
import {
  CommentIcon,
  ConnectorIcon,
  CursorIcon,
  DocIcon,
  DraftIcon,
  FrameIcon,
  HandIcon,
  NoteIcon,
  OutlineIcon,
  PlayIcon,
  RedoIcon,
  TidyIcon,
  UndoIcon,
} from './icons.tsx';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import { ThemeMenu } from './ThemeMenu.tsx';
import { ViewMenu } from './ViewMenu.tsx';
import { ZoomMenu } from './ZoomMenu.tsx';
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
  frames: FrameModel[];
  /** The size of the screen in use. */
  device: string;
  onAddScreens: (screens: NewScreen[]) => void;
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
  allMotion: boolean;
  onToggleAllMotion: () => void;
  /** The outline of the board, a list to find things in. */
  outlineOpen: boolean;
  onToggleOutline: () => void;
  run: (action: Action) => void;
}

/** The floating canvas toolbar: tools | insert | arrange | zoom. */
export function Toolbar(props: Props) {
  const { ref, tool, zoom, canZoomToSelection, hidden, theme, themeChoice, onTheme, onTool, layers, run } = props;
  return (
    <div ref={ref} className="toolbar" role="toolbar" aria-label="Canvas tools" inert={hidden}>
      <ToolPicker tool={tool} onTool={onTool} />
      <span className="tool-sep" />
      <ActionButton action="add-frame" run={run} Icon={FrameIcon} label="Add a screen" title="Add a screen  F" />
      <AddPagesMenu frames={props.frames} device={props.device} onAdd={props.onAddScreens} />
      <ActionButton
        action="add-draft"
        run={run}
        Icon={DraftIcon}
        label="Add a draft"
        title="Add a draft, a screen that isn't in the app yet  D"
      />
      <ActionButton action="add-note" run={run} Icon={NoteIcon} label="Add a note" title="Add a note  N" />
      <ActionButton
        action="add-doc"
        run={run}
        Icon={DocIcon}
        label="Add a doc"
        title="Add a doc, a page of Markdown kept in .canvas/docs/  ⇧N"
      />
      <span className="tool-sep" />
      <ActionButton action="undo" run={run} Icon={UndoIcon} label="Undo" title="Undo  ⌘Z" disabled={!props.canUndo} />
      <ActionButton action="redo" run={run} Icon={RedoIcon} label="Redo" title="Redo  ⇧⌘Z" disabled={!props.canRedo} />
      <span className="tool-sep" />
      <ActionButton
        action="tidy-up"
        run={run}
        Icon={TidyIcon}
        label="Tidy up screens"
        title="Tidy up screens into a row  ⌃⌥T"
        disabled={!props.canTidy}
      />
      <ViewMenu
        layers={layers}
        onToggle={props.onToggleLayer}
        allMotion={props.allMotion}
        onToggleAllMotion={props.onToggleAllMotion}
      />
      <button
        type="button"
        className={`tool${props.outlineOpen ? ' on' : ''}`}
        data-outline-toggle=""
        aria-pressed={props.outlineOpen}
        aria-controls="outline"
        aria-label="Outline"
        title="Outline: a list of the screens, drafts, documents and notes on the board"
        onClick={props.onToggleOutline}
      >
        <OutlineIcon />
      </button>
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

function ToolPicker({ tool, onTool }: { tool: Tool; onTool: (tool: Tool) => void }) {
  return (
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
  );
}

function ActionButton({
  action,
  run,
  Icon,
  label,
  title,
  disabled,
}: {
  action: Action;
  run: (action: Action) => void;
  Icon: typeof CursorIcon;
  label: string;
  title: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="tool"
      onClick={() => run(action)}
      disabled={disabled}
      title={title}
      aria-label={label}
    >
      <Icon />
    </button>
  );
}
