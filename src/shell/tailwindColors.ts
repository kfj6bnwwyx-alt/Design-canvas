// The colour names Tailwind brings with it, so a name that is neither one of these nor in the project's own palette
// can be told apart from a colour (scaleTailwind.ts, `isColor`). Both versions have the same 22 families at the same
// 11 shades; Tailwind 4.2 added four neutrals. Tailwind 3's older names (`lightBlue`, `warmGray`…) are not in 3.x.

/** `bg-black`, `text-current`: colours with no shade. */
export const KEYWORD_COLORS: ReadonlySet<string> = new Set(['black', 'white', 'transparent', 'current', 'inherit']);

const FAMILIES: ReadonlySet<string> = new Set(
  'slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink rose'.split(
    ' ',
  ),
);
const FAMILIES_V4: ReadonlySet<string> = new Set(['mauve', 'olive', 'mist', 'taupe']);
const SHADES: ReadonlySet<string> = new Set('50 100 200 300 400 500 600 700 800 900 950'.split(' '));

/** Whether a name (no modifier: `red-500`, not `red-500/50`) is one of Tailwind's own colours in this version. */
export function isDefaultColor(name: string, v4: boolean): boolean {
  if (KEYWORD_COLORS.has(name)) return true;
  const cut = name.lastIndexOf('-');
  if (cut < 0) return false;
  const family = name.slice(0, cut);
  return SHADES.has(name.slice(cut + 1)) && (FAMILIES.has(family) || (v4 && FAMILIES_V4.has(family)));
}
