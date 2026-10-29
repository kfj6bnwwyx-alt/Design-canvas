import { describe, expect, it } from 'vitest';
import { projectLabel, UNKNOWN_PROJECT } from './project.ts';

describe('projectLabel', () => {
  it('names the framework and CSS framework that were found', () => {
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'react', css: 'tailwind', tailwind: { version: 4 } })).toBe(
      'React · Tailwind 4',
    );
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'vue', css: 'bootstrap' })).toBe('Vue · Bootstrap');
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'html', css: 'tailwind', tailwind: { version: 3 } })).toBe(
      'Tailwind 3',
    );
  });
  it('is empty when nothing was detected', () => {
    expect(projectLabel(UNKNOWN_PROJECT)).toBe('');
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'html' })).toBe('');
  });
});
