import { expect, it } from 'vitest';
import { ctx, el, same } from '../model/editFixtures.ts';
import { recordChange } from '../model/edits.ts';
import type { Edit } from '../shared/edit.ts';
import { readyText, sendLabel } from './sendLabel.ts';

/** One maker of ids for both, or they would share one. */
const c = ctx();
const one = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c);
const two = recordChange(one, el('b'), 'gap', same('0px', '4px'), same('0px', '4px'), c);
const none = new Set<string>();
/** Each edit as the server holds it, verified, with the note of whoever put it in the source. */
const verified = (...notes: string[]): Record<string, Edit> =>
  Object.fromEntries(notes.map((note, i) => [two[i].edit.id, { ...two[i].edit, status: 'verified' as const, note }]));
const WROTE = 'Written by the canvas: a.html:1 p-4 → p-6';

it('counts what is to be sent, and to whom', () => {
  expect(sendLabel(one, {}, none, 'Claude')).toBe('Send 1 edit to Claude');
  expect(sendLabel(two, {}, none, 'Codex')).toBe('Send 2 edits to Codex');
  expect(sendLabel(two, verified(WROTE), none, 'Claude')).toBe('Send 1 edit to Claude');
});

it('asks for a version while one is still to be picked', () => {
  expect(sendLabel(one, {}, new Set([one[0].edit.id]), 'Claude')).toBe('Pick a version to send');
});

it('says all were sent where any was', () => {
  expect(sendLabel(two, verified('src/Card.tsx:12', 'src/Card.tsx:14'), none, 'Claude')).toBe('All edits sent');
  expect(sendLabel(two, verified(WROTE, 'src/Card.tsx:12'), none, 'Claude')).toBe('All edits sent');
});

it('says there is nothing to send where the canvas wrote every one itself', () => {
  expect(sendLabel(two, verified(WROTE, WROTE), none, 'Claude')).toBe('Nothing to send');
});

it('counts what is ready', () => {
  expect(readyText(1)).toBe('1 edit ready');
  expect(readyText(2)).toBe('2 edits ready');
});
