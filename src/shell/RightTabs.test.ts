import { describe, expect, it } from 'vitest';
import { tabBeside } from './RightTabs.tsx';

describe('tabBeside', () => {
  it('goes along the tabs and round the ends', () => {
    expect(tabBeside('board', 'ArrowRight')).toBe('layers');
    expect(tabBeside('layers', 'ArrowRight')).toBe('controls');
    expect(tabBeside('controls', 'ArrowRight')).toBe('comments');
    expect(tabBeside('comments', 'ArrowRight')).toBe('board');
    expect(tabBeside('board', 'ArrowLeft')).toBe('comments');
  });

  it('is nothing for another key, or from no tab', () => {
    expect(tabBeside('board', 'ArrowDown')).toBeNull();
    expect(tabBeside(undefined, 'ArrowRight')).toBeNull();
  });
});
