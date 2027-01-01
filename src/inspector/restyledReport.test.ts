// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RestyledReport } from './restyledReport.ts';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] });
  document.body.innerHTML = '<p>x</p>';
});
afterEach(() => vi.useRealTimers());

function made(el: Element | null = document.querySelector('p')) {
  const selected = { el };
  const report = vi.fn();
  return { selected, report, restyled: new RestyledReport(() => selected.el, report) };
}

describe('measuring the selection after the styles change', () => {
  it('reports once for a burst of changes', () => {
    const { report, restyled } = made();
    for (let i = 0; i < 5; i++) restyled.soon();
    expect(report).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(report).toHaveBeenCalledOnce();
  });

  it('reports nothing with nothing selected, or a selection that went meanwhile', () => {
    const none = made(null);
    none.restyled.soon();
    const gone = made();
    gone.restyled.soon();
    gone.selected.el?.remove();
    vi.advanceTimersByTime(1000);
    expect(none.report).not.toHaveBeenCalled();
    expect(gone.report).not.toHaveBeenCalled();
  });

  it('spaces the reports of a page that never stops, and still reports its last change', () => {
    const { report, restyled } = made();
    for (let at = 0; at < 2000; at += 50) {
      restyled.soon();
      vi.advanceTimersByTime(50);
    }
    expect(report.mock.calls.length).toBeLessThanOrEqual(5);
    const told = report.mock.calls.length;
    restyled.soon();
    vi.advanceTimersByTime(600);
    expect(report.mock.calls.length).toBe(told + 1);
  });

  it('reports when a linked stylesheet has loaded', () => {
    const { report, restyled } = made();
    restyled.follow(document);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    document.body.append(link);
    link.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(200);
    expect(report).toHaveBeenCalledOnce();
  });
});
