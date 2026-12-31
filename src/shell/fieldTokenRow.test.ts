// @vitest-environment happy-dom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ctx, el } from '../model/editFixtures.ts';
import { recordChange } from '../model/edits.ts';
import type { Change } from '../shared/edit.ts';
import { EditRow } from './EditRow.tsx';
import { render } from './testRender.ts';

function rowFor(change: Change) {
  const [tracked] = recordChange(
    [],
    el('a'),
    change.prop,
    { from: change.from, to: change.to },
    { from: change.from, to: change.to, token: change.token, fromToken: change.fromToken },
    ctx(),
  );
  const on = {
    onSelect: vi.fn(),
    direct: null,
    onApply: vi.fn(),
    onRemove: vi.fn(),
    onOpenThread: vi.fn(),
    onResend: vi.fn(),
    onWithdraw: vi.fn(),
  };
  const view = render(
    createElement(
      'ul',
      null,
      createElement(EditRow, {
        tracked,
        selected: false,
        sent: undefined,
        stale: false,
        now: 0,
        held: false,
        variant: undefined,
        detached: false,
        reanchor: { find: async () => [], pick: () => {}, onCandidates: () => {} },
        uncheckable: null,
        scaleName: 'Tailwind',
        ...on,
      }),
    ),
  );
  return view.host;
}

const base = { prop: 'background-color', from: '#feffee' };

describe('the edits list for a change that names tokens', () => {
  it('warns, in its own words, of a plain value over a token', () => {
    const host = rowFor({ ...base, to: '#ffffff', fromToken: '--surface' });
    expect(host.querySelector('.off-scale')?.textContent).toBe('Replaces the token --surface');
    expect(host.querySelector('li.is-off-scale')).not.toBeNull();
    // What it was is the token, not the value it came to, which is in the tooltip.
    expect(host.querySelector('.from')?.textContent).toBe('--surface');
    expect(host.querySelector('.from')?.getAttribute('title')).toBe('#feffee');
  });

  it('does not warn of a token for another, nor of a token over a plain value', () => {
    expect(
      rowFor({ ...base, to: 'var(--card)', token: '--card', fromToken: '--surface' }).querySelector('.off-scale'),
    ).toBeNull();
    expect(rowFor({ ...base, to: 'var(--card)', token: '--card' }).querySelector('.off-scale')).toBeNull();
    expect(rowFor({ ...base, to: '#ffffff' }).querySelector('.off-scale')).toBeNull();
  });

  it('shows the value as it was when no token was behind it', () => {
    const host = rowFor({ ...base, to: '#ffffff' });
    expect(host.querySelector('.from')?.textContent).toBe('#feffee');
    expect(host.querySelector('.from')?.getAttribute('title')).toBeNull();
  });

  it('names the token a value uses on the value', () => {
    expect(
      rowFor({ ...base, to: 'var(--card)', token: '--card' })
        .querySelector('.to')
        ?.getAttribute('title'),
    ).toBe('--card');
  });
});
