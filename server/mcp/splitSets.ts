import type { NamedThing } from '../../src/shared/names.ts';

/** How many sets of sizes have screens at more than one size: the ones rows by size would put in different rows. */
export function setsSplitBySize(names: NamedThing[]): number {
  const devices = new Map<number, Set<string>>();
  for (const n of names) {
    if (n.kind !== 'screen' || n.set === undefined) continue;
    devices.set(n.set, (devices.get(n.set) ?? new Set()).add(n.device));
  }
  return [...devices.values()].filter((d) => d.size > 1).length;
}

/** What to tell Claude after arranging by size, when sets of sizes were split across rows; null when none were. */
export function splitSetsNote(names: NamedThing[], by: 'page' | 'device'): string | null {
  const split = by === 'device' ? setsSplitBySize(names) : 0;
  if (split === 0) return null;
  const sets = split === 1 ? '1 set of sizes was' : `${split} sets of sizes were`;
  return `${sets} split across rows, one size to a row, as by "device" means. To keep each set (screens with the same "set" in list_screens) together, arrange by "page".`;
}
