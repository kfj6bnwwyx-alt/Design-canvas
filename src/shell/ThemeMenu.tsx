import { useState } from 'react';
import type { ThemeSwitch } from '../shared/context.ts';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The app's own themes, shown in every screen at once; "App default" leaves the page as it loads. */
export function ThemeMenu({
  theme,
  choice,
  onChoose,
}: {
  theme: Exclude<ThemeSwitch, { kind: 'media' }>;
  choice: string | null;
  onChoose: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const onKeyDown = useMenuNav(ref, open);
  const values = theme.kind === 'class' ? ['light', theme.className] : theme.values;
  const items: { value: string | null; label: string }[] = [
    { value: null, label: 'App default' },
    ...values.map((v) => ({ value: v, label: titleCase(v) })),
  ];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div className="zoom-menu" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="menu-select"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Theme shown in every screen"
      >
        {choice === null ? 'Theme' : titleCase(choice)}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Theme">
          {items.map((it) => (
            <button
              type="button"
              key={it.label}
              role="menuitemradio"
              aria-checked={choice === it.value}
              onClick={() => {
                onChoose(it.value);
                setOpen(false);
              }}
            >
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
