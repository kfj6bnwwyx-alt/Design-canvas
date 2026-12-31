// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { missingFonts, tellMissingFonts } from './missingFonts.ts';

type Face = Pick<FontFace, 'family' | 'weight' | 'style' | 'status'>;
const face = (family: string, weight: string, status: FontFaceLoadStatus, style = 'normal'): Face => ({
  family,
  weight,
  style,
  status,
});
const drawn = (css: string) => {
  document.body.innerHTML = `<div><p style="${css}">Save</p></div>`;
  return document.querySelector('p') as Element;
};
beforeEach(() => {
  document.body.innerHTML = '';
});

it('names the face an element’s words are to be in that didn’t load', () => {
  const faces = [face('"Inter"', '400', 'loaded'), face('"Inter"', '700', 'error')];
  const bold = drawn('font-family: Inter, serif; font-weight: 700');
  expect(missingFonts([bold], faces)).toEqual(['Inter 700']);
  expect(missingFonts([bold], [faces[0], face('Inter', '700', 'loading')])).toEqual(['Inter 700']);
  expect(missingFonts([bold], [faces[0], face('Inter', '100 900', 'error')])).toEqual(['Inter 700']);
  expect(missingFonts([drawn('font-family: Inter; font-weight: 400')], faces)).toEqual([]);
  expect(missingFonts([drawn('font-family: Lora; font-weight: 700')], faces)).toEqual([]);
  // Another weight of it would stand in, were it there.
  expect(missingFonts([drawn('font-family: Inter; font-weight: 600')], [faces[1]])).toEqual(['Inter 600']);
  expect(missingFonts([bold], [face('Inter', '700', 'loaded'), face('Inter', '700', 'error', 'italic')])).toEqual([]);
  // A face in several files, of which one is of letters that aren't in it.
  expect(missingFonts([bold], [face('Inter', '700', 'loaded'), face('Inter', '700', 'unloaded')])).toEqual([]);
});

it('says so of a draft alone, again as it changes, and nothing of one that has them all', () => {
  const heard = new Map<string, () => void>();
  const faces: Face[] = [face('Inter', '700', 'loaded')];
  const fonts = Object.assign(faces, { addEventListener: (type: string, on: () => void) => void heard.set(type, on) });
  const send = vi.fn<(msg: InspectorMessage) => void>();
  drawn('font-family: Inter; font-weight: 700');
  tellMissingFonts(send, '/orders', fonts as never);
  expect(heard.size).toBe(0);
  tellMissingFonts(send, '/__canvas-draft/roomy', fonts as never);
  heard.get('loadingdone')?.();
  expect(send).not.toHaveBeenCalled();
  faces[0] = face('Inter', '700', 'error');
  heard.get('loadingerror')?.();
  heard.get('loadingdone')?.();
  expect(send.mock.calls).toEqual([[{ type: 'fonts-missing', fonts: ['Inter 700'] }]]);
});
