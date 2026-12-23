// @vitest-environment happy-dom
import type { Editor } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { CHECK_AFTER } from './laterCheck.ts';
import { editorSchema } from './schema.ts';
import type * as SourceDoc from './sourceDoc.ts';
import { readDoc } from './sourceDoc.ts';
import { createEditor, type RichEditorEvents, type Session } from './useRichEditor.ts';

// Parsing, with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const written = vi.hoisted(() => ({ times: 0 }));
vi.mock('./sourceDoc.ts', async (original) => {
  const real = await original<typeof SourceDoc>();
  const writeDocument: typeof real.writeDocument = (...args) => {
    written.times++;
    return real.writeDocument(...args);
  };
  return { ...real, writeDocument };
});

const LONG_LIST = `${Array.from({ length: 1500 }, (_, i) => `- item ${i} with some words`).join('\n')}\n`;

let made: Editor | null = null;

function open(body: string) {
  const read = readDoc(body, editorSchema());
  if (!read) throw new Error('not read');
  const bodies: string[] = [];
  let flush: (() => void) | null = null;
  const events: RichEditorEvents = {
    body,
    onBody: (text) => bodies.push(text),
    onBlur: () => {},
    onUnreadable: () => {},
    onDropped: () => {},
    onStuck: () => {},
    onWaiting: (f) => {
      flush = f;
    },
    onLink: () => {},
  };
  const session: Session = { sources: null, body, fixing: false, told: new Set() };
  const element = document.createElement('div');
  document.body.append(element);
  const editor = createEditor(element, read, { current: events }, session);
  made = editor;
  written.times = 0;
  const type = (text: string, at: number) => {
    [...text].forEach((c, i) => {
      editor.view.dispatch(editor.state.tr.insertText(c, at + i));
    });
  };
  return { editor, bodies, type, flush: () => flush?.(), waits: () => flush !== null };
}

describe('when a change is checked', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    made?.destroy();
    made = null;
    vi.useRealTimers();
  });

  it('is once for a burst of keys in a very long list, after a pause', () => {
    const { type, bodies, waits } = open(LONG_LIST);
    type('quick', 3);
    expect(written.times).toBe(0);
    expect(waits()).toBe(true);
    vi.advanceTimersByTime(CHECK_AFTER);
    expect(written.times).toBe(1);
    expect(bodies).toEqual([LONG_LIST.replace('item 0', 'quickitem 0')]);
    expect(waits()).toBe(false);
  });

  it('is once for a burst in a short paragraph beside one, which it is read with', () => {
    const { type, editor } = open(`${LONG_LIST}\nAfter\n`);
    type('quick', editor.state.doc.content.size - 1);
    expect(written.times).toBe(0);
    vi.advanceTimersByTime(CHECK_AFTER);
    expect(written.times).toBe(1);
  });

  it('is at once when the text is wanted before the pause, and not again after it', () => {
    const { type, bodies, flush } = open(LONG_LIST);
    type('ab', 3);
    flush();
    expect(written.times).toBe(1);
    expect(bodies.at(-1)).toContain('- abitem 0 ');
    vi.advanceTimersByTime(CHECK_AFTER * 2);
    expect(written.times).toBe(1);
  });

  it('is at each key in a block of ordinary size, with a very long one elsewhere', () => {
    const { type, waits } = open(`First\n\nSecond\n\n${LONG_LIST}`);
    type('abc', 1);
    expect(written.times).toBe(3);
    expect(waits()).toBe(false);
  });
});
