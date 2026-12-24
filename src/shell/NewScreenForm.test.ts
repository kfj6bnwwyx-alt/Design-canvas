// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NewScreenForm } from './NewScreenForm.tsx';
import { render } from './testRender.ts';

const form = (over: { noApp?: boolean; unavailable?: string | null }) => {
  const onDraft = vi.fn();
  const view = render(
    createElement(NewScreenForm, {
      frames: [],
      noApp: false,
      unavailable: null,
      onPage: vi.fn(),
      onDraft,
      ...over,
    }),
  );
  const button = (label: string) =>
    [...view.host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
  return { ...view, button, onDraft };
};

// The pages the project names are asked of the canvas: there is none here.
beforeAll(() => {
  vi.stubGlobal('fetch', async () => new Response('[]', { status: 404 }));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('NewScreenForm where Claude can’t run', () => {
  it('still offers a page, and as a draft says why and makes an empty one', () => {
    const { host, button, onDraft, unmount } = form({ unavailable: 'Claude is switched off on this canvas.' });
    expect(host.querySelector('input[aria-label="Page of the app"]')).not.toBeNull();
    act(() => button('draft it').click());
    expect(host.textContent).toContain('Claude is switched off on this canvas.');
    expect(host.querySelector('textarea')).toBeNull();
    act(() => button('Empty draft').click());
    expect(onDraft).toHaveBeenCalledExactlyOnceWith('', null);
    unmount();
  });

  it('with no app either, the draft is all there is', () => {
    const { host, button, unmount } = form({ noApp: true, unavailable: 'Claude is switched off on this canvas.' });
    expect(host.querySelector('input[aria-label="Page of the app"]')).toBeNull();
    expect(button('A page of the app')).toBeUndefined();
    expect(button('Empty draft').disabled).toBe(false);
    unmount();
  });
});
