import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectCss } from './css.ts';

/** What Bootstrap 5.3's Sass compiles to, for the few classes these tests read, with the project's values in it. */
const compiled = ({ primary = '#0d6efd', rgb = '13,110,253', p3 = '1rem', extra = '' } = {}) =>
  `@charset "UTF-8";:root,[data-bs-theme=light]{--bs-primary:${primary};--bs-primary-rgb:${rgb};--bs-border-radius:.375rem;--bs-border-radius-lg:.7rem}
[data-bs-theme=dark]{--bs-primary-rgb:1,2,3}
.p-0{padding:0!important}.p-1{padding:.25rem!important}.p-2{padding:.5rem!important}.p-3{padding:${p3}!important}.p-4{padding:1.5rem!important}.p-5{padding:3rem!important}
.fs-1{font-size:calc(1.4rem + 1.8vw)!important}.fs-6{font-size:1rem!important}
.rounded-3{border-radius:var(--bs-border-radius-lg)!important}
.text-primary{--bs-text-opacity:1;color:rgba(var(--bs-primary-rgb),var(--bs-text-opacity))!important}
@media (min-width:768px){.p-md-3{padding:9rem!important}.p-3{padding:7rem!important}}
@media (min-width:1200px){.fs-1{font-size:2.75rem!important}}
@media print{.p-3{padding:0!important}}${extra}`;

const BLUE = { primary: '#0a58ca', rgb: '10.0988142292,88.1,202.4' };
const DARKENED = '$primary: darken(#0d6efd, 10%);';

describe('Bootstrap values taken from the compiled CSS', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'compiled-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = async (name: string, text: string, ago = 0) => {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
    const at = new Date(Date.now() - ago * 1000);
    await fs.utimes(file, at, at);
  };
  const detect = () => detectCss(dir, { bootstrap: '^5.3.0' });

  it('reads a darken() colour with no live screen, and says where from', async () => {
    await put('src/theme.scss', DARKENED);
    await put('dist/assets/index-a1b2.css', compiled(BLUE));
    const found = await detect();
    expect(found.bootstrap).toEqual({ colors: { primary: '#0a58ca' } });
    expect(found.note).toContain("can't read $primary");
    expect(found.note).toContain('takes text-primary from the compiled CSS (dist/assets/index-a1b2.css)');
    expect(found.note).not.toContain('live page');
  });

  it('reads spacers, sizes at full width and corners', async () => {
    await put(
      'src/theme.scss',
      '$spacers: map-merge($spacers, (3: round(1.3rem)));\n$h1-font-size: clamp(1rem, 2vw, 3rem);\n$border-radius-lg: max(1px, 2px);',
    );
    await put('public/css/site.css', compiled({ p3: '22px' }));
    expect((await detect()).bootstrap).toEqual({
      spacers: [0, 4, 8, 22, 24, 48],
      fontSizes: [44, 32, 28, 24, 20, 16],
      radii: { lg: 11.2 },
    });
  });

  it('lets what the Sass says win', async () => {
    await put('src/theme.scss', `${DARKENED}\n$danger: #aa0000;`);
    await put('dist/site.css', compiled({ ...BLUE, extra: ':root{--bs-danger-rgb:1,1,1}' }));
    expect((await detect()).bootstrap?.colors).toEqual({ primary: '#0a58ca', danger: '#aa0000' });
  });

  it('leaves to the live page a value that is Bootstrap’s own, or that two sheets disagree on', async () => {
    await put('src/theme.scss', DARKENED);
    await put('public/bootstrap.css', compiled());
    expect((await detect()).bootstrap).toEqual({ unread: { colors: ['primary'] } });
    await put('dist/a.css', compiled(BLUE));
    expect((await detect()).bootstrap).toEqual({ colors: { primary: '#0a58ca' } });
    await put('dist/b.css', compiled({ primary: '#111', rgb: '17,17,17' }));
    expect((await detect()).bootstrap).toEqual({ unread: { colors: ['primary'] } });
  });

  it('leaves a sheet older than the Sass, one not compiled from Bootstrap, and one linked from outside', async () => {
    await put('src/theme.scss', DARKENED);
    await put('dist/old.css', compiled(BLUE), 3600);
    await put('dist/hand.css', '.text-primary { color: #0a58ca } .p-3 { padding: 22px }');
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'outside-'));
    await fs.writeFile(path.join(outside, 'x.css'), compiled(BLUE));
    await fs.symlink(outside, path.join(dir, 'build'));
    await fs.symlink(path.join(outside, 'x.css'), path.join(dir, 'dist/x.css'));
    expect((await detect()).bootstrap).toEqual({ unread: { colors: ['primary'] } });
    await fs.rm(outside, { recursive: true });
  });

  it('names the custom colours of a $theme-colors the Sass reader could not read at all', async () => {
    await put('src/theme.scss', '$theme-colors: my-colors();');
    const extra =
      ':root{--bs-brand:#808;--bs-brand-rgb:136,0,136;--bs-body-color-rgb:3,3,3}.text-brand{color:rgba(var(--bs-brand-rgb),1)!important}';
    await put('dist/site.css', compiled({ extra }));
    expect((await detect()).bootstrap?.colors).toEqual({ brand: '#880088' });
  });
});

