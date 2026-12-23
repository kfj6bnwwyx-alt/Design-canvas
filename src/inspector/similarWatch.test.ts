// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { watchShadowChanges } from './similarWatch.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.body.innerHTML = '';
});

const rooted = () => {
  const host = document.createElement('div');
  host.attachShadow({ mode: 'open' }).innerHTML = '<b></b>';
  return host;
};

describe('watchShadowChanges', () => {
  it('hears a change in a root that was there, and not one in the document', async () => {
    const host = rooted();
    document.body.append(host);
    const changed = vi.fn();
    const stop = watchShadowChanges(changed);
    document.body.append(document.createElement('p'));
    await settled();
    expect(changed).not.toHaveBeenCalled();
    host.shadowRoot?.append(document.createElement('b'));
    await settled();
    expect(changed).toHaveBeenCalledOnce();
    stop();
  });

  it('follows a root in what the page adds, and nothing once stopped', async () => {
    const changed = vi.fn();
    const stop = watchShadowChanges(changed);
    const host = rooted();
    document.body.append(host);
    await settled();
    host.shadowRoot?.querySelector('b')?.setAttribute('class', 'on');
    await settled();
    expect(changed).toHaveBeenCalledOnce();
    stop();
    host.shadowRoot?.append(document.createElement('b'));
    await settled();
    expect(changed).toHaveBeenCalledOnce();
  });
});
