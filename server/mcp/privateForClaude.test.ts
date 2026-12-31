import { expect, it } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { answerThread, buildPrompt } from '../claude/prompt.ts';
import { quietEdit } from '../privateHtml.ts';
import { threadForClaude } from './commentTools.ts';

// What is marked private is left out of what Claude is given, for what was saved before the canvas left it out too.

const element = {
  source: null,
  page: '/orders',
  selector: 'main > p.who',
  classes: 'who',
  text: 'Jane Okafor',
  html: '<p class="who" data-private title="Jane Okafor">Jane Okafor</p>',
};
const thread: Thread = {
  id: 't',
  anchor: { kind: 'element', offset: { x: 0, y: 0 }, ...element },
  resolved: false,
  createdAt: '2026-12-01T10:00:00Z',
  messages: [{ id: 'm', author: { kind: 'person', name: 'A' }, body: 'Bigger?', createdAt: '2026-12-01T10:00:00Z' }],
};

it('gives a comment’s element in blocks, said to be private, and still found by its selector', () => {
  const said = threadForClaude(thread, { wroteHere: () => false } as never);
  expect(JSON.stringify(said)).not.toMatch(/Jane|Okafor/);
  expect(said.private).toBe(true);
  expect(JSON.stringify(said)).toContain('main > p.who');
});

it('gives an edit’s element the same way, its change and classes whole', () => {
  const edit = { id: 'e', element, changes: [{ prop: 'padding-top', from: 'pt-2', to: 'pt-4' }] } as unknown as Edit;
  const quiet = quietEdit(edit);
  expect(JSON.stringify(quiet)).not.toMatch(/Jane|Okafor/);
  expect(quiet).toMatchObject({ changes: edit.changes, element: { selector: 'main > p.who', classes: 'who' } });
});

it('asks about it with no name in the request', () => {
  const prompt = buildPrompt(answerThread(thread));
  expect(prompt).not.toMatch(/Jane|Okafor/);
  expect(prompt).toContain('private');
});
