import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInternal } from './publishDocs.ts';

const read = (file: string) => fs.readFileSync(`docs/${file}`, 'utf8');

describe('publishing the docs', () => {
  it('leaves out the plans and the list of gaps, and nothing else', () => {
    const files = fs.readdirSync('docs');
    expect(files.filter(isInternal).sort()).toEqual([
      'gaps.md',
      'plan-comments.md',
      'plan-controls-step-1.md',
      'plan-controls-step-2.md',
      'plan-controls-step-3.md',
      'plan-controls-step-4.md',
      'plan-controls.md',
      'plan-hosting.md',
      'plan-layers.md',
      'plan-layout.md',
      'plan-review-loop.md',
      'plan-step-through.md',
      'plan-stories.md',
    ]);
  });

  it.each(['index.html', 'ai-tooling.html'])('%s has no link of its own to what is left out', (file) => {
    expect(read(file)).not.toMatch(/href="(gaps|plan-[a-z-]+)\.md/);
  });
});
