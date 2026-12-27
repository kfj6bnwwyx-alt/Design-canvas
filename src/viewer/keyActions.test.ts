import { describe, expect, it, vi } from 'vitest';
import { viewerKeyActions } from './keyActions.ts';
import type { ViewerKey } from './keys.ts';

const doings = () => ({
  zoom: vi.fn(),
  fitAll: vi.fn(),
  leave: vi.fn(),
  chooseTool: vi.fn(),
  walk: vi.fn(),
  copyName: vi.fn(),
  stepThrough: vi.fn(),
});

describe('viewerKeyActions', () => {
  it('binds the zoom keys to their step, and fit to fitting', () => {
    const d = doings();
    const keys = viewerKeyActions(d);
    keys['zoom-in']();
    keys['zoom-out']();
    keys['zoom-100']();
    keys['zoom-fit']();
    expect(d.zoom.mock.calls).toEqual([['zoom-in'], ['zoom-out'], ['zoom-100']]);
    expect(d.fitAll).toHaveBeenCalledOnce();
  });

  it('binds the tool keys to their tool and the walk keys to their direction', () => {
    const d = doings();
    const keys = viewerKeyActions(d);
    keys.look();
    keys.inspect();
    keys.comment();
    keys['select-parent']();
    keys['select-child']();
    expect(d.chooseTool.mock.calls).toEqual([['look'], ['inspect'], ['comment']]);
    expect(d.walk.mock.calls).toEqual([['select-parent'], ['select-child']]);
  });

  it('binds leave and copy-name, and has an action for every key', () => {
    const d = doings();
    const keys = viewerKeyActions(d);
    keys.leave();
    keys['copy-name']();
    keys['step-through']();
    expect(d.stepThrough).toHaveBeenCalledOnce();
    expect(d.leave).toHaveBeenCalledOnce();
    expect(d.copyName).toHaveBeenCalledOnce();
    const all: ViewerKey[] = [
      'zoom-in',
      'zoom-out',
      'zoom-100',
      'zoom-fit',
      'leave',
      'look',
      'inspect',
      'comment',
      'select-parent',
      'select-child',
      'copy-name',
      'step-through',
    ];
    for (const key of all) expect(typeof keys[key]).toBe('function');
  });
});
