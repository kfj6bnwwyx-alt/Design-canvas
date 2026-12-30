import { describe, expect, it } from 'vitest';
import { editContext } from './resources.ts';

const context = {
  components: [{ name: 'CardBox', file: 'src/CardBox.tsx' }],
  tokens: {},
  tokenFiles: {},
  breakpoints: {},
  docs: [],
  theme: null,
};
const edit = {
  id: 'e1',
  element: { page: '/', selector: '.card-box', classes: 'card-box', text: '', html: '<div>' },
  changes: [],
};
const owner = {
  kind: 'component' as const,
  id: 'src/Card.tsx#Card',
  name: 'Card',
  file: 'src/Card.tsx',
  line: 1,
  uses: 2,
};

describe('an edit’s context: the component it is in', () => {
  it('gives the component when it is certain, and marks the guess by name as one', () => {
    const out = editContext(edit as never, context as never, [], owner);
    expect(out.component).toEqual({ name: 'Card', file: 'src/Card.tsx', line: 1, uses: 2 });
    expect(out.components).toEqual([{ name: 'CardBox', file: 'src/CardBox.tsx', guessed: true }]);
  });

  it('gives no component for a page or what it cannot tell', () => {
    for (const other of [{ kind: 'page' as const, file: 'src/App.tsx', line: 1 }, null]) {
      expect(editContext(edit as never, context as never, [], other)).not.toHaveProperty('component');
    }
  });
});
