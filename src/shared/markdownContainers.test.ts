import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { PARSE_BUDGET, parseMarkdown } from './markdown.ts';
import { seeded } from './seeded.ts';

// In a file of its own, beside markdown.test.ts: it takes seconds, and test files run side by side.

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

describe('bounding hostile Markdown: container lines', () => {
  it('never stalls on a document of container lines repeated to 200 KB', () => {
    const random = seeded(0x1b873593);
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)] as T;
    const markers = ['> ', '- ', '* ', '+ ', '1. ', '2) ', '  ', '    ', '>', '-\t'];
    const contents = ['x', '', '***', '===', '---', '```', 'a *b', '[x]', '| a |', '<div>'];
    const line = () =>
      Array.from({ length: 1 + Math.floor(random() * 8) }, () => pick(markers)).join('') + pick(contents);
    let slowest = 0;
    for (let n = 0; n < 24; n++) {
      // One line repeated, or two or three in turn, sometimes with blank lines between.
      const unit = `${Array.from({ length: 1 + Math.floor(random() * 3) }, line).join('\n')}\n${random() < 0.3 ? '\n' : ''}`;
      const size = 150_000 + Math.floor(random() * 50_000);
      const text = unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
      const ms = cpuTime(() => parseMarkdown(text));
      slowest = Math.max(slowest, ms);
      expect(ms, JSON.stringify(unit)).toBeLessThan(PARSE_BUDGET + 1000);
    }
    console.info(`slowest of 24 container documents: ${slowest.toFixed(0)} ms`);
  });
});
