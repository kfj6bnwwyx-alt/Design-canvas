import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProbeAsk } from '../shared/classProbe.ts';
import { classAnswers, fitsProp, heard } from './classAnswers.ts';

afterEach(() => vi.useRealTimers());

const ask = (cls: string, prop: ProbeAsk['prop']): ProbeAsk => ({ cls, prop });
const msg = (answers: Array<{ cls: string; value: string | null }>, viewport = 1280) => ({
  type: 'classes-probed' as const,
  requestId: 'c1',
  viewport,
  answers,
});

describe('fitsProp', () => {
  it('takes a length for a length property and a colour for a colour property', () => {
    expect(fitsProp('padding-top', '12px')).toBe(true);
    expect(fitsProp('font-size', '17.5px')).toBe(true);
    expect(fitsProp('border-top-left-radius', '0px')).toBe(true);
    expect(fitsProp('color', 'rgb(1, 2, 3)')).toBe(true);
    expect(fitsProp('background-color', 'rgba(1, 2, 3, 0.5)')).toBe(true);
  });

  it('refuses anything else, however a page words it', () => {
    for (const v of ['1rem', 'calc(1px)', '12', 'url(x)', '10px; color: red', '99999px', '-99999px', '', 'auto'])
      expect(fitsProp('padding-top', v), v).toBe(false);
    for (const v of ['12px', 'banana', 'url(javascript:x)', '#zzz', '']) expect(fitsProp('color', v), v).toBe(false);
  });
});

describe('heard', () => {
  const asked = [ask('p-3', 'padding-top'), ask('text-brand', 'color'), ask('bg-noise', 'background-color')];

  it('keeps what was asked and fits, and lists what did nothing', () => {
    const got = heard(
      asked,
      msg([
        { cls: 'p-3', value: '20px' },
        { cls: 'text-brand', value: 'rgb(9, 8, 7)' },
        { cls: 'bg-noise', value: null },
      ]),
    );
    expect([...(got?.values ?? [])]).toEqual([
      ['p-3', '20px'],
      ['text-brand', 'rgb(9, 8, 7)'],
    ]);
    expect(got?.nothing).toEqual(['bg-noise']);
    expect(got?.viewport).toBe(1280);
  });

  it('ignores a class that was not asked, a repeat, and a value the property cannot have', () => {
    const got = heard(
      asked,
      msg([
        { cls: 'p-9', value: '5px' },
        { cls: 'p-3', value: '1px' },
        { cls: 'p-3', value: '2px' },
        { cls: 'text-brand', value: 'not a colour' },
      ]),
    );
    expect([...(got?.values ?? [])]).toEqual([['p-3', '1px']]);
    expect(got?.nothing).toEqual(['text-brand']);
  });

  it('is nothing for a window that is no width, or too many answers', () => {
    expect(heard(asked, msg([], Number.NaN))).toBeNull();
    expect(heard(asked, msg([], -1))).toBeNull();
    expect(heard(asked, msg(Array.from({ length: 25 }, () => ({ cls: 'p-3', value: '1px' }))))).toBeNull();
  });
});

describe('classAnswers', () => {
  const asked = [ask('p-3', 'padding-top')];
  const request = () => {
    let id = '';
    const answer = classAnswers.ask('a', asked, (requestId) => {
      id = requestId;
    });
    return { answer, id: () => id };
  };

  it('takes the answer of the screen that was asked', async () => {
    const { answer, id } = request();
    classAnswers.answered('a', { ...msg([{ cls: 'p-3', value: '20px' }]), requestId: id() });
    expect((await answer)?.values.get('p-3')).toBe('20px');
  });

  it('takes nothing from another screen, and only once', async () => {
    vi.useFakeTimers();
    const { answer, id } = request();
    classAnswers.answered('b', { ...msg([{ cls: 'p-3', value: '1px' }]), requestId: id() });
    classAnswers.answered('a', { ...msg([{ cls: 'p-3', value: '2px' }]), requestId: id() });
    classAnswers.answered('a', { ...msg([{ cls: 'p-3', value: '3px' }]), requestId: id() });
    expect((await answer)?.values.get('p-3')).toBe('2px');
  });

  it('is null for a screen that says nothing in time', async () => {
    vi.useFakeTimers();
    const answer = classAnswers.ask('a', asked, () => {}, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await answer).toBeNull();
  });
});
