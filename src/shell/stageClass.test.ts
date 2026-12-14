import { describe, expect, it } from 'vitest';
import { stageClass } from './stageClass.ts';

describe('stageClass', () => {
  it('is plain with nothing going on', () => {
    expect(stageClass(false, false, 'inspect')).toBe('stage');
  });

  it('says panning is ready and under way', () => {
    expect(stageClass(true, false, 'hand')).toBe('stage can-pan');
    expect(stageClass(true, true, 'hand')).toBe('stage can-pan is-panning');
  });

  it('names the tools that change what a press does, and no others', () => {
    expect(stageClass(false, false, 'comment')).toBe('stage is-commenting');
    expect(stageClass(false, false, 'interact')).toBe('stage is-interacting');
    expect(stageClass(false, false, 'connect')).toBe('stage is-connecting');
  });
});