describe('a Bootstrap project with a customised build and no Sass', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'build-only-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));
  const put = async (name: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), text);
  };
  const detect = () => detectCss(dir, { bootstrap: '^5.3.0' });

  it('takes what differs from Bootstrap and says where from', async () => {
    await put('public/css/site.css', compiled({ ...BLUE, p3: '22px' }));
    const found = await detect();
    expect(found.bootstrap).toMatchObject({
      spacers: [0, 4, 8, 22, 24, 48],
      fontSizes: [44, 32, 28, 24, 20, 16],
      radii: { lg: 11.2 },
      colors: { primary: '#0a58ca' },
    });
    // What the build didn't settle (Bootstrap's own, or no rule) is asked of the page; what it did isn't.
    expect(found.bootstrap?.unread?.spacers).toBeUndefined();
    expect(found.bootstrap?.unread?.fontSizes).toEqual([2, 3, 4, 5, 6]);
    expect(found.bootstrap?.unread?.radii).not.toContain('lg');
    expect(found.bootstrap?.unread?.colors).not.toContain('primary');
    expect(found.note).toContain('there is no Sass');
    expect(found.note).toContain('from the compiled CSS (public/css/site.css)');
    expect(found.note).toContain('p-*');
  });

  it('takes nothing from an unmodified build, or one that another sheet disagrees with', async () => {
    const stock = compiled().replace('.7rem', '.5rem').replace('2.75rem', '2.5rem');
    await put('dist/a.css', stock);
    expect((await detect()).bootstrap).toEqual({ unread: expect.objectContaining({ whole: true }) });
    await put('dist/a.css', compiled(BLUE));
    await put('public/b.css', compiled({ primary: '#aa0000', rgb: '170,0,0' }));
    expect((await detect()).bootstrap?.colors).toBeUndefined();
  });

  it('never follows a link out of the project', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'outside-'));
    await fs.writeFile(path.join(outside, 'x.css'), compiled(BLUE));
    await fs.symlink(outside, path.join(dir, 'dist'));
    expect((await detect()).bootstrap).toEqual({ unread: expect.objectContaining({ whole: true }) });
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('asks the live page for every value where there is no Sass and no build, as with CSS kept in memory', async () => {
    const found = await detect();
    expect(found.bootstrap).toEqual({
      unread: {
        whole: true,
        spacers: true,
        fontSizes: [1, 2, 3, 4, 5, 6],
        radii: ['sm', 'base', 'lg', 'xl', 'xxl', 'pill'],
        colors: ['primary', 'secondary', 'success', 'danger', 'warning', 'info', 'light', 'dark', 'white', 'black'],
      },
    });
    expect(found.note).toContain('the canvas asks the live page');
  });

  it('asks for every value too where the Sass there is sets none of them', async () => {
    await put('src/app.scss', '.card { padding: 1px; }');
    expect((await detect()).bootstrap?.unread).toMatchObject({ whole: true, spacers: true });
  });
});
