import { useState } from 'react';
import type { Action } from '../shared/input.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

const ZOOM_ITEMS: { action: Action; label: string; keys: string }[] = [
  { action: 'zoom-in', label: 'Zoom in', keys: '⌘+' },
  { action: 'zoom-out', label: 'Zoom out', keys: '⌘−' },
  { action: 'zoom-100', label: 'Zoom to 100%', keys: '⇧0' },
  { action: 'zoom-fit', label: 'Zoom to fit', keys: '⇧1' },
  { action: 'zoom-selection', label: 'Zoom to selection', keys: '⇧2' },
];

export function ZoomMenu({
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
  const onKeyDown = useMenuNav(ref, open);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div className="zoom-menu" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="menu-select"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Zoom"
        aria-label={`Zoom, ${Math.round(zoom * 100)}%`}
      >
        {Math.round(zoom * 100)}%
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Zoom">
          {ZOOM_ITEMS.map((it) => (
            <button
              type="button"
              key={it.action}
              role="menuitem"
              disabled={it.action === 'zoom-selection' && !canZoomToSelection}
              title={it.action === 'zoom-selection' && !canZoomToSelection ? 'Select something first' : undefined}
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
