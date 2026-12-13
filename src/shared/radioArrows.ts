// The arrow keys of a radio group, as the standard has them: Left or Up goes to the previous radio, Right or Down to the
// next, wrapping at the ends and passing over one that's disabled. The checked radio is the group's one tab stop.

export interface RadioItem<T> {
  value: T;
  disabled?: boolean;
}

const STEPS: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** The radio an arrow key moves to from `current`, or null when the key isn't an arrow or nothing else can be chosen. */
export function nextRadio<T>(items: readonly RadioItem<T>[], current: T, key: string): T | null {
  const step = STEPS[key];
  const from = items.findIndex((i) => i.value === current);
  if (!step || from < 0) return null;
  for (let n = 1; n < items.length; n++) {
    const item = items[(from + step * n + items.length * n) % items.length];
    if (item && !item.disabled) return item.value;
  }
  return null;
}

/** The radio that's a tab stop: the checked one, or else the first that can be chosen when none is (or it's disabled). */
export function tabStop<T>(items: readonly RadioItem<T>[], current: T): T | null {
  const checked = items.find((i) => i.value === current && !i.disabled);
  return (checked ?? items.find((i) => !i.disabled))?.value ?? null;
}
