// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { probeClasses } from './classProbe.ts';

beforeEach(() => {
  document.head.innerHTML = `<style>
    .p-3 { padding-top: 1.7rem !important; }
    .p-0 { padding-top: 0 !important; }
    .text-brand { color: rgb(1, 2, 3) !important; }
    .bg-noise { background-image: url(x.png); }
    .bg-sand { background-color: rgb(200, 190, 170); }
  </style>`;
  document.body.innerHTML = '<p>hi</p>';
});

describe('probeClasses', () => {
  it('says what a class does to the property asked, and null where it does nothing', () => {
    const answers = probeClasses(document, [
      { cls: 'text-brand', prop: 'color' },
      { cls: 'bg-sand', prop: 'background-color' },
      { cls: 'bg-noise', prop: 'background-color' },
      { cls: 'nothing-here', prop: 'color' },
    ]);
    expect(answers).toEqual([
      { cls: 'text-brand', value: 'rgb(1, 2, 3)' },
      { cls: 'bg-sand', value: 'rgb(200, 190, 170)' },
      { cls: 'bg-noise', value: null },
      { cls: 'nothing-here', value: null },
    ]);
  });

  it('leaves the page exactly as it was, inside one insertion', () => {
    const before = document.documentElement.outerHTML;
    const observer = new MutationObserver(() => {});
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    probeClasses(document, [
      { cls: 'p-3', prop: 'padding-top' },
      { cls: 'p-0', prop: 'padding-top' },
      { cls: 'text-brand', prop: 'color' },
    ]);
    const records = observer.takeRecords();
    observer.disconnect();
    expect(document.documentElement.outerHTML).toBe(before);
    expect(records.map((r) => [r.type, r.addedNodes.length, r.removedNodes.length])).toEqual([
      ['childList', 1, 0],
      ['childList', 0, 1],
    ]);
  });

  it('puts the boxes outside the page’s layout, under a name its own watchers skip', () => {
    const observer = new MutationObserver(() => {});
    observer.observe(document.documentElement, { childList: true });
    probeClasses(document, [{ cls: 'p-3', prop: 'padding-top' }]);
    const probe = observer.takeRecords()[0]?.addedNodes[0] as Element | undefined;
    observer.disconnect();
    expect(probe?.localName).toBe('canvas-inspector-probe');
    expect(probe?.getAttribute('style')).toMatch(/position:fixed/);
    expect(probe?.getAttribute('style')).toMatch(/visibility:hidden/);
  });

  it('takes no more than the cap, and leaves out what is not a question', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ cls: `c${i}`, prop: 'color' }));
    expect(probeClasses(document, many)).toHaveLength(24);
    const odd = [
      { cls: 'a b', prop: 'color' },
      { cls: 'x', prop: 'content' },
      { cls: 'ok', prop: 'color' },
      null,
      'str',
    ];
    expect(probeClasses(document, odd).map((a) => a.cls)).toEqual(['ok']);
  });

  it('is nothing for no questions, and takes the box away when reading throws', () => {
    expect(probeClasses(document, [])).toEqual([]);
    const view = document.defaultView as Window;
    const original = view.getComputedStyle;
    view.getComputedStyle = () => {
      throw new Error('the page patched it');
    };
    try {
      expect(() => probeClasses(document, [{ cls: 'p-3', prop: 'padding-top' }])).toThrow();
    } finally {
      view.getComputedStyle = original;
    }
    expect(document.querySelector('canvas-inspector-probe')).toBeNull();
  });
});
