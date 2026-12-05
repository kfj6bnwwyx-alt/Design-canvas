// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage, PinRect } from '../shared/protocol.ts';
import { PinTracker } from './pins.ts';

let clock = 0;
beforeEach(() => {
  document.body.innerHTML = '<ul><li class="row">Order #12</li><li class="row">Order #13</li></ul>';
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => vi.restoreAllMocks());

const pin = { id: 't1', selector: 'ul > li:nth-of-type(1)', text: 'Order #12', html: '<li class="row">Order #12</li>' };

function tracker() {
  const sent: Record<string, PinRect | null>[] = [];
  const t = new PinTracker((m: InspectorMessage) => m.type === 'pin-rects' && sent.push(m.rects));
  return { t, sent };
}

describe('PinTracker', () => {
  it('reports each pin once found, and again only when something changes', () => {
    const { t, sent } = tracker();
    t.track([pin]);
    t.update();
    t.update();
    expect(sent).toHaveLength(1);
    expect(sent[0].t1).toMatchObject({ moved: false });
  });

  it('notices when the app reuses the node for other content, and finds the element again', () => {
    const { t, sent } = tracker();
    t.track([pin]);
    // The list re-sorts by reusing nodes: the first row now shows #13, the second #12.
    const [a, b] = document.querySelectorAll('li');
    a.textContent = 'Order #13';
    b.textContent = 'Order #12';
    clock = 100;
    t.update();
    expect(sent).toHaveLength(1); // not checked again yet
    clock = 600;
    t.update();
    // Found again by tag, classes and text: the second row, flagged as moved.
    expect(sent.at(-1)?.t1).toMatchObject({ moved: true });
  });

  it('reports a missing element as null, and looks again less and less often', () => {
    const { t, sent } = tracker();
    document.body.innerHTML = '';
    const spy = vi.spyOn(document, 'querySelectorAll');
    t.track([pin]);
    expect(sent.at(-1)).toEqual({ t1: null });
    const looks = () => spy.mock.calls.length;
    const before = looks();
    for (clock = 0; clock <= 4000; clock += 16) t.update();
    // Back-off of 500, 1000, 2000ms: three more looks in four seconds, not one per frame.
    expect(looks() - before).toBeLessThanOrEqual(3 * 3);
    expect(looks() - before).toBeGreaterThan(0);

    document.body.innerHTML = '<ul><li class="row">Order #12</li></ul>';
    for (clock = 4000; clock <= 9000; clock += 16) t.update();
    expect(sent.at(-1)?.t1).toMatchObject({ moved: false });
  });

  it('reports an empty list once when told to follow nothing', () => {
    const { t, sent } = tracker();
    t.track([pin]);
    t.track([]);
    t.update();
    expect(sent).toEqual([expect.anything(), {}]);
  });
});

describe('PinTracker saying whether anything moved', () => {
  it('says true only when it reported a change', () => {
    const { t } = tracker();
    t.track([pin]);
    expect(t.update()).toBe(false);
    document.body.innerHTML = '';
    clock = 1000;
    expect(t.update()).toBe(true);
  });
});
