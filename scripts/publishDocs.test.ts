import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInternal } from './publishDocs.ts';

const read = (file: string) => fs.readFileSync(`docs/${file}`, 'utf8');

describe('publishing the docs', () => {
  it('leaves out the plans and the list of gaps, and nothing else', () => {
    const files = fs.readdirSync('docs');
    expect(files.filter(isInternal).sort()).toEqual([
      'gaps.md',
      'plan-code-health.md',
      'plan-comments.md',
      'plan-components-step-1.md',
      'plan-components-step-2.md',
      'plan-components-step-3.md',
      'plan-components-step-4.md',
      'plan-components-step-5-trial.md',
      'plan-components-step-5.md',
      'plan-components-step-6.md',
      'plan-components.md',
      'plan-controls-step-1.md',
      'plan-controls-step-2.md',
      'plan-controls-step-3.md',
      'plan-controls-step-4.md',
      'plan-controls.md',
      'plan-hosting.md',
      'plan-install.md',
      'plan-layers.md',
      'plan-layout.md',
      'plan-review-loop.md',
      'plan-step-through.md',
      'plan-stories.md',
      'plan-tokens-step-1.md',
      'plan-tokens-step-2.md',
      'plan-tokens.md',
    ]);
  });

  it.each(['index.html', 'ai-tooling.html'])('%s has no link of its own to what is left out', (file) => {
    expect(read(file)).not.toMatch(/href="(gaps|plan-[a-z-]+)\.md/);
  });
});
