// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { handleShellMessage, type InspectorParts } from './shellMessages.ts';

const parts = () => {
  const sent: InspectorMessage[] = [];
  const fakes = {
    send: (msg: InspectorMessage) => sent.push(msg),
    setMode: vi.fn(),
    registry: { own: vi.fn(), idOf: vi.fn(() => 'e1') },
    previews: { set: vi.fn(), reset: vi.fn(), props: vi.fn(() => []) },
    picker: {
      clearHover: vi.fn(),
      pointAt: vi.fn(),
      pressAt: vi.fn(),
      report: vi.fn(),
      select: vi.fn(),
      selectParent: vi.fn(),
      selectChild: vi.fn(),
    },
    theme: { set: vi.fn() },
    pins: { track: vi.fn() },
    working: { set: vi.fn() },
    use: { set: vi.fn() },
    windowUnits: { pin: vi.fn() },
    measureHeight: vi.fn(),
  };
  return { sent, fakes, all: fakes as unknown as InspectorParts };
};

describe('handleShellMessage', () => {
  beforeEach(() => {
    document.body.innerHTML = '<h1 class="big" style="font-size: 20px">Hi</h1>';
  });

  it('changes mode and drops the hover outline', () => {
    const { fakes, all } = parts();
    handleShellMessage({ type: 'set-mode', mode: 'interact' }, all);
    expect(fakes.setMode).toHaveBeenCalledWith('interact');
    expect(fakes.picker.clearHover).toHaveBeenCalled();
  });

  it('selects by id only an element still on the page', () => {
    const { fakes, all } = parts();
    const el = document.querySelector('h1');
    fakes.registry.own.mockReturnValueOnce(el);
    handleShellMessage({ type: 'select', id: 'e1' }, all);
    expect(fakes.picker.select).toHaveBeenCalledWith(el);

    fakes.picker.select.mockClear();
    fakes.registry.own.mockReturnValueOnce(document.createElement('div'));
    handleShellMessage({ type: 'select', id: 'e2' }, all);
    expect(fakes.picker.select).not.toHaveBeenCalled();
  });

  it('passes on that the page is another address of the route the edit was made on', () => {
    const { fakes, all } = parts();
    handleShellMessage({ type: 'reset', id: 'e1', selector: 'h1', text: 'Hi', html: '<h1>', sibling: true }, all);
    expect(fakes.previews.reset).toHaveBeenCalledWith('e1', {
      selector: 'h1',
      text: 'Hi',
      html: '<h1>',
      sibling: true,
    });
  });

  it('reports the selection again after a reset, passing on how to find the element', () => {
    const { fakes, all } = parts();
    handleShellMessage({ type: 'reset', id: 'e1', selector: 'h1', text: 'Hi', html: '<h1>' }, all);
    expect(fakes.previews.reset).toHaveBeenCalledWith('e1', { selector: 'h1', text: 'Hi', html: '<h1>' });
    expect(fakes.picker.report).toHaveBeenCalled();
  });

  it('answers describe with a snapshot, or null when nothing matches', () => {
    const { sent, all } = parts();
    handleShellMessage({ type: 'describe', requestId: 'r1', selector: 'h1.big' }, all);
    handleShellMessage({ type: 'describe', requestId: 'r2', selector: 'h2.none' }, all);
    expect(sent[0]).toMatchObject({ type: 'described', requestId: 'r1', element: { tag: 'h1', id: 'e1' } });
    expect(sent[1]).toEqual({ type: 'described', requestId: 'r2', element: null });
  });

  it('finds one again whose classes changed since, when told what it was', () => {
    const { sent, all } = parts();
    const gone = { selector: 'h1.small', text: 'Hi', html: '<h1 class="small">' };
    handleShellMessage({ type: 'describe', requestId: 'r1', selector: gone.selector }, all);
    handleShellMessage({ type: 'describe', requestId: 'r2', ...gone }, all);
    expect(sent[0]).toMatchObject({ element: null });
    expect(sent[1]).toMatchObject({ requestId: 'r2', element: { tag: 'h1' } });
  });

  it('answers measure with empty styles when the element is gone', () => {
    const { sent, all } = parts();
    handleShellMessage({ type: 'measure', requestId: 'm', selector: 'h2.none', text: 'x', want: {} }, all);
    expect(sent[0]).toEqual({ type: 'measured', requestId: 'm', found: false, styles: {}, wanted: {} });
  });

  it('reloads the page when asked, for an address a browser told to go there would not load', () => {
    const { all } = parts();
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
    handleShellMessage({ type: 'reload' }, all);
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });

  it('hands the rest to the part they are for', () => {
    const { fakes, all } = parts();
    handleShellMessage({ type: 'pin-window', height: 800 }, all);
    expect(fakes.windowUnits.pin).toHaveBeenCalledWith(800);
    handleShellMessage({ type: 'fit-height' }, all);
    expect(fakes.measureHeight).toHaveBeenCalled();
    handleShellMessage({ type: 'working', selector: 'h1' }, all);
    expect(fakes.working.set).toHaveBeenCalledWith('h1');
    handleShellMessage({ type: 'busy', busy: true }, all);
    expect(fakes.use.set).toHaveBeenCalledWith(true);
    handleShellMessage({ type: 'track-pins', pins: [] }, all);
    expect(fakes.pins.track).toHaveBeenCalledWith([]);
    handleShellMessage({ type: 'deselect' }, all);
    expect(fakes.picker.select).toHaveBeenCalledWith(null);
  });

  it("does a press-at only where the inspector is a last-seen snapshot's", () => {
    const { fakes, all } = parts();
    handleShellMessage({ type: 'press-at', x: 4, y: 5 }, all);
    expect(fakes.picker.pressAt).not.toHaveBeenCalled();
    handleShellMessage({ type: 'press-at', x: 4, y: 5 }, { ...all, replayPresses: false });
    expect(fakes.picker.pressAt).not.toHaveBeenCalled();
    handleShellMessage({ type: 'press-at', x: 4, y: 5 }, { ...all, replayPresses: true });
    expect(fakes.picker.pressAt).toHaveBeenCalledWith(4, 5);
  });

  it("does a link-at only where the inspector is a last-seen snapshot's", () => {
    const { all } = parts();
    const linkAt = vi.fn();
    handleShellMessage({ type: 'link-at', x: 4, y: 5 }, all);
    handleShellMessage({ type: 'link-at', x: 4, y: 5 }, { ...all, linkAt });
    expect(linkAt).toHaveBeenCalledOnce();
    expect(linkAt).toHaveBeenCalledWith(4, 5);
  });
});
