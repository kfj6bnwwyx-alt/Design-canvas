import { describe, expect, it } from 'vitest';
import { ctx } from '../model/editFixtures.ts';
import { EDITS_VERSION, parseSavedEdits } from '../model/savedEditsParse.ts';
import { recordToken } from '../model/tokenEdits.ts';
import { tokenStep } from './tokenRows.ts';

describe('a token edit in the project’s saved edits', () => {
  const list = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000', declaredIn: ['a.css'] }, ctx());

  it('survives the file, pending, whatever status it was saved with', () => {
    const json = JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: list }));
    json.edits[0].edit.status = 'verified';
    expect(parseSavedEdits(json)).toEqual(list);
  });

  it('is dropped when its edit has been altered into something that is no token', () => {
    const json = JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: list }));
    json.edits[0].edit.token.name = 'brand;';
    expect(parseSavedEdits(json)).toEqual([]);
  });
});

describe('a saved token edit that disagrees with itself', () => {
  const list = recordToken([], { name: '--brand', from: '#111111', computed: '#111111', to: '#ff0000' }, ctx());
  interface Saved {
    edits: { frameId: string; group: string; elementId: string; values: Record<string, unknown>; edit: object }[];
  }
  const saved = (): Saved => JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: list }));
  const spoiled: [string, (j: Saved) => void][] = [
    [
      'sits on a screen',
      (j) => {
        j.edits[0].frameId = 'f1';
      },
    ],
    [
      'sits in a group',
      (j) => {
        j.edits[0].group = 'v';
      },
    ],
    [
      'is listed under another id',
      (j) => {
        j.edits[0].elementId = 'token:--other';
      },
    ],
    [
      'holds values that are not its change’s',
      (j) => {
        j.edits[0].values['--brand|'] = { from: '#111111', to: '#00ff00' };
      },
    ],
    [
      'holds no values',
      (j) => {
        j.edits[0].values = {};
      },
    ],
    [
      'holds more values than its change',
      (j) => {
        j.edits[0].values.x = { from: 'a', to: 'b' };
      },
    ],
  ];

  it.each(spoiled)('is dropped when it %s', (_, spoil) => {
    const json = saved();
    spoil(json);
    expect(parseSavedEdits(json)).toEqual([]);
  });

  it('is dropped when an element edit is saved under a token’s id', () => {
    const json = saved();
    json.edits[0].edit = {
      ...json.edits[0].edit,
      token: undefined,
      element: { page: '/', selector: 'a', classes: '', text: '', html: '' },
    };
    expect(parseSavedEdits(json)).toEqual([]);
  });

  it('is kept when it agrees', () => {
    expect(parseSavedEdits(saved())).toEqual(list);
  });
});

describe('tokenStep', () => {
  it('steps a rem by a quarter, a small bare number by a tenth, and anything else by one', () => {
    expect(tokenStep('1rem')(1, 1)).toBe(1.25);
    expect(tokenStep('1.5em')(1.5, -1)).toBe(1.25);
    expect(tokenStep('1.5')(1.5, 1)).toBe(1.6);
    expect(tokenStep('700')(700, 1)).toBe(701);
    expect(tokenStep('16px')(16, 10)).toBe(26);
    expect(tokenStep('50%')(50, -1)).toBe(49);
  });
});
