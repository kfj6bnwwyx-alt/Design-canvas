import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { CommentDraft } from './commentDraft.ts';
import { escapeStep, initialViewerState, type SelectedElement, viewerReducer } from './viewerState.ts';

const element: SelectedElement = { screen: 'f_a', element: { id: 'e1' } as ElementSnapshot, from: 'inspector' };
const draft: CommentDraft = { anchor: { kind: 'canvas', x: 1, y: 2 }, at: { x: 1, y: 2 }, screen: null };

describe('viewerReducer', () => {
  it('starts looking, with nothing picked', () => {
    expect(initialViewerState).toEqual({ tool: 'look', thread: null, element: null, draft: null, release: [] });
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

describe('picking in one screen after another', () => {
  const inspecting = viewerReducer(initialViewerState, { type: 'tool', tool: 'inspect' });
  const snap = (id: string) => ({ id }) as ElementSnapshot;
  const pick = (s: ReturnType<typeof viewerReducer>, screen: string, id: string) =>
    viewerReducer(s, { type: 'picked', screen, element: snap(id) });

  it('picks the element, with nothing for another screen to let go of the first time', () => {
    const s = pick(inspecting, 'f_a', 'e1');
    expect(s.element).toEqual({ screen: 'f_a', element: snap('e1'), from: 'inspector' });
    expect(s.release).toEqual([]);
  });

  // Two picks before the board has drawn the first: which screen to tell is decided by the state, not by what was drawn.
  it('has the screen that held the last pick let go, even when the picks come before anything was drawn', () => {
    let s = pick(inspecting, 'f_a', 'e1');
    s = pick(s, 'f_b', 'e2');
    expect(s.element?.screen).toBe('f_b');
    expect(s.release).toEqual(['f_a']);
    s = pick(s, 'f_c', 'e3');
    expect(s.element?.screen).toBe('f_c');
    expect(s.release).toEqual(['f_a', 'f_b']);
  });

  it('does not tell the screen holding the pick to let go, if it is picked in again before it was told', () => {
    let s = pick(inspecting, 'f_a', 'e1');
    s = pick(s, 'f_b', 'e2');
    s = pick(s, 'f_a', 'e3');
    expect(s.element?.screen).toBe('f_a');
    expect(s.release).toEqual(['f_b']);
  });

  it('keeps one screen’s next pick to itself: nothing to let go of', () => {
    const s = pick(pick(inspecting, 'f_a', 'e1'), 'f_a', 'e2');
    expect(s.release).toEqual([]);
    expect(s.element?.element.id).toBe('e2');
  });

  it('leaves a picture’s element to the board, which draws it', () => {
    const fromPicture = viewerReducer(inspecting, { type: 'element', element: { ...element, from: 'picture' } });
    expect(pick(fromPicture, 'f_b', 'e2').release).toEqual([]);
  });

  it('forgets the screens it was told to let go, and only those', () => {
    let s = pick(pick(pick(inspecting, 'f_a', 'e1'), 'f_b', 'e2'), 'f_c', 'e3');
    s = viewerReducer(s, { type: 'released', screens: ['f_a'] });
    expect(s.release).toEqual(['f_b']);
    expect(viewerReducer(s, { type: 'released', screens: ['f_x'] })).toBe(s);
    expect(viewerReducer(s, { type: 'released', screens: ['f_b'] }).release).toEqual([]);
  });

  it('keeps what is still to be let go of when the tool changes', () => {
    const s = pick(pick(inspecting, 'f_a', 'e1'), 'f_b', 'e2');
    const looking = viewerReducer(s, { type: 'tool', tool: 'look' });
    expect(looking.element).toBeNull();
    expect(looking.release).toEqual(['f_a']);
  });
});
