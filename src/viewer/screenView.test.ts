import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ScreenView } from './ScreenView.tsx';

const nothing = () => {};
const drawn = (nth: number | undefined) =>
  renderToStaticMarkup(
    createElement(ScreenView, {
      frame: { id: 'f_one', path: '/orders?status=', device: 'Laptop', x: 0, y: 0 },
      source: undefined,
      width: 1280,
      height: 800,
      nth,
      open: false,
      shield: null,
      notice: null,
      register: nothing,
      onShield: nothing,
      onFrameLoad: nothing,
      elements: null,
      picked: null,
      onWake: nothing,
      zoom: 1,
    }),
  );

it('shows over a screen its number among those that read alike', () => {
  expect(drawn(undefined)).toContain('>Laptop<');
  expect(drawn(2)).toContain('>Laptop (2)<');
});
