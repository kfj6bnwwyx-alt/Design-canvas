import type { KeyboardEvent } from 'react';
import { commentsLabel, countShown } from './commentsList.ts';
import { CommentIcon, RightPanelIcon } from './icons.tsx';
import type { RightView } from './panels.ts';

/** A tab or the button beside them keeps the focus when it's clicked, so what deletes must not reach the board. */
const keepDelete = (e: KeyboardEvent): boolean => {
  if (e.key !== 'Backspace' && e.key !== 'Delete') return false;
  e.stopPropagation();
  return true;
};

const TABS: { tab: RightView; label: string }[] = [
  { tab: 'board', label: 'Board' },
  { tab: 'layers', label: 'Layers' },
  { tab: 'controls', label: 'Controls' },
  // Drawn as its icon and the count of open threads.
  { tab: 'comments', label: 'Comments' },
];

/** A tab's id, which the panel it shows is named by. */
export const tabId = (panel: string, tab: RightView) => `${panel}-${tab}`;

/** The tab `key` leads to from `from`, or null for a key that moves between no tabs. */
export function tabBeside(from: string | undefined, key: string): RightView | null {
  const by = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  const at = TABS.findIndex((t) => t.tab === from);
  if (!by || at < 0) return null;
  return TABS[(at + by + TABS.length) % TABS.length]?.tab ?? null;
}

const commentsName = (open: number) => ({
  'aria-label': commentsLabel(open),
  title: 'Comments',
});

function CommentsFace({ open }: { open: number }) {
  return (
    <>
      <CommentIcon />
      {open > 0 && <span className="count">{countShown(open)}</span>}
    </>
  );
}

interface Props {
  view: RightView;
  /** How many threads are still open. */
  openThreads: number;
  onTab: (tab: RightView) => void;
  onHide: () => void;
  /** The id of what the chosen tab shows. */
  panel: string;
}

/** The right panel's head: its tabs, one tab stop with the arrows between them, and the way to close it. */
export function RightTabs({ view, openThreads, onTab, onHide, panel }: Props) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (keepDelete(e)) return;
    const to = tabBeside((e.target as HTMLElement).dataset.tab, e.key);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    onTab(to);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${to}"]`)?.focus();
  };
  return (
    <div className="panel-tabs">
      <div role="tablist" aria-label="Panel" onKeyDown={onKeyDown}>
        {TABS.map((t) => (
          <button
            key={t.tab}
            type="button"
            role="tab"
            id={tabId(panel, t.tab)}
            data-tab={t.tab}
            aria-selected={t.tab === view}
            // Only the chosen tab's panel is there to be named.
            aria-controls={t.tab === view ? panel : undefined}
            tabIndex={t.tab === view ? 0 : -1}
            className={t.tab === view ? 'on' : ''}
            onClick={() => onTab(t.tab)}
            {...(t.tab === 'comments' && commentsName(openThreads))}
          >
            {t.tab === 'comments' ? <CommentsFace open={openThreads} /> : t.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="icon"
        aria-label="Hide panel"
        title="Hide panel"
        onKeyDown={keepDelete}
        onClick={onHide}
      >
        <RightPanelIcon />
      </button>
    </div>
  );
}
