// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replyWhenStyled } from './readWhenStyled.ts';

const setState = (state: DocumentReadyState) => {
  Object.defineProperty(document, 'readyState', { value: state, configurable: true });
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'readyState');
});

describe('replyWhenStyled', () => {
  it('answers at once with what the page has', () => {
    setState('loading');
    const reply = vi.fn();
    replyWhenStyled(document, () => ['--brand'], reply);
    expect(reply).toHaveBeenCalledExactlyOnceWith(['--brand']);
  });

  it('answers at once, empty, from a page that has finished loading', () => {
    setState('complete');
    const reply = vi.fn();
    replyWhenStyled(document, () => [], reply);
    expect(reply).toHaveBeenCalledExactlyOnceWith([]);
  });

  // A dev server's styles come in with the page's scripts (Vite puts a `<style>` in from a module), after the
  // inspector has started: asked while the page is still loading, an empty read is the page not yet styled.
  it('waits for the page to finish loading when it has no tokens yet, then reads again', () => {
    setState('loading');
    let tokens: string[] = [];
    const reply = vi.fn();
    replyWhenStyled(document, () => tokens, reply);
    expect(reply).not.toHaveBeenCalled();

    tokens = ['--color-brand'];
    setState('interactive');
    document.dispatchEvent(new Event('readystatechange'));
    expect(reply).not.toHaveBeenCalled();
    setState('complete');
    document.dispatchEvent(new Event('readystatechange'));
    expect(reply).toHaveBeenCalledExactlyOnceWith(['--color-brand']);
    vi.advanceTimersByTime(5000);
    expect(reply).toHaveBeenCalledOnce();
  });

  it('does not keep the shell waiting past its limit when the page never finishes loading', () => {
    setState('loading');
    const reply = vi.fn();
    replyWhenStyled(document, () => [], reply);
    vi.advanceTimersByTime(900);
    expect(reply).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(reply).toHaveBeenCalledExactlyOnceWith([]);
  });
});
