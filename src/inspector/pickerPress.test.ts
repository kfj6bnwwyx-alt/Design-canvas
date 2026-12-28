// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { ElementRegistry } from './registry.ts';

// Its own file: a picker listens on the window for good, and another file's would swallow the presses here.
function setup(mode: 'inspect' | 'comment' | 'interact' = 'inspect') {
  document.body.innerHTML = '<main><button id="b">Go</button></main>';
  const send = vi.fn();
  const picker = new Picker(
    send,
    () => mode,
    new ElementRegistry(),
    {} as Overlay,
    () => [],
    undefined,
    true,
    () => true,
  );
  const button = document.getElementById('b') as HTMLElement;
  return { picker, send, button };
}

describe('a press the board replays (pressAt)', () => {
  // First: a picker listens on the window for good, and one made earlier in this file would swallow the press.
  it('is dropped close behind a press the page heard', () => {
    document.body.innerHTML = '<main><button id="b">Go</button></main>';
    const send = vi.fn();
    const picker = new Picker(
      send,
      () => 'inspect',
      new ElementRegistry(),
      {} as Overlay,
      () => [],
      undefined,
      true,
      () => true,
    );
    const button = document.getElementById('b') as HTMLElement;
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(button);
    button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    picker.pressAt(10, 10);
    expect(send).not.toHaveBeenCalled();
  });

  const pointAtButton = (button: HTMLElement) => vi.spyOn(document, 'elementFromPoint').mockReturnValue(button);

  it('says what a heard press says, in its order, and picks', () => {
    const { picker, send, button } = setup();
    pointAtButton(button);
    picker.pressAt(10, 10);
    const types = send.mock.calls.map(([m]) => m.type);
    expect(types).toEqual(['pointer-over', 'pressed', 'selected']);
    expect(picker.selected).toBe(button);
  });

  it('drops a point outside the page, and does nothing in Interact', () => {
    const a = setup();
    pointAtButton(a.button);
    a.picker.pressAt(-1, 10);
    a.picker.pressAt(Number.NaN, 10);
    a.picker.pressAt(10, 1e9);
    expect(a.send).not.toHaveBeenCalled();
    const b = setup('interact');
    pointAtButton(b.button);
    b.picker.pressAt(10, 10);
    expect(b.send).not.toHaveBeenCalled();
  });

  it('is a pin in Comment, as a click is', () => {
    const { picker, send, button } = setup('comment');
    pointAtButton(button);
    picker.pressAt(10, 12);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'comment-at', x: 10, y: 12 }));
  });
});

/** happy-dom lays nothing out: only the button has a box. */
const boxedButton = () =>
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.id === 'b' ? new DOMRect(1, 1, 40, 20) : new DOMRect();
  });

describe('what the board points at by its element (pointTo)', () => {
  it('outlines it as a hover does, the page itself not at all, until the board points away', () => {
    document.body.innerHTML = '<main><button id="b">Go</button></main>';
    const draw = vi.fn(() => false);
    const picker = new Picker(
      vi.fn(),
      () => 'interact',
      new ElementRegistry(),
      { draw } as unknown as Overlay,
      () => [],
    );
    const button = document.getElementById('b') as HTMLElement;
    boxedButton();
    picker.pointTo(button);
    picker.draw();
    expect(draw).toHaveBeenLastCalledWith(button, null);
    picker.pointTo(document.body);
    expect(picker.hovered).toBeNull();
    picker.pointTo(button);
    picker.clearHover();
    expect(picker.hovered).toBeNull();
  });

  it('leaves nothing outlined for an element with no box, whose label would sit at the corner', () => {
    document.body.innerHTML = '<main><button id="b">Go</button><p id="off" style="display:none">No</p></main>';
    const picker = new Picker(
      vi.fn(),
      () => 'interact',
      new ElementRegistry(),
      {} as Overlay,
      () => [],
    );
    const button = document.getElementById('b') as HTMLElement;
    boxedButton();
    picker.pointTo(button);
    picker.pointTo(document.getElementById('off') as HTMLElement);
    expect(picker.hovered).toBeNull();
  });
});
