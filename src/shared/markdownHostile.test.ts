import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { yardstick } from '../../scripts/yardstick.ts';
import { type MdBlock, PARSE_BUDGET, parseMarkdown } from './markdown.ts';
import { seeded } from './seeded.ts';

// In a file of its own, beside markdown.test.ts: it takes seconds, and test files run side by side.

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

/** The 300 generated inputs take about 30 times the thirty yardsticks run among them, quiet or loaded. */
const MOST_YARDSTICKS = 55;

describe('bounding hostile Markdown: what stalled the parser', () => {
  // Each of these crashed the parser or held the page for seconds or minutes before it was bounded.
  const hostile: [string, string][] = [
    ['10,000 quote markers', '>'.repeat(10_000)],
    ['3,000 list markers', '- '.repeat(3000)],
    ['3,000 plus markers', '+ '.repeat(3000)],
    ['3,000 ordered markers', '1. '.repeat(3000)],
    ['mixed markers', '> - '.repeat(2500)],
    ['99,000 emphasis openers', '*a'.repeat(99_000)],
    ['emphasis over many lines', `${'*a'.repeat(100)}\n`.repeat(990)],
    ['strikethrough', '~a'.repeat(99_000)],
    ['closers alone', 'a* '.repeat(66_000)],
    ['brackets', '[a]'.repeat(66_000)],
    ['open then close brackets', `${'['.repeat(99_000)}${']'.repeat(99_000)}`],
    ['lazy quote lines', `>${' a\n'.repeat(66_000)}`],
    ['quote and lazy lines in turn', '> a\na\n'.repeat(33_000)],
    ['lazy list lines', `- a\n${'a\n'.repeat(99_000)}`],
    ['lists nested by indentation', Array.from({ length: 450 }, (_, i) => `${' '.repeat(i * 2)}- x`).join('\n')],
    ['setext underlines', 'a\n=\n'.repeat(50_000)],
    ['quotes each closed by a blank line', '>\n\n'.repeat(66_000)],
    ['nested items closed after a blank line', '- a\n  - b\n\n'.repeat(16_000)],
    ['items each closed by a rule', '- a\n---\n'.repeat(25_000)],
    ['items each closed by a quote', '- a\n> b\n'.repeat(25_000)],
    ['escapes in one paragraph', 'ab\\.cd '.repeat(28_000)],
    // A new item beside the last one, where the last one held a quote or more items.
    ['an item, a quote and an item on each line', '- > - x\n'.repeat(20_000)],
    ['a quote, an item and a quote on each line', '> - > x\n'.repeat(20_000)],
    ['five containers on each line', '> - > - > 1. > * x\n'.repeat(10_000)],
  ];

  for (const [name, text] of hostile) {
    it(`parses ${name} without throwing, within the time budget`, () => {
      let blocks: MdBlock[] = [];
      const ms = cpuTime(() => {
        blocks = parseMarkdown(text);
      });
      // The block passes stop at the budget; the parse after them and the inline text take the rest: about 0.4 s alone.
      // What this guards against took 40 s and more.
      expect(ms).toBeLessThan(PARSE_BUDGET + 2500);
      expect(blocks.length).toBeGreaterThan(0);
      // The CPU time is the guard; the timeout by the clock is only a backstop, as a busy machine is slow by the clock.
    });
  }

  it('never throws or stalls on text made of the characters that drive the parser', () => {
    const random = seeded(0x2545f491);
    const pieces = [
      '>',
      '-',
      '*',
      '_',
      '~',
      '[',
      ']',
      '(',
      ')',
      '`',
      '<',
      '|',
      '#',
      '+',
      '1.',
      ' ',
      '\t',
      '\n',
      'a',
      '```',
      '    ',
    ];
    let slowest = 0;
    let parsing = 0;
    let yard = 0;
    for (let n = 0; n < 300; n++) {
      // Measured among what it bounds, so a machine that's busy for a while stretches both.
      if (n % 10 === 0) yard += yardstick();
      const size = 1 + Math.floor(random() * 20_000);
      // Most inputs repeat a short pattern, which is what the slow cases look like; the rest are noise.
      const unit = Array.from(
        { length: 1 + Math.floor(random() * 6) },
        () => pieces[Math.floor(random() * pieces.length)],
      );
      const text =
        n % 3 === 0
          ? Array.from({ length: size }, () => pieces[Math.floor(random() * pieces.length)])
              .join('')
              .slice(0, size)
          : unit
              .join('')
              .repeat(Math.ceil(size / unit.join('').length))
              .slice(0, size);
      const ms = cpuTime(() => parseMarkdown(text));
      slowest = Math.max(slowest, ms);
      parsing += ms;
      // A stall: what this guards against took 40 s and more.
      expect(ms, JSON.stringify(text.slice(0, 80))).toBeLessThan(PARSE_BUDGET + 2500);
    }
    // A parser grown slower over the lot: all 300 against the machine's own speed, not a number of milliseconds, which a
    // busy machine stretches.
    console.info(
      `300 generated inputs: slowest ${slowest.toFixed(0)} ms, all ${(parsing / yard).toFixed(1)} times the yardstick`,
    );
    expect(parsing / yard).toBeLessThan(MOST_YARDSTICKS);
  });
});
