import { useState } from 'react';
import { type NewScreen, pagesToOffer, screensToAdd } from './addPages.ts';
import type { FrameModel } from './board.ts';
import { PagesIcon } from './icons.tsx';
import { useSeenPages } from './seenPages.ts';
import { useOutsideClose } from './useOutsideClose.ts';
import { DEVICES } from './viewport.ts';

const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

const screensLabel = (n: number) => (n === 1 ? 'Add 1 screen' : `Add ${n} screens`);

interface Props {
  frames: FrameModel[];
  /** Where to start the sizes: the size of the screen in use. */
  device: string;
  onAdd: (screens: NewScreen[]) => void;
}

/** Add several of the pages the screens link to, at several sizes, in one go. */
export function AddPagesMenu({ frames, device, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  return (
    <div className="zoom-menu" ref={ref}>
      <button
        type="button"
        className="tool"
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Add pages"
        title="Add several pages your screens link to"
      >
        <PagesIcon />
      </button>
      {open && (
        <AddPagesForm
          frames={frames}
          device={device}
          onAdd={(screens) => {
            onAdd(screens);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function AddPagesForm({ frames, device, onAdd }: Props) {
  const offered = pagesToOffer(useSeenPages(), frames);
  const [pages, setPages] = useState<string[]>([]);
  const [devices, setDevices] = useState([device]);
  const screens = screensToAdd(frames, pages, devices);
  const missing = offered.filter((o) => !o.onBoard).map((o) => o.page);

  if (!offered.length) {
    return (
      <div className="menu add-pages" role="dialog" aria-label="Add pages">
        <p className="hint">Your screens don't link to any pages yet. Press F to add one by its path.</p>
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
        {offered.map(({ page, onBoard }) => (
          <label key={page} className="check-row">
            <input type="checkbox" checked={pages.includes(page)} onChange={() => setPages((p) => toggled(p, page))} />
            <span className="add-pages-path">{page}</span>
            {onBoard && <span className="add-pages-note">on the board</span>}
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
