import { describe, expect, it } from 'vitest';
import type { ProbeAsk } from '../shared/classProbe.ts';
import { classAnswers } from './classAnswers.ts';
import { askBootstrap, askColors, type SendProbe, sessionOf } from './probeSession.ts';

/** A screen that answers every question from `page`: what each class comes to, and its window's width. */
function screenSaying(page: Record<string, string | null>, viewport = 1280) {
  const questions: ProbeAsk[][] = [];
  const send: SendProbe = (frameId, requestId, asks) => {
    questions.push(asks);
    queueMicrotask(() =>
      classAnswers.answered(frameId, {
        type: 'classes-probed',
        requestId,
        viewport,
        answers: asks.map((a) => ({ cls: a.cls, value: page[a.cls] ?? null })),
      }),
    );
  };
  return { send, questions };
}

const silent: SendProbe = () => {};

let n = 0;
const fresh = () => sessionOf(`project-${++n}`);

describe('askBootstrap', () => {
  it('asks the page for what the Sass could not be read for, and keeps what it says', async () => {
    const session = fresh();
    const screen = screenSaying({ 'p-1': '5px', 'p-3': '20px', 'text-brand': 'rgb(123, 44, 191)' });
    const done = await askBootstrap(session, { spacers: true, colors: ['brand'] }, 'a', screen.send);
    expect(done).toBe(true);
    expect(session.probed.spacers).toEqual([0, 5, 8, 20, 24, 48]);
    expect(session.probed.colors).toEqual({ brand: '#7b2cbf' });
    expect(session.found).toEqual(['p-1', 'p-3', 'text-brand']);
    expect(session.missed).toEqual(['p-2', 'p-4', 'p-5']);
    expect(screen.questions).toHaveLength(1);
  });

  it('asks once: the answer is remembered for the session', async () => {
    const session = fresh();
    const screen = screenSaying({ 'text-brand': 'rgb(1, 2, 3)' });
    await askBootstrap(session, { colors: ['brand'] }, 'a', screen.send);
    expect(await askBootstrap(session, { colors: ['brand'] }, 'a', screen.send)).toBe(false);
    expect(screen.questions).toHaveLength(1);
  });

  it('asks nothing for a project with nothing unread, and is not done when the screen is silent', async () => {
    const screen = screenSaying({});
    expect(await askBootstrap(fresh(), {}, 'a', screen.send)).toBe(false);
    expect(screen.questions).toHaveLength(0);
    const session = fresh();
    expect(await askBootstrap(session, { colors: ['brand'] }, 'a', silent)).toBe(false);
    expect(session.bootstrapDone).toBe(false);
  }, 5000);

  it('splits a long list into questions of at most the cap', async () => {
    const colors = Array.from({ length: 24 }, (_, i) => `c${i}`);
    const screen = screenSaying({});
    await askBootstrap(
      fresh(),
      { spacers: true, fontSizes: [1, 2, 3, 4, 5, 6], radii: ['sm', 'base'], colors },
      'a',
      screen.send,
    );
    expect(screen.questions.map((q) => q.length)).toEqual([24, 13]);
  });
});

describe('askColors', () => {
  const asks: ProbeAsk[] = [
    { cls: 'bg-noise', prop: 'background-color' },
    { cls: 'bg-sand', prop: 'background-color' },
    { cls: 'text-hero', prop: 'color' },
  ];

  it('says which names set a colour on the page', async () => {
    const session = fresh();
    const screen = screenSaying({ 'bg-sand': 'rgb(200, 190, 170)' });
    expect(await askColors(session, asks, 'a', screen.send)).toBe(true);
    expect([...session.colors]).toEqual([
      ['bg-noise', false],
      ['bg-sand', true],
      ['text-hero', false],
    ]);
  });

  it('does not take a clear colour for one', async () => {
    const session = fresh();
    await askColors(session, [asks[0]], 'a', screenSaying({ 'bg-noise': 'rgba(0, 0, 0, 0)' }).send);
    expect(session.colors.get('bg-noise')).toBe(false);
  });

  it('asks about a name once, whatever the selection that brought it up', async () => {
    const session = fresh();
    const screen = screenSaying({});
    await askColors(session, asks, 'a', screen.send);
    expect(await askColors(session, asks, 'a', screen.send)).toBe(false);
    await askColors(session, [...asks, { cls: 'bg-new', prop: 'background-color' }], 'a', screen.send);
    expect(screen.questions.map((q) => q.map((a) => a.cls))).toEqual([
      ['bg-noise', 'bg-sand', 'text-hero'],
      ['bg-new'],
    ]);
  });

  it('learns nothing from a screen that says nothing, so it can be asked again', async () => {
    const session = fresh();
    expect(await askColors(session, asks, 'a', silent)).toBe(false);
    expect(session.colors.size).toBe(0);
  }, 5000);
});
