import { describe, expect, it } from 'vitest';
import type { ProjectContext } from './context.ts';
import type { Edit } from './edit.ts';
import { generatedWarning, isBuildFolder } from './looksGenerated.ts';

const ctx = {
  generated: { folders: {}, files: { 'css/theme.css': 'looks made from css/theme.scss, beside it' } },
  tokenFiles: { '--brand': ['css/theme.css'] },
  components: [{ name: 'CardHeader', file: 'dist/CardHeader.js' }],
} as unknown as ProjectContext;
const element = (classes: string, source: string | null = null) =>
  ({ element: { classes, source }, changes: [] }) as unknown as Edit;

describe('generatedWarning', () => {
  it('names a token’s file, a component’s and a source file that looks generated', () => {
    const token = { token: { name: '--brand' }, changes: [] } as unknown as Edit;
    expect(generatedWarning(token, ctx)).toContain('css/theme.css (looks made from css/theme.scss, beside it)');
    expect(generatedWarning(element('card-header'), ctx)).toContain('dist/CardHeader.js (in dist');
    expect(generatedWarning(element('x', 'out/a.html:3:1'), ctx)).toContain('out/a.html (in out');
  });

  it('says when the project folder itself is a build folder', () => {
    const own = { ...ctx, generated: { folders: {}, files: {}, projectFolder: 'dist' } } as ProjectContext;
    expect(generatedWarning(element('x'), own)).toContain('the project folder itself (dist');
  });

  it('says nothing otherwise', () => {
    expect(generatedWarning(element('title', 'src/App.tsx:1:1'), ctx)).toBeNull();
    expect(generatedWarning(element('card-header'), null)).toBeNull();
  });
});

describe('isBuildFolder', () => {
  it.each([
    ...[
      'dist',
      'web/build',
      '_site',
      '.next',
      '.astro',
      '.svelte-kit',
      '.output',
      '.vercel',
      '.netlify',
      'public/build',
    ],
    ...['dist-next', 'app/dist-share', 'build-prod', 'web/out-tsc', 'packages/ui/build-esm'],
  ])('takes %s for one', (folder) => expect(isBuildFolder(folder)).toBe(true));

  it.each([
    ...['src', 'distance', 'dist-', 'rebuild', 'outline', 'my-dist', 'dist/x'],
    // Pages, components and packages may be named with the same words.
    ...['src/app/out-of-stock', 'pages/build-your-own', 'packages/build-tools', 'apps/out-door'],
  ])('leaves %s alone', (folder) => expect(isBuildFolder(folder)).toBe(false));
});
