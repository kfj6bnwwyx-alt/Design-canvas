import { cpuTime } from './cpuTime.ts';

/**
 * A fixed piece of work of a parser's kind (strings cut and joined, small objects made and thrown away) that uses none
 * of the code under test.
 */
function work(): number {
  let kept = 0;
  for (let n = 0; n < 60; n++) {
    const text = '> - *a* [b](c) `d`\n'.repeat(200);
    const tokens = text.split('\n').flatMap((line) => [...line].map((ch, at) => ({ ch, at, line: line.length })));
    kept += tokens.filter((t) => /[*[`>-]/.test(t.ch)).length;
  }
  return kept;
}

/**
 * The CPU time this machine, as loaded as it is now, takes for that work, in milliseconds. CPU time itself stretches
 * when other processes share the cores' caches, so a test whose bound is a multiple of this, measured among what it
 * bounds, holds the code to the same amount of work on a quiet machine and a busy one.
 */
export const yardstick = (): number => cpuTime(() => void work());
