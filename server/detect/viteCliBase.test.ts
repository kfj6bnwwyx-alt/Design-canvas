import { describe, expect, it } from 'vitest';
import { cliBaseIn } from './viteCliBase.ts';

describe('cliBaseIn', () => {
  it('reads the base a script gives Vite', () => {
    expect(cliBaseIn('vite --base /shop/')).toBe('/shop/');
    expect(cliBaseIn('vite dev --port 3000 --base=/shop --host')).toBe('/shop');
    expect(cliBaseIn('cross-env A=1 vite --base "/my shop/"')).toBe('/my shop/');
    expect(cliBaseIn('node_modules/.bin/vite --base /shop/')).toBe('/shop/');
    expect(cliBaseIn('concurrently "node api.js --base /api" "vite --base /shop/"')).toBe('/shop/');
    expect(cliBaseIn('npm run dev:app; dev:app runs: vite --base /shop/')).toBe('/shop/');
  });

  it('is none where Vite is given none, or another command is', () => {
    expect(cliBaseIn('vite')).toBeUndefined();
    expect(cliBaseIn('astro dev --base /shop')).toBeUndefined();
    expect(cliBaseIn('vitest --base /shop && vite-node --base /shop')).toBeUndefined();
    expect(cliBaseIn('concurrently "vite" "node api.js --base /api"')).toBeUndefined();
    expect(cliBaseIn('vite build --base /shop/ && vite')).toBeUndefined();
  });

  it('can’t be told when the shell works it out, or two servers differ', () => {
    expect(cliBaseIn('vite --base $BASE')).toBeNull();
    expect(cliBaseIn('vite --base /a/ & vite --base /b/')).toBeNull();
    expect(cliBaseIn('vite & vite --base /b/')).toBeNull();
  });
});
