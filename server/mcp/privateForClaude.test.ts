import { expect, it } from 'vitest';
import type { Thread } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { answerThread, buildPrompt } from '../claude/prompt.ts';
import { quietBoardNotes, quietEdit, quietElement, quietName, quietThread } from '../privateElement.ts';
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

// The backstop for what a page wrote out before `.canvas/private.json` named it, or without having been told.
const NAMES = ['.is-secret', '[data-pii]', 'section > .acct:not(.open)', 'li:first-child'];
const recorded = (selector: string, html: string) => ({ ...element, selector, html, text: 'zq1 zq2', classes: '' });

it.each([
  ['itself, by an attribute', 'p', '<p data-pii="zq1">zq1 <b>zq2</b></p>'],
  ['itself, by its place', 'section.s > p.acct:nth-of-type(2)', '<p class="acct">zq1 zq2</p>'],
  ['what it is in', 'div.is-secret > ul > li', '<li>zq1 zq2</li>'],
  ['the host of the root it is in', 'x-a.is-secret >>> p', '<p>zq1 zq2</p>'],
  ['what is in it', 'main', '<main><i class="is-secret">zq1</i> <i data-pii>zq2</i></main>'],
])('leaves out what the project names on the server too: %s', (_, selector, html) => {
  expect(JSON.stringify(quietElement(recorded(selector, html), NAMES))).not.toMatch(/zq/);
  const edit = { id: 'e', element: recorded(selector, html), changes: [] } as unknown as Edit;
  expect(JSON.stringify(quietEdit(edit, NAMES))).not.toMatch(/zq/);
  const t = { ...thread, anchor: { kind: 'element' as const, offset: { x: 0, y: 0 }, ...recorded(selector, html) } };
  expect(JSON.stringify(quietThread(t, NAMES))).not.toMatch(/zq/);
});

it('says an element the project doesn’t name whole, one it can only tell on the page included', () => {
  for (const [selector, html] of [
    ['div > p.acct', '<p class="acct">zq1 zq2</p>'],
    ['section > p.acct', '<p class="acct open">zq1 zq2</p>'],
    ['ul > li:nth-of-type(3)', '<li>zq1 zq2</li>'],
  ]) {
    const el = recorded(selector, html);
    expect(quietElement(el, NAMES)).toBe(el);
  }
});

it('leaves everything out while what is named can’t be read', () => {
  expect(JSON.stringify(quietElement(recorded('main > p', '<p title="zq1">zq1 zq2</p>'), ['*']))).not.toMatch(/zq/);
});

it('leaves the text out of a line’s end on what the project names', () => {
  const end = (selector: string) => ({ screen: 'A', page: '/', element: { selector, text: 'zq1' } });
  const notes = { notes: [], docs: [], lines: [{ id: 'l', from: end('p.is-secret'), to: end('p.b'), arrow: 'end' }] };
  const { lines } = quietBoardNotes(notes, NAMES);
  expect(lines[0].from).toMatchObject({ element: { selector: 'p.is-secret', text: '███' } });
  expect(lines[0].to).toEqual(end('p.b'));
});

it('names an element the project names by its tag alone', () => {
  const named = { kind: 'element' as const, page: '/', device: 'Mobile', text: 'zq1' };
  const quiet = quietName({ ...named, name: 'zq1 · / · Mobile', selector: 'main > p.is-secret' }, NAMES);
  expect(quiet).toMatchObject({ name: 'p · / · Mobile', text: '███', selector: 'main > p.is-secret' });
  const open = { ...named, name: 'zq1 · / · Mobile', selector: 'main > p.b' };
  expect(quietName(open, NAMES)).toBe(open);
});
