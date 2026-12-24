import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject } from './detect.ts';

const made: string[] = [];

/** A throwaway project folder with the given files (path → contents). */
async function project(files: Record<string, string | object>): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-detect-'));
  made.push(dir);
  for (const [rel, body] of Object.entries(files)) {
    const file = path.join(dir, rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
}

afterEach(async () => {
  for (const dir of made.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

describe('detectProject', () => {
  it('reads the UI framework from package.json', async () => {
    const cases: [object, string][] = [
      [{ dependencies: { react: '^19.0.0' } }, 'react'],
      [{ dependencies: { next: '15.0.0', react: '19' } }, 'react'],
      [{ dependencies: { vue: '^3.4.0' } }, 'vue'],
      [{ dependencies: { '@angular/core': '^21.0.0' } }, 'angular'],
      [{ devDependencies: { '@sveltejs/kit': '^2.0.0', svelte: '^5' } }, 'svelte'],
      [{ dependencies: { lodash: '4' } }, 'html'],
    ];
    for (const [pkg, framework] of cases) {
      expect((await detectProject(await project({ 'package.json': pkg }))).framework).toBe(framework);
    }
  });

  it('says a package.json that does not parse could not be read, and where', async () => {
    const dir = await project({ 'package.json': '{\n  "dependencies": { "react": "^19.0.0", },\n}' });
    const info = await detectProject(dir);
    expect(info.notes[0]).toMatch(/^package\.json couldn't be read \(not valid JSON at line 2, column \d+\)/);
    expect(info.notes.join(' ')).not.toContain('No UI framework');
    expect(info.versions).toBeUndefined();
  });

  it('says a package.json that is not an object could not be read', async () => {
    const info = await detectProject(await project({ 'package.json': '[]' }));
    expect(info.notes[0]).toContain('it is not a JSON object');
  });

  it('reads the versions of React, Vue, Angular and Bootstrap, from node_modules first', async () => {
    const dir = await project({
      'package.json': { dependencies: { react: '^18.2.0', bootstrap: '~5.3.0' } },
      'node_modules/react/package.json': { version: '18.3.1' },
    });
    const info = await detectProject(dir);
    expect(info.versions).toEqual({
      react: { version: '18.3.1', installed: true },
      bootstrap: { version: '5.3.0', installed: false },
    });
    expect(info.notes).toContain("Versions: React 18.3.1 (installed), Bootstrap 5.3.0 (from package.json's range).");
  });

  it('finds package.json in a parent folder', async () => {
    const dir = await project({ 'package.json': { dependencies: { vue: '3' } }, 'src/app/x.txt': '' });
    const info = await detectProject(path.join(dir, 'src/app'));
    expect(info).toMatchObject({ root: dir, framework: 'vue' });
  });

  it('says so when there is no project to read', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-empty-'));
    made.push(dir);
    // mkdtemp lives under the OS temp folder, which has no package.json above it.
    const info = await detectProject(dir);
    expect(info).toMatchObject({ root: null, framework: 'unknown', css: 'none' });
  });

  it('reads Tailwind 4 from a folder with no package.json', async () => {
    const dir = await project({ 'site.css': '@import "tailwindcss";\n@theme { --color-brand: #123456; }' });
    const info = await detectProject(dir);
    expect(info).toMatchObject({ root: dir, framework: 'html', css: 'tailwind' });
    expect(info.tailwind).toMatchObject({ version: 4, colors: ['brand'] });
  });

  it('reads Tailwind 3 from directives or a config with no package.json', async () => {
    const byCss = await detectProject(await project({ 'a.css': '@tailwind base;\n@tailwind utilities;' }));
    expect(byCss.tailwind?.version).toBe(3);
    const byConfig = await detectProject(await project({ 'tailwind.config.js': 'module.exports = {}' }));
    expect(byConfig).toMatchObject({ css: 'tailwind', tailwind: { version: 3 } });
  });

  it('reads Bootstrap linked in the index page with no package.json', async () => {
    const html = '<link rel="stylesheet" href="https://cdn.example/bootstrap@5/dist/css/bootstrap.min.css">';
    const info = await detectProject(await project({ 'index.html': html }));
    expect(info).toMatchObject({ framework: 'html', css: 'bootstrap' });
  });

  it('leaves a folder with no package.json and no CSS framework unread', async () => {
    const info = await detectProject(await project({ 'index.html': '<p>hi</p>', 'a.css': 'p { color: red }' }));
    expect(info).toMatchObject({ root: null, framework: 'unknown', css: 'none' });
  });

  it('detects Tailwind 4 and reads its @theme from CSS', async () => {
    const dir = await project({
      'package.json': { dependencies: { react: '19' }, devDependencies: { tailwindcss: '^4.1.0' } },
      'src/index.css': `@import "tailwindcss";
        @theme {
          --spacing: 0.3rem;
          --text-sm: 13px;
          --text-sm--line-height: 1.4;
          --text-hero: 4rem;
          --breakpoint-md: 50rem;
          --radius-card: 12px;
          --color-brand: #f00;
        }`,
    });
    const info = await detectProject(dir);
    expect(info.css).toBe('tailwind');
    expect(info.tailwind).toEqual({
      version: 4,
      spacing: 4.8,
      text: { sm: 13, hero: 64 },
      radius: { card: 12 },
      colors: ['brand'],
      breakpoints: { md: 800 },
      paletteRead: true,
    });
    expect(info.notes.join(' ')).toContain('src/index.css');
  });

  it('prefers the installed Tailwind version over the declared range', async () => {
    const dir = await project({
      'package.json': { devDependencies: { tailwindcss: 'latest' } },
      'node_modules/tailwindcss/package.json': { version: '3.4.17' },
    });
    expect((await detectProject(dir)).tailwind?.version).toBe(3);
  });

  it('treats a tailwind.config with no package as Tailwind 3, and says when it has nothing written out to read', async () => {
    const dir = await project({ 'package.json': {}, 'tailwind.config.js': 'module.exports = {}' });
    const info = await detectProject(dir);
    expect(info.tailwind).toEqual({ version: 3, paletteRead: true });
    expect(info.notes.join(' ')).toMatch(/no values written out in tailwind\.config\.js/);
  });

  it('reads the theme of a Tailwind 3 config as text, without running it', async () => {
    const dir = await project({
      'package.json': { devDependencies: { tailwindcss: '^3.4.0' } },
      'tailwind.config.js': `throw new Error('ran');
        module.exports = { theme: { extend: { borderRadius: { card: '12px' }, colors: { primary: '#123456' } } } }`,
    });
    const info = await detectProject(dir);
    expect(info.tailwind).toEqual({ version: 3, radius: { card: 12 }, colors: ['primary'], paletteRead: true });
    expect(info.notes.join(' ')).toMatch(/theme from tailwind\.config\.js/);
  });

  it('does not read a Tailwind 3 config past its size limit', async () => {
    const dir = await project({
      'package.json': { devDependencies: { tailwindcss: '^3.4.0' } },
      'tailwind.config.js': `module.exports = { theme: { extend: { colors: { primary: '#000' } } } } // ${'x'.repeat(300 * 1024)}`,
    });
    expect((await detectProject(dir)).tailwind).toEqual({ version: 3 });
  });

  it('detects Bootstrap when there is no Tailwind', async () => {
    const dir = await project({ 'package.json': { dependencies: { bootstrap: '^5.3.0' } } });
    expect((await detectProject(dir)).css).toBe('bootstrap');
  });

  it('detects Bootstrap linked from a CDN in the index page of a project that has a package.json', async () => {
    const link =
      '<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/css/bootstrap.min.css" rel="stylesheet">';
    for (const page of ['index.html', 'src/index.html', 'public/index.html']) {
      const dir = await project({ 'package.json': { dependencies: { react: '^19.0.0' } }, [page]: link });
      expect(await detectProject(dir), page).toMatchObject({ framework: 'react', css: 'bootstrap' });
    }
  });

  it('reads the spacer and theme colours a Bootstrap project sets in its Sass, and says so', async () => {
    const dir = await project({
      'package.json': { dependencies: { bootstrap: '^5.3.0', sass: '^1.80.0' } },
      'src/theme.scss': '$primary: #7b2cbf;\n$spacer: 1.25rem;\n@import "bootstrap/scss/bootstrap";',
    });
    const info = await detectProject(dir);
    expect(info.bootstrap).toEqual({ spacers: [0, 5, 10, 20, 30, 60], colors: { primary: '#7b2cbf' } });
    expect(info.notes.join(' ')).toMatch(/Sass sets \$spacer, \$primary/);
    expect(info.notes.join(' ')).not.toMatch(/default spacing/);
  });

  it('says which Sass settings it could not read, and keeps the default scale for them', async () => {
    const dir = await project({
      'package.json': { dependencies: { bootstrap: '^5.3.0' } },
      'src/theme.scss': '$spacer: $base * 2;\n$h1-font-size: calc(2rem + 1vw);',
    });
    const info = await detectProject(dir);
    // Nothing of its own to use, but the live page can be asked for what it couldn't read.
    expect(info.bootstrap).toEqual({ unread: { spacers: true, fontSizes: [1] } });
    expect(info.notes.join(' ')).toMatch(/can't read \$spacer, \$h1-font-size.*default/);
    expect(info.notes.join(' ')).toMatch(/asks the live page/);
  });

  it('keeps the default scale, and says so, for a Bootstrap project that sets nothing', async () => {
    const dir = await project({
      'package.json': { dependencies: { bootstrap: '^5.3.0' } },
      'src/theme.scss': '@import "bootstrap/scss/bootstrap";',
    });
    const info = await detectProject(dir);
    // The defaults stand in, and the live page is asked for every value, since nothing in source says what changed.
    expect(info.bootstrap).toEqual({ unread: expect.objectContaining({ whole: true, spacers: true }) });
    expect(info.notes.join(' ')).toMatch(/asks the live page for them.*default/);
  });

  it('does not take a page that merely mentions bootstrap for Bootstrap', async () => {
    const dir = await project({
      'package.json': { dependencies: { react: '^19.0.0' } },
      'index.html': '<link rel="stylesheet" href="/src/bootstrap-theme.js"><p>bootstrap</p>',
    });
    expect((await detectProject(dir)).css).toBe('none');
  });

  it('skips node_modules and build output when looking for @theme', async () => {
    const dir = await project({
      'package.json': { devDependencies: { '@tailwindcss/vite': '^4.0.0' } },
      'node_modules/lib/theme.css': '@theme { --spacing: 10px; }',
      'dist/app.css': '@theme { --spacing: 10px; }',
    });
    const info = await detectProject(dir);
    expect(info.tailwind).toEqual({ version: 4 });
  });
});
