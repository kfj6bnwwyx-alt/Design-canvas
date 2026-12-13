import type { KeyboardEvent } from 'react';
import { nextRadio, tabStop } from '../shared/radioArrows.ts';
import type { ViewerTool } from './viewerState.ts';

interface Props {
  tool: ViewerTool;
  /** Why Comment is off, or null when it's on. */
  commentOff: string | null;
  onTool: (tool: ViewerTool) => void;
}

const TOOLS: { tool: ViewerTool; label: string; key: string; title: string }[] = [
  { tool: 'look', label: 'Look', key: 'I', title: 'Look around, and click a screen to use it' },
  {
    tool: 'inspect',
    label: 'Inspect',
    key: 'V',
    title: 'Click an element in a screen to see its size, type and colours',
  },
  {
    tool: 'comment',
    label: 'Comment',
    key: 'C',
    title: 'Click an element, a screen or the canvas to comment on GitHub',
  },
];

/** Look, Inspect or Comment, as the shell's tool switch is built: radios in a group. */
export function ToolSwitch({ tool, commentOff, onTool }: Props) {
  const items = TOOLS.map((t) => ({ value: t.tool, disabled: t.tool === 'comment' && !!commentOff }));
  const stop = tabStop(items, tool);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const next = nextRadio(items, tool, e.key);
    if (!next) return;
    e.preventDefault();
    // The key is the group's: the board has arrows of its own (a nudge, a pan), which this press isn't.
    e.stopPropagation();
    onTool(next);
    const radios = e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]');
    radios[TOOLS.findIndex((t) => t.tool === next)]?.focus();
  };
  return (
    <div className="viewer-tool-switch" role="radiogroup" aria-label="Tool" onKeyDown={onKeyDown}>
      {TOOLS.map((t) => {
        const off = t.tool === 'comment' ? commentOff : null;
        return (
          <button
            type="button"
            key={t.tool}
            role="radio"
            aria-checked={tool === t.tool}
            tabIndex={stop === t.tool ? 0 : -1}
            aria-disabled={off ? true : undefined}
            aria-describedby={off ? 'viewer-comment-off' : undefined}
            className={`viewer-tool${tool === t.tool ? ' is-on' : ''}`}
            title={off ?? `${t.title}  ${t.key}`}
            onClick={() => !off && onTool(t.tool)}
          >
            {t.label}
          </button>
        );
      })}
      {commentOff && (
        <span id="viewer-comment-off" className="visually-hidden">
          {commentOff}
        </span>
      )}
    </div>
  );
}
