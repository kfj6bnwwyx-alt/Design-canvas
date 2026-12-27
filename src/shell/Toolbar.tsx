import type { KeyboardEvent, Ref } from 'react';
import type { ThemeSwitch } from '../shared/context.ts';
import type { Action } from '../shared/input.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { nextRadio } from '../shared/radioArrows.ts';
import { AddMenu } from './AddMenu.tsx';
import type { NewScreen } from './addPages.ts';
import type { FrameModel } from './board.ts';
import { FULL_BOARD } from './duplicates.ts';
import {
  CommentIcon,
  ConnectorIcon,
  CursorIcon,
  DrawScreenIcon,
  FrameIcon,
  HandIcon,
  HelpIcon,
  OutlineIcon,
  PlayIcon,
  RedoIcon,
  StepIcon,
  TidyIcon,
  UndoIcon,
} from './icons.tsx';
import type { Layers } from './layers.ts';
import type { Tool } from './Stage.tsx';
import { ThemeMenu } from './ThemeMenu.tsx';
import type { NewScreenApi } from './useNewScreen.ts';
import type { SpotFor } from './useSpotOver.ts';
import { ViewMenu } from './ViewMenu.tsx';
import { ZoomMenu } from './ZoomMenu.tsx';
import './Toolbar.css';
import type { StoryScreen } from './storySheet.ts';

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof CursorIcon }[] = [
  { tool: 'inspect', label: 'Inspect', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'Hand', key: 'H', Icon: HandIcon },
  { tool: 'interact', label: 'Interact with the page', key: 'I', Icon: PlayIcon },
  { tool: 'comment', label: 'Comment', key: 'C', Icon: CommentIcon },
  { tool: 'connect', label: 'Connector', key: 'L', Icon: ConnectorIcon },
  // Last: on a full board it's off, and the arrows go round the others.
  { tool: 'draw', label: 'Draw a screen', key: 'R', Icon: DrawScreenIcon },
];

interface Props {
  ref?: Ref<HTMLDivElement>;
  tool: Tool;
  zoom: number;
  frames: FrameModel[];
  /** The size of the screen in use. */
  device: string;
  onAddScreens: (screens: NewScreen[]) => void;
  onAddStories: (screens: StoryScreen[]) => void;
  newScreen: NewScreenApi;
  /** Where the Add menu's form for one screen goes over the board. */
  spotFor: SpotFor;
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
  keepLive: boolean;
  onToggleKeepLive: () => void;
  /** The outline of the board, a list to find things in. */
  outlineOpen: boolean;
  onToggleOutline: () => void;
  run: (action: Action) => void;
}

/** The floating canvas toolbar: tools | add | undo | arrange | zoom and help. */
export function Toolbar(props: Props) {
  const { ref, tool, zoom, canZoomToSelection, hidden, theme, themeChoice, onTheme, onTool, layers, run } = props;
  return (
    <div ref={ref} className="toolbar" role="toolbar" aria-label="Canvas tools" inert={hidden}>
      <ToolPicker tool={tool} onTool={onTool} full={props.frames.length >= MAX_SCREENS} />
      <span className="tool-sep" />
      <ActionButton action="add-frame" run={run} Icon={FrameIcon} label="Add a screen" title="Add a screen  F" />
      <AddMenu
        frames={props.frames}
        device={props.device}
        onAddScreens={props.onAddScreens}
        onAddStories={props.onAddStories}
        newScreen={props.newScreen}
        spotFor={props.spotFor}
        run={run}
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
        title={props.canTidy ? 'Tidy up screens into a row or grid  ⌃⌥T' : 'Needs two or more screens to tidy up'}
        disabled={!props.canTidy}
      />
      <ViewMenu
        layers={layers}
        onToggle={props.onToggleLayer}
        allMotion={props.allMotion}
        onToggleAllMotion={props.onToggleAllMotion}
        keepLive={props.keepLive}
        onToggleKeepLive={props.onToggleKeepLive}
      />
      <button
        type="button"
        className={`tool${props.outlineOpen ? ' on' : ''}`}
        data-outline-toggle=""
        aria-pressed={props.outlineOpen}
        aria-controls="outline"
        aria-label="Outline"
        title="Outline (O): a list of the screens, drafts, documents, notes and headings on the board"
        onClick={props.onToggleOutline}
      >
        <OutlineIcon />
      </button>
      <ActionButton action="step-through" run={run} Icon={StepIcon} label="Step through" title="Step through  P" />
      {theme && theme.kind !== 'media' && (
        <>
          <span className="tool-sep" />
          <ThemeMenu theme={theme} choice={themeChoice} onChoose={onTheme} />
        </>
      )}
      <span className="tool-sep" />
      <ZoomMenu zoom={zoom} canZoomToSelection={canZoomToSelection} run={run} />
      <ActionButton action="help" run={run} Icon={HelpIcon} label="Keyboard shortcuts" title="Keyboard shortcuts  ?" />
    </div>
  );
}

function ToolPicker({ tool, onTool, full }: { tool: Tool; onTool: (tool: Tool) => void; full: boolean }) {
  const items = TOOLS.filter((t) => !(full && t.tool === 'draw')).map((t) => ({ value: t.tool }));
  // An arrow moves the focus along the group and Enter chooses, as a click does: choosing on the way would show the
  // comments or the lines for a tool only passed over.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
    const at = TOOLS[radios.indexOf(e.target as HTMLElement)]?.tool ?? tool;
    const next = nextRadio(items, at, e.key);
    if (!next) return;
    e.preventDefault();
    // The key is the group's: the board has arrows of its own (a nudge, a pan), which this press isn't.
    e.stopPropagation();
    radios[TOOLS.findIndex((t) => t.tool === next)]?.focus();
  };
  return (
    <div className="tools" role="radiogroup" aria-label="Tool" onKeyDown={onKeyDown}>
      {TOOLS.map(({ tool: t, label, key, Icon }) => (
        <button
          type="button"
          key={t}
          role="radio"
          aria-checked={tool === t}
          tabIndex={tool === t ? 0 : -1}
          aria-label={label}
          title={full && t === 'draw' ? FULL_BOARD : `${label}  ${key}`}
          disabled={full && t === 'draw'}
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
