// @vitest-environment happy-dom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ctx } from '../model/editFixtures.ts';
import { recordToken } from '../model/tokenEdits.ts';
import { EditRow } from './EditRow.tsx';
import { render } from './testRender.ts';

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

function row(declaredIn?: string[]) {
  const [tracked] = recordToken(
    [],
    { name: '--clay', from: '', to: 'oklch(0.72 0.11 75)', added: true, declaredIn },
    ctx(),
  );
  const props = { tracked, reanchor: {}, direct: null, now: 0, scaleName: 'CSS', onSelect: vi.fn() };
  const view = render(createElement(EditRow, props as never));
  views.push(view);
  return view.host;
}

describe('the row of an edit that adds a token', () => {
  it('says the new value with nothing it went from', () => {
    const vals = row(['src/app.css']).querySelector('.vals');
    expect(vals?.textContent).toBe('New: oklch(0.72 0.11 75)');
    expect(vals?.querySelector('.from')).toBeNull();
  });

  it('says where it is to be added', () => {
    const title = (host: Element) => host.querySelector('.edit-target')?.getAttribute('title');
    expect(title(row(['src/app.css']))).toBe('Suggested: src/app.css');
    expect(title(row())).toBe('To add to the project');
  });
});
