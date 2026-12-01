import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { CommentDraft } from './commentDraft.ts';
import { escapeStep, initialViewerState, type SelectedElement, viewerReducer } from './viewerState.ts';

const element: SelectedElement = { screen: 'f_a', element: { id: 'e1' } as ElementSnapshot, from: 'inspector' };
const draft: CommentDraft = { anchor: { kind: 'canvas', x: 1, y: 2 }, at: { x: 1, y: 2 }, screen: null };

describe('viewerReducer', () => {
  it('starts looking, with nothing picked', () => {
    expect(initialViewerState).toEqual({ tool: 'look', thread: null, element: null, draft: null });
  });

  it('picks a thread and lets go of it', () => {
    const picked = viewerReducer(initialViewerState, { type: 'select', thread: 't_one' });
    expect(picked.thread).toBe('t_one');
    expect(viewerReducer(picked, { type: 'select', thread: null }).thread).toBeNull();
  });

  it('switches tool and keeps the thread', () => {
    const picked = viewerReducer(initialViewerState, { type: 'select', thread: 't_one' });
    expect(viewerReducer(picked, { type: 'tool', tool: 'comment' })).toMatchObject({
      tool: 'comment',
      thread: 't_one',
    });
  });

  it('lets go of the element and the comment being started when the tool changes', () => {
    let s = viewerReducer(initialViewerState, { type: 'tool', tool: 'inspect' });
    s = viewerReducer(s, { type: 'element', element });
    s = viewerReducer(s, { type: 'draft', draft });
    expect(s.element).toBe(element);
    expect(viewerReducer(s, { type: 'tool', tool: 'look' })).toMatchObject({ element: null, draft: null });
  });

  it('returns the same state for a change that changes nothing', () => {
    expect(viewerReducer(initialViewerState, { type: 'tool', tool: 'look' })).toBe(initialViewerState);
    expect(viewerReducer(initialViewerState, { type: 'select', thread: null })).toBe(initialViewerState);
    expect(viewerReducer(initialViewerState, { type: 'element', element: null })).toBe(initialViewerState);
  });
});

describe('an element picked in a screen, as its page’s messages arrive', () => {
  const inspecting = viewerReducer(initialViewerState, { type: 'tool', tool: 'inspect' });

  // A pick and the page letting go of it right after, before the board has drawn the pick: the panel mustn't keep it.
  it('is gone when its page lets go of it straight after picking it', () => {
    let s = viewerReducer(inspecting, { type: 'element', element });
    s = viewerReducer(s, { type: 'element-gone', screen: 'f_a' });
    expect(s.element).toBeNull();
  });

  it('stays when another screen lets go of what it had', () => {
    const s = viewerReducer(inspecting, { type: 'element', element });
    expect(viewerReducer(s, { type: 'element-gone', screen: 'f_b' })).toBe(s);
  });

  it('takes a new measure from its own screen only, and never brings one back', () => {
    const measure = { id: 'e1', tag: 'button' } as ElementSnapshot;
    const s = viewerReducer(inspecting, { type: 'element', element });
    expect(viewerReducer(s, { type: 'element-measured', screen: 'f_a', element: measure }).element).toEqual({
      ...element,
      element: measure,
    });
    expect(viewerReducer(s, { type: 'element-measured', screen: 'f_b', element: measure })).toBe(s);
    expect(viewerReducer(inspecting, { type: 'element-measured', screen: 'f_a', element: measure })).toBe(inspecting);
  });
});

describe('escapeStep', () => {
  const none = { draft: null, element: null, thread: null };

  it('puts away the comment first, then the element, the open screen and the thread', () => {
    expect(escapeStep({ draft, element, thread: 't' }, 'f_a')).toBe('draft');
    expect(escapeStep({ ...none, element, thread: 't' }, 'f_a')).toBe('element');
    expect(escapeStep({ ...none, thread: 't' }, 'f_a')).toBe('screen');
    expect(escapeStep({ ...none, thread: 't' }, null)).toBe('thread');
    expect(escapeStep(none, null)).toBeNull();
  });
});
