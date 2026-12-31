// @vitest-environment happy-dom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ctx } from '../model/editFixtures.ts';
import { recordToken } from '../model/tokenEdits.ts';
import { NO_SCREEN_TO_CHECK } from '../model/tokenVerify.ts';
import { EditRow } from './EditRow.tsx';
import { render } from './testRender.ts';

const [tracked] = recordToken(
  [],
  { name: '--brand', from: 'var(--blue-500)', computed: '#3b82f6', to: '#ff0000', declaredIn: ['tokens.css'] },
  ctx(),
);

function row(uncheckable: string | null = null, shown = tracked) {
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
        tracked: shown,
        selected: false,
        sent: undefined,
        stale: false,
        now: 0,
        held: false,
        variant: undefined,
        detached: false,
        reanchor: { find: async () => [], pick: () => {}, onCandidates: () => {} },
        uncheckable,
        scaleName: 'Tailwind',
        ...on,
      }),
    ),
  );
  return { host: view.host, on };
}

describe('the edits list for a token edit', () => {
  it('names the token once, with what it went from and to under the name', () => {
    const { host } = row();
    expect(host.textContent?.match(/--brand/g)).toHaveLength(1);
    expect(host.querySelector('.prop')).toBeNull();
    expect(host.querySelector('.vals')?.textContent).toBe('var(--blue-500) #ff0000');
  });

  it('says where the token is declared, and has no element to go to', () => {
    const { host, on } = row();
    const target = host.querySelector('.edit-target') as HTMLButtonElement;
    expect(target.title).toBe('Declared in tokens.css');
    target.click();
    expect(on.onSelect).not.toHaveBeenCalled();
  });

  it('names a theme’s declaration of the token by the theme, so it is no second copy of the base one', () => {
    const [themed] = recordToken([], { name: '--brand', selector: '.dark', from: '#58a6ff', to: '#ff0000' }, ctx());
    const { host } = row(null, themed);
    expect(host.querySelector('.edit-name')?.textContent).toBe('--brand in .dark');
    expect((host.querySelector('.edit-target') as HTMLButtonElement).title).toBe('The declaration under .dark');
  });

  it('says why it waits only when told no screen can check it', () => {
    expect(row().host.querySelector('.edit-unchecked')).toBeNull();
    expect(row(NO_SCREEN_TO_CHECK).host.querySelector('.edit-unchecked')?.textContent).toMatch(/can’t be checked/);
  });
});
