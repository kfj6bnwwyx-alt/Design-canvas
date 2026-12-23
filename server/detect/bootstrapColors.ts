import { NOTHING, type Part } from './bootstrapSizes.ts';
import { SassScope } from './sassScope.ts';

// The theme colours `text-*` and `bg-*` are made from: `$primary` and the others, and what `$theme-colors` adds.

export const COLOR_NAMES = [
  'primary',
  'secondary',
  'success',
  'danger',
  'warning',
  'info',
  'light',
  'dark',
  'white',
  'black',
];
const DEFAULTS = new SassScope([]);

/** The colours the project's `$theme-colors` is merged with, by name, as text; none when it is Bootstrap's own. */
function themed(scope: SassScope, unread: string[]): Map<string, string> {
  if (!scope.isSet('theme-colors')) return new Map();
  const map = scope.map('theme-colors');
  if (!map) unread.push('$theme-colors');
  return map ?? new Map();
}

/** Whether a colour is worth naming: the project set it, or it came out other than Bootstrap's own. */
function changed(scope: SassScope, name: string, color: string): boolean {
  const own = DEFAULTS.colorOf(name);
  return scope.isSet(name) || !COLOR_NAMES.includes(name) || !own.ok || own.value !== color;
}

/** The theme colours, with the custom ones a merged `$theme-colors` adds. */
export function readColors(scope: SassScope): Part {
  const unread: string[] = [];
  const map = themed(scope, unread);
  const colors: Record<string, string> = {};
  const set = new Set<string>();
  const asked: string[] = [];
  for (const name of new Set([...COLOR_NAMES, ...map.keys()])) {
    const entry = map.get(name);
    const result = entry === undefined ? scope.colorOf(name) : scope.colorEntry(entry, 'theme-colors');
    if (!result.ok) {
      if (result.blame) {
        unread.push(`$${result.blame}`);
        asked.push(name);
      }
    } else if (changed(scope, name, result.value)) {
      colors[name] = result.value;
      set.add(COLOR_NAMES.includes(name) ? `$${name}` : '$theme-colors');
    }
  }
  const theme = Object.keys(colors).length ? { colors } : {};
  return {
    ...NOTHING,
    theme,
    set: [...set],
    unread: [...new Set(unread)],
    ask: asked.length ? { colors: asked } : undefined,
  };
}
