import type { KeyboardEvent } from 'react';
import { RightPanelIcon } from './icons.tsx';
import type { RightTab, RightView } from './panels.ts';

/** A tab or the button beside them keeps the focus when it's clicked, so what deletes must not reach the board. */
const keepDelete = (e: KeyboardEvent): boolean => {
  if (e.key !== 'Backspace' && e.key !== 'Delete') return false;
  e.stopPropagation();
  return true;
};

const TABS: { tab: RightTab; label: string }[] = [
  { tab: 'board', label: 'Board' },
  { tab: 'layers', label: 'Layers' },
  { tab: 'controls', label: 'Controls' },
];

/** A tab's id, which the panel it shows is named by. */
export const tabId = (panel: string, tab: RightTab) => `${panel}-${tab}`;

/** The tab `key` leads to from `from`, or null for a key that moves between no tabs. */
export function tabBeside(from: string | undefined, key: string): RightTab | null {
  const by = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  const at = TABS.findIndex((t) => t.tab === from);
  if (!by || at < 0) return null;
  return TABS[(at + by + TABS.length) % TABS.length]?.tab ?? null;
}

interface Props {
  view: RightView;
  onTab: (tab: RightTab) => void;
  onHide: () => void;
  /** The id of what the chosen tab shows. */
  panel: string;
}

/** The right panel's head: its tabs, one tab stop with the arrows between them, and the way to close it. */
export function RightTabs({ view, onTab, onHide, panel }: Props) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (keepDelete(e)) return;
    const to = tabBeside((e.target as HTMLElement).dataset.tab, e.key);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    onTab(to);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${to}"]`)?.focus();
  };
  // With comments showing none is selected, and the first takes the focus.
  const stop = view === 'comments' ? 'board' : view;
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
            tabIndex={t.tab === stop ? 0 : -1}
            className={t.tab === view ? 'on' : ''}
            onClick={() => onTab(t.tab)}
          >
            {t.label}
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
