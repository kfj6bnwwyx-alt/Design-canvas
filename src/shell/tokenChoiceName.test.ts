// @vitest-environment happy-dom
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { ChoiceName } from './TokenMenu.tsx';
import { render } from './testRender.ts';

describe('a choice’s row', () => {
  it('says a token is not on this page in the row itself, before what it points at', () => {
    const view = render(createElement(ChoiceName, { name: '--link', pointsAt: '--brand', elsewhere: true }));
    expect(view.host.querySelector('.token-part')?.textContent).toBe('Not on this page · → --brand');
    view.unmount();
  });
});
