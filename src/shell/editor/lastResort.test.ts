import type { Node as PmNode } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { lastResort, type Part } from './lastResort.ts';
import { editorSchema } from './schema.ts';

const schema = editorSchema();
const quote = (text: string) => schema.node('blockquote', null, [schema.node('paragraph', null, [schema.text(text)])]);

/** A block as `sourceDoc.ts` places it: `edited` says whether anyone changed it, whatever its source now is. */
function part(node: PmNode, text: string, edited: boolean, pos = 0): Part {
  // A block nobody changed but written afresh to keep it apart (`rewritten`) has no source any more.
  return { node, text, lead: '\n\n', source: null, edited, pos, size: node.nodeSize, fixes: [] };
}

const flat = (p: Part) => p.fixes.some((f) => 'flat' in f && f.flat);

describe('the last resort', () => {
  it('never makes a block nobody changed plain text, even one written afresh', () => {
    const prev = part(quote('untouched'), '> untouched', false);
    const typed = part(quote('typed'), '> typed', true, prev.size);
    // Only the block before as plain text would do.
    const fits = () => !prev.text.startsWith('>');
    expect(lastResort([prev], typed, null, fits)).toBe(false);
    expect(prev.text).toBe('> untouched');
    expect(flat(prev)).toBe(false);
  });

  it('makes the block before plain text when that alone does, if it was changed', () => {
    const prev = part(quote('changed'), '> changed', true);
    const typed = part(quote('typed'), '> typed', true, prev.size);
    const fits = () => !prev.text.startsWith('>');
    expect(lastResort([prev], typed, null, fits)).toBe(true);
    expect(flat(prev)).toBe(true);
    expect(typed.text).toBe('> typed');
  });

  it('makes both plain text when only both do', () => {
    const prev = part(quote('changed'), '> changed', true);
    const typed = part(quote('typed'), '> typed', true, prev.size);
    const fits = () => !prev.text.startsWith('>') && !typed.text.startsWith('>');
    expect(lastResort([prev], typed, null, fits)).toBe(true);
    expect(flat(prev)).toBe(true);
    expect(flat(typed)).toBe(true);
    expect(typed.text).toBe('typed');
  });

  it('leaves both as they were when nothing does', () => {
    const prev = part(quote('changed'), '> changed', true);
    const typed = part(quote('typed'), '> typed', true, prev.size);
    expect(lastResort([prev], typed, null, () => false)).toBe(false);
    expect([prev.text, typed.text]).toEqual(['> changed', '> typed']);
  });
});
