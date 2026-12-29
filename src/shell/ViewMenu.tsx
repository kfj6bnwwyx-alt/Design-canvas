import { useState } from 'react';
import { EyeIcon } from './icons.tsx';
import { LAYER_LABELS, type Layers } from './layers.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

/** Every row says where it stands: a tick when on, an empty ring when off, so an off row isn't taken for an action. */
const ON = '✓';
const OFF = '○';

interface ViewMenuProps {
  layers: Layers;
  onToggle: (layer: keyof Layers) => void;
  /** Screens nobody is using keep moving too. */
  allMotion: boolean;
  onToggleAllMotion: () => void;
  /** Screens nobody is using stay live pages, rather than rest as their snapshots. */
  keepLive: boolean;
  onToggleKeepLive: () => void;
  /** The bar of everyday controls at a picked element. */
  elementBar: boolean;
  onToggleElementBar: () => void;
}

/** Show or hide comments, notes, headings, documents, lines and the bar at an element, and whether idle screens keep
 * moving; it stays open to change several. */
export function ViewMenu({
  layers,
  onToggle,
  allMotion,
  onToggleAllMotion,
  keepLive,
  onToggleKeepLive,
  elementBar,
  onToggleElementBar,
}: ViewMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const onKeyDown = useMenuNav(ref, open);
  const hiding = LAYER_LABELS.some(({ layer }) => !layers[layer]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div className="zoom-menu" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`tool${hiding ? ' is-hiding' : ''}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Show or hide"
        title={
          hiding
            ? 'Show or hide: some things are hidden'
            : 'Show or hide comments, notes, headings, documents and connectors'
        }
      >
        <EyeIcon />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Show or hide">
          {LAYER_LABELS.map(({ layer, label }) => (
            <button
              type="button"
              key={layer}
              role="menuitemcheckbox"
              aria-checked={layers[layer]}
              onClick={() => onToggle(layer)}
            >
              <span>{label}</span>
              <span className="menu-state" aria-hidden="true">
                {layers[layer] ? ON : OFF}
              </span>
            </button>
          ))}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={elementBar}
            title="The everyday controls beside an element you pick"
            onClick={onToggleElementBar}
          >
            <span>Bar at the element</span>
            <span className="menu-state" aria-hidden="true">
              {elementBar ? ON : OFF}
            </span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={allMotion}
            title="Off: endless animations, silent looping video and pages that redraw themselves pause in a screen until you point at it or select something in it, and its name shows Loops paused; what a page changes on a timer still updates"
            onClick={onToggleAllMotion}
          >
            <span>Motion in every screen</span>
            <span className="menu-state" aria-hidden="true">
              {allMotion ? ON : OFF}
            </span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={keepLive}
            title="Off: on a board of many screens, a screen you haven't used for a while shows its last-seen snapshot instead of a live page, to save your computer's work, and its name shows Resting; point at it or select it and the live page comes back"
            onClick={onToggleKeepLive}
          >
            <span>Keep every screen live</span>
            <span className="menu-state" aria-hidden="true">
              {keepLive ? ON : OFF}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
