import { describe, expect, it } from 'vitest';
import { codexPlaces, devinPlaces } from './find.ts';

describe('where agents might be', () => {
  it('looks where the person said first', () => {
    expect(codexPlaces({ CANVAS_CODEX_BIN: '/x/codex' }, '/home/me')[0]).toBe('/x/codex');
    expect(devinPlaces({ CANVAS_DEVIN_BIN: '/x/devin' }, '/home/me')[0]).toBe('/x/devin');
  });

  it('then on the path, then where the desktop app or installer puts it', () => {
    expect(codexPlaces({}, '/home/me')).toEqual([
      'codex',
      '/Applications/Codex.app/Contents/Resources/codex',
      '/home/me/.codex/plugins/.plugin-appserver/codex',
    ]);
    expect(devinPlaces({}, '/home/me')).toEqual(['devin', '/home/me/.local/bin/devin']);
  });
});
