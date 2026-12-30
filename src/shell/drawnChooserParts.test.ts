// @vitest-environment happy-dom
// The form in a drawn rectangle fails by itself, and is drawn again for another rectangle, not at every render.
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawnChooser } from './DrawnChooser.tsx';
import { screenDraw } from './screenDraw.ts';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';

vi.mock('./NewScreenForm.tsx', async () => ({ NewScreenForm: (await import('./testParts.ts')).standIn('form') }));

const chooser = () =>
  createElement(DrawnChooser, {
    frames: [],
    view: { x: 0, y: 0, z: 1 },
    stage: document.body,
    // A new object each time, as useNewScreen gives.
    newScreen: {},
  } as unknown as Parameters<typeof DrawnChooser>[0]);
const draw = (x: number) =>
  act(() =>
    screenDraw.choose({ box: { x, y: 0, width: 400, height: 300 }, device: 'Mobile' } as never, { x, y: 0 }, null),
  );

describe('the form for a drawn screen failing', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    broken.clear();
  });
  afterEach(() => {
    act(() => screenDraw.clear());
    vi.restoreAllMocks();
  });

  it('says so, and is drawn again only for another rectangle', () => {
    broken.add('form');
    const { host, rerender, unmount } = render(chooser());
    draw(0);
    expect(failures(host)).toEqual(['The new screen form stopped working.']);
    broken.clear();
    rerender(chooser());
    expect(failures(host)).toEqual(['The new screen form stopped working.']);
    draw(500);
    expect(failures(host)).toEqual([]);
    unmount();
  });
});
