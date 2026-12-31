// The fewest Tailwind classes that round four corners as asked. Each corner comes as the class that would round all four
// to its value (`rounded-lg`), and is rewritten for the sides or the corner that take it.

import type { Four } from '../shared/corners.ts';

/** Tailwind's names for the corners, in CSS's order. */
const NAMES = ['tl', 'tr', 'br', 'bl'] as const;

const on = (where: string, cls: string): string => cls.replace(/^rounded/, `rounded-${where}`);

export function cornerClasses(four: Four): string[] {
  const [topLeft, topRight, bottomRight, bottomLeft] = four;
  if (four.every((cls) => cls === topLeft)) return [topLeft];
  if (topLeft === topRight && bottomRight === bottomLeft) return [on('t', topLeft), on('b', bottomRight)];
  if (topLeft === bottomLeft && topRight === bottomRight) return [on('l', topLeft), on('r', topRight)];
  // What most corners have is said for all of them (the top left's on a tie), and the others by corner.
  const share = (cls: string) => four.filter((c) => c === cls).length;
  const common = four.reduce((best, cls) => (share(cls) > share(best) ? cls : best));
  return [common, ...four.flatMap((cls, i) => (cls === common ? [] : [on(NAMES[i], cls)]))];
}
