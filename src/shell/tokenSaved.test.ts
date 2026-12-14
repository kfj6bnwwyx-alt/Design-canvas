import { describe, expect, it } from 'vitest';
import { ctx } from './editFixtures.ts';
import { EDITS_VERSION, parseSavedEdits } from './savedEdits.ts';
import { recordToken } from './tokenEdits.ts';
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
