import { useState } from 'react';
import { type NewScreen, pagesToOffer, screensToAdd, withAsked } from '../model/addPages.ts';
import type { FrameModel } from '../model/board.ts';
import { DEVICES } from '../model/viewport.ts';
import { useSeenPages } from './seenPages.ts';
import { usePageSuggestions } from './usePageSuggestions.ts';

const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

const SOURCE_NOTE = { sitemap: 'in the sitemap', files: 'in the route files' } as const;

const screensLabel = (n: number) => (n === 1 ? 'Add 1 screen' : `Add ${n} screens`);

interface Props {
  frames: FrameModel[];
  /** Where to start the sizes: the size of the screen in use. */
  device: string;
  onAdd: (screens: NewScreen[]) => void;
  /** Pages to open the form with ticked, listed whether or not a screen links to them. */
  asked?: string[];
}

/** Several of the pages the screens link to or the project names, at several sizes, to add in one go (opened from AddMenu.tsx). */
export function AddPagesForm({ frames, device, onAdd, asked = [] }: Props) {
  const offered = withAsked(pagesToOffer(useSeenPages(), frames, usePageSuggestions()), frames, asked);
  const [pages, setPages] = useState<string[]>(asked);
  const [devices, setDevices] = useState([device]);
  const screens = screensToAdd(frames, pages, devices);
  const missing = offered.filter((o) => !o.onBoard).map((o) => o.page);

  if (!offered.length) {
    return (
      <div className="menu add-pages" role="dialog" aria-label="Add pages">
        <p className="hint">
          Your screens don't link to any pages yet, and the project names none. Press F to add one by its path.
        </p>
      </div>
    );
  }
  return (
    <form
      className="menu add-pages"
      role="dialog"
      aria-label="Add pages"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(screens);
      }}
    >
      <div className="add-pages-head">
        <h3>Pages</h3>
        {missing.length > 1 && (
          <button type="button" className="text-btn" onClick={() => setPages(missing)}>
            All new
          </button>
        )}
      </div>
      <div className="add-pages-list">
        {offered.map(({ page, onBoard, from }) => (
          <label key={page} className="check-row">
            <input type="checkbox" checked={pages.includes(page)} onChange={() => setPages((p) => toggled(p, page))} />
            <span className="add-pages-path">{page}</span>
            {onBoard && <span className="add-pages-note">on the board</span>}
            {from && <span className="add-pages-note">{SOURCE_NOTE[from]}</span>}
          </label>
        ))}
      </div>
      <h3>Sizes</h3>
      <div className="add-pages-sizes">
        {DEVICES.map((d) => (
          <label key={d.name} className="check-row">
            <input
              type="checkbox"
              checked={devices.includes(d.name)}
              onChange={() => setDevices((list) => toggled(list, d.name))}
            />
            {d.name}
          </label>
        ))}
      </div>
      <button type="submit" className="primary wide" disabled={!screens.length}>
        {screens.length ? screensLabel(screens.length) : 'Choose pages to add'}
      </button>
    </form>
  );
}
