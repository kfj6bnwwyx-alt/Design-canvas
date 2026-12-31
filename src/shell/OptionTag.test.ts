// @vitest-environment happy-dom
import { createElement } from 'react';
import { expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { readFrame } from '../model/boardParse.ts';
import { OptionTag } from './OptionTag.tsx';
import { render } from './testRender.ts';

const saved = {
  id: 'f_1',
  path: '/__canvas-draft/roomy',
  device: 'Mobile',
  x: 0,
  y: 0,
  optionOf: 'f_0',
  adds: ['icon', 7],
  component: { id: 'src/B.tsx#B', name: 'B', file: 'x' },
};
const said = (frame: FrameModel) => render(createElement(OptionTag, { frame })).host.textContent;

it('says on an option’s name what it adds, before it is picked and after a reload', () => {
  const frame = readFrame(saved) as FrameModel;
  expect(frame).toMatchObject({ adds: ['icon'], component: { id: 'src/B.tsx#B', name: 'B' } });
  expect(said(frame)).toBe('Adds a prop: icon');
  expect(said({ ...frame, adds: undefined })).toBe('Option');
});
