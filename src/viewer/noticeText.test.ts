import { describe, expect, it } from 'vitest';
import type { ScreenSource } from '../shared/published.ts';
import { noticeText } from './noticeText.ts';

const live = { kind: 'live', url: 'https://site.test/' } as unknown as ScreenSource;
const why = { screen: 'a', text: 'x', why: true };
const state = (more: object = {}) => ({ linked: false, bare: false, source: live, ...more });

describe('noticeText', () => {
  it('keeps a plain notice as it was', () => {
    expect(noticeText({ screen: 'a', text: 'Copied' }, state({ linked: true }))).toBe('Copied');
  });

  it('says still loading, then that there is no inspector once the page loaded without one', () => {
    expect(noticeText(why, state())).toMatch(/still loading/);
    expect(noticeText(why, state({ bare: true }))).toMatch(/inspector script/);
  });

  it('goes once the inspector has said hello', () => {
    expect(noticeText(why, state({ linked: true }))).toBeNull();
  });
});
