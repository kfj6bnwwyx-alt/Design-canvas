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
  return (
    <div className="viewer-tool-switch" role="radiogroup" aria-label="Tool">
      {TOOLS.map((t) => {
        const off = t.tool === 'comment' ? commentOff : null;
        return (
          <button
            type="button"
            key={t.tool}
            role="radio"
            aria-checked={tool === t.tool}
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
