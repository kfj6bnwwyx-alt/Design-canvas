import { describe, expect, it } from 'vitest';
import { scriptText } from './scriptText.ts';

describe('scriptText', () => {
  it('shows what the scripts it calls run, and their pre and post steps, however they are called', () => {
    const scripts = {
      dev: 'npm run db && pnpm api && yarn run --silent web',
      db: 'pnpm run -s seed',
      predb: 'node wipe.js',
      seed: 'node seed.js',
      api: 'node api.js',
      web: 'vite',
    };
    expect(scriptText(scripts, 'dev')).toBe(
      'npm run db && pnpm api && yarn run --silent web; db runs: node wipe.js && pnpm run -s seed; ' +
        'api runs: node api.js; web runs: vite; seed runs: node seed.js',
    );
  });

  it('reads npm start as the start script, and leaves what is not a script of this package alone', () => {
    const scripts = {
      dev: 'npm start; pnpm install; yarn tsc; npm run missing; npm --prefix api run web; pnpm --filter x web',
      start: 'node s.js',
      install: 'node i.js',
      web: 'vite',
    };
    expect(scriptText(scripts, 'dev')).toBe(`${scripts.dev}; start runs: node s.js`);
  });

  it('shows each once, in a circle too, and stops after three calls deep', () => {
    expect(scriptText({ a: 'npm run b', b: 'npm run a && npm run b' }, 'a')).toBe(
      'npm run b; b runs: npm run a && npm run b',
    );
    const chain = { a: 'npm run b', b: 'npm run c', c: 'npm run d', d: 'npm run e', e: 'rm -rf build' };
    expect(scriptText(chain, 'a')).toBe(
      'npm run b; b runs: npm run c; c runs: npm run d; d runs: npm run e; it calls further scripts, not shown',
    );
  });

  it('keeps the script offered when what it calls is too long to show, and says so', () => {
    const scripts = { dev: 'npm run big', big: `node ${'a'.repeat(2100)}` };
    expect(scriptText(scripts, 'dev')).toBe('npm run big; it calls further scripts, not shown');
    expect(scriptText(scripts, 'big')).toBeNull();
  });
});
