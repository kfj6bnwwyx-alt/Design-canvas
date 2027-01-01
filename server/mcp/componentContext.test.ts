import { describe, expect, it } from 'vitest';
import { editContext, ownerFor } from './resources.ts';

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
  line: 4,
  declaredAt: 1,
  uses: 2,
};

describe('an edit’s context: the component it is in', () => {
  it('gives the component when it is certain, and marks the guess by name as one', () => {
    const out = editContext(edit as never, context as never, [], owner);
    expect(out.component).toEqual({ name: 'Card', file: 'src/Card.tsx', line: 1, uses: 2 });
    expect(out.components).toEqual([{ name: 'CardBox', file: 'src/CardBox.tsx', guessed: true }]);
  });

  it('gives no component for a page or what it cannot tell', () => {
    for (const other of [
      { kind: 'page' as const, file: 'src/App.tsx', line: 1 },
      { kind: 'unknown' as const, why: 'mayBePage' as const },
      { kind: 'unknown' as const, why: 'layout' as const },
      null,
    ]) {
      expect(editContext(edit as never, context as never, [], other)).not.toHaveProperty('component');
    }
  });

  it('asks where nothing of a draft is written, since no source file has it', async () => {
    const asked: string[] = [];
    const ask = async (el: { classes: string }) => {
      asked.push(el.classes);
      return owner;
    };
    expect(await ownerFor(edit as never, ask)).toBe(owner);
    const draft = { ...edit, element: { ...edit.element, page: '/__canvas-draft/idea' } };
    expect(await ownerFor(draft as never, ask)).toBeNull();
    expect(asked).toEqual(['card-box']);
  });
});
