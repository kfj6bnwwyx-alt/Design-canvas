// The values read from the project's files (server/fileValues.ts), as the Tokens panel searches and paints them.

import { parseColor } from '../model/colors.ts';
import type { FileValue } from '../shared/context.ts';

/** Those whose name or value holds every word typed. */
export function searchValues(values: readonly FileValue[], query: string): FileValue[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return values.filter((v) => {
    const text = `${v.name} ${v.value}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The colour to paint beside a value written as one; nothing for any other, variables and calls included. */
export const valuePaint = (value: string): string | undefined => (parseColor(value) ? value : undefined);
