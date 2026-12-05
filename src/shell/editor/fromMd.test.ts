import { describe, expect, it } from 'vitest';
import { parseMarkdown } from '../../shared/markdown.ts';
import { pastedJson, strictJson } from './fromMd.ts';
import { editorSchema } from './schema.ts';

const schema = editorSchema();
const strict = (md: string) => {
  const [block] = parseMarkdown(md);
  return block ? strictJson(block) : null;
};

describe('the canvas’s Markdown tree as the editor’s document', () => {
  it('makes each kind of list', () => {
    expect(strict('- a')?.type).toBe('bulletList');
    expect(strict('2. a')).toMatchObject({ type: 'orderedList', attrs: { start: 2 } });
    expect(strict('- [x] a')).toMatchObject({ type: 'taskList', content: [{ attrs: { checked: true } }] });
  });

  it('refuses, when strict, a list it would have to change', () => {
    expect(strict('- [ ] a\n- b')).toBeNull();
    expect(strict('1. [ ] a')).toBeNull();
  });

  it('starts an item with a paragraph, as the editor’s items do', () => {
    const json = strict('- ```\n  x\n  ```');
    expect(json?.content?.[0]?.content?.map((c) => c.type)).toEqual(['paragraph', 'codeBlock']);
    expect(() => schema.nodeFromJSON(json ?? {}).check()).not.toThrow();
  });

  it('makes every table row as wide as its head, with the column’s alignment', () => {
    const json = strict('| a | b |\n| :- | -: |\n| 1 |');
    const node = schema.nodeFromJSON(json ?? {});
    node.check();
    expect(node.child(1).childCount).toBe(2);
    expect(node.child(1).child(1).attrs.align).toBe('right');
  });

  it('puts marks on text, code as a mark and links by address', () => {
    const json = strict('**a `b`** [c](https://example.com/)');
    const node = schema.nodeFromJSON(json ?? {});
    const marks: string[] = [];
    node.forEach((n) => {
      marks.push(n.marks.map((m) => m.type.name).join('+'));
    });
    expect(marks).toEqual(['bold', 'bold+code', '', 'link']);
  });

  it('pastes whatever it can', () => {
    expect(pastedJson(parseMarkdown('- [ ] a\n- b\n\n1. [x] c')).map((b) => b.type)).toEqual([
      'taskList',
      'orderedList',
    ]);
  });
});
