import { useState } from 'react';
import { TokenIcon } from './icons.tsx';
import type { TokenChoice } from './tokenRows.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

interface Props {
  /** What the field is called, for the screen reader. */
  label: string;
  /** The page's colour tokens, with what each comes to. None: no button. */
  options: readonly TokenChoice[];
  /** The token the field's value comes from now, ticked in the list. */
  current?: string;
  onPick: (name: string) => void;
}

/** A small button beside a colour that lists the page's colour tokens, and gives the field the one that is chosen. */
export function TokenMenu({ label, options, current, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const onKeyDown = useMenuNav(ref, open);
  if (!options.length) return null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div
      className="token-menu"
      ref={ref}
      onKeyDown={onKeyDown}
      // Inside a field's label, whose click would otherwise open the colour well.
      onClick={(e) => e.preventDefault()}
    >
      <button
        type="button"
        className="icon token-pick"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} token`}
        title={`Use a colour token for ${label.toLowerCase()}`}
        onClick={() => setOpen(!open)}
      >
        <TokenIcon />
      </button>
      {open && (
        <div className="menu token-list" role="menu" aria-label={`${label} tokens`}>
          {options.map(({ name, value }) => (
            <button
              type="button"
              key={name}
              role="menuitemradio"
              aria-checked={name === current}
              title={`${name}: ${value}`}
              onClick={() => {
                setOpen(false);
                if (name !== current) onPick(name);
              }}
            >
              <span className="token-swatch" style={{ background: value }} />
              <span className="token-name">{name}</span>
              <span className="token-tick">{name === current ? '✓' : ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
