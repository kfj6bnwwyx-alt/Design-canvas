// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Overlay } from './overlay.ts';
import { Picker } from './picker.ts';
import { ElementRegistry } from './registry.ts';

describe('picking a page’s own frame', () => {
  it('picks the frame at the pointer, though a shielded frame never gets the event (embedShield.ts)', () => {
    document.body.innerHTML = '<section id="box"><p>text</p><embed id="frame"></section>';
    const box = document.getElementById('box') as HTMLElement;
    const frame = document.getElementById('frame') as HTMLElement;
    box.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    frame.getBoundingClientRect = () => new DOMRect(10, 100, 300, 150);
    const send = vi.fn();
    const picker = new Picker(
      send,
      () => 'inspect',
      new ElementRegistry(),
      {} as Overlay,
      () => [],
      undefined,
      undefined,
      () => true, // events made by a test aren't from a person
    );
    box.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 150 }));
    expect(picker.hovered).toBe(frame);
    box.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 50, clientY: 150 }));
    expect(picker.selected).toBe(frame);
    box.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 20 }));
    expect(picker.hovered).toBe(box);
  });
});
