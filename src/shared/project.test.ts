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
  it('adds the major version where one was found', () => {
    const v = (version: string) => ({ version, installed: true });
    const react = { ...UNKNOWN_PROJECT, framework: 'react', css: 'bootstrap' } as const;
    expect(projectLabel({ ...react, versions: { react: v('18.3.1'), bootstrap: v('5.3.2') } })).toBe(
      'React 18 · Bootstrap 5',
    );
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'angular', versions: { angular: v('20.1.0') } })).toBe(
      'Angular 20',
    );
  });
  it('is empty when nothing was detected', () => {
    expect(projectLabel(UNKNOWN_PROJECT)).toBe('');
    expect(projectLabel({ ...UNKNOWN_PROJECT, framework: 'html' })).toBe('');
  });
});
