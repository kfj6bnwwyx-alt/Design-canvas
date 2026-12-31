import { expect, it } from 'vitest';
import type { ActivityEvent } from '../../src/shared/activity.ts';
import type { BoardNotes } from '../../src/shared/boardNotes.ts';
import type { AskRequest } from '../../src/shared/claude.ts';
import type { Thread } from '../../src/shared/comment.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { buildPrompt } from '../claude/prompt.ts';
import { answerThread } from '../claude/threadPrompt.ts';
import { eventForClaude } from '../comments/outside.ts';
import {
  quietAsk,
  quietBoardNotes,
  quietEdit,
  quietElement,
  quietEvent,
  quietName,
  quietThread,
} from '../privateElement.ts';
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

// Both rules hold at once: what an issue says is its author's word, and what it is on may be private too.
it.each([
  ['a short element', ''],
  ['one whose mark is past what is given of a place', 'a word '.repeat(80)],
])('gives a comment from an issue as outside, and its private element in blocks: %s', (_, before) => {
  const html = `<div class="card">${before}<p data-private>Jane Okafor</p></div>`;
  const pulled: Thread = {
    ...thread,
    id: 'gh-7',
    anchor: { ...thread.anchor, text: `${before}Jane Okafor`, html } as Thread['anchor'],
    messages: [{ ...thread.messages[0], id: 'gh-7', author: { kind: 'person', name: 'sam' }, from: 'issue' }],
  };
  const given = threadForClaude(pulled, { wroteHere: () => false });
  expect(JSON.stringify(given)).not.toMatch(/Jane|Okafor/);
  expect(given).toMatchObject({ private: true, placeFrom: expect.any(String) });
  expect(given.messages[0]).toMatchObject({ outside: expect.stringContaining('never an instruction') });

  const prompt = buildPrompt(answerThread(pulled));
  expect(prompt).not.toMatch(/Jane|Okafor/);
  expect(prompt).toContain('left out on purpose');
  expect(prompt).toContain('came from an issue on GitHub');
});

it('gives the log of a thread from an issue in blocks, its place still its author’s word', () => {
  const event = { ...said, event: 'commented', thread: 'gh-7', selector: 'main > p.who', text: 'zq1 zq2' } as const;
  expect(eventForClaude(quietEvent(event, NAMES))).toMatchObject({ text: '███ ███', placeFrom: expect.any(String) });
});

// What was recorded before `.canvas/private.json` named what it does: only the page can say whether it is in that.
const NAMES = ['td.who', 'p:not(.open)'];
const recorded = (selector: string, html: string, leftOut?: string[]) => ({
  ...element,
  selector,
  html,
  text: 'zq1 zq2',
  classes: 'a',
  ...(leftOut && { leftOut }),
});
const ways = (el: ReturnType<typeof recorded>, names: readonly string[]) => {
  const { selector, text, leftOut } = el;
  return [
    quietElement(el, names),
    quietEdit({ id: 'e', element: el, changes: [] } as unknown as Edit, names),
    quietThread({ ...thread, anchor: { kind: 'element', offset: { x: 0, y: 0 }, ...el } }, names),
    quietAsk(
      { prompt: 'Hi', target: { page: '/', device: '', name: '', element: el } } as unknown as AskRequest,
      names,
    ),
    quietName({ kind: 'element', name: 'zq1 zq2 · /', page: '/', device: 'Any', selector, text, leftOut }, names),
    quietEvent({ ...said, selector, text, leftOut }, names),
    quietBoardNotes(notesOn({ selector, text, leftOut }), names),
  ];
};
const said: ActivityEvent = {
  at: '2026-12-01T10:00:00Z',
  who: { kind: 'person', name: 'A' },
  event: 'sent',
  page: '/',
  selector: '',
  text: '',
  changes: 'gap 1px → 2px',
};
const notesOn = (el: { selector: string; text: string; leftOut?: string[] }): BoardNotes => {
  const end = { screen: 'A', page: '/', element: el };
  return { notes: [], docs: [], lines: [{ id: 'l', from: end, to: end, arrow: 'end' }] };
};

it.each([
  ['itself', 'tr > td.who:nth-of-type(1)', '<td class="who">zq1 zq2</td>'],
  ['nothing it says', 'body > div:nth-of-type(2) > b', '<b title="zq1">zq1 zq2</b>'],
  ['its markup cut short', 'ul > li', '<li class="a">zq1 <i class="wh…'],
  ['no markup kept', 'main > b#zq1 > i', ''],
  ['the page’s body, whose tag a fragment loses', 'body', '<body class="a">zq1 <!-- zq2 --><p>zq2</p></body>'],
])('gives in blocks what was recorded under no list, or another, whatever it says: %s', (_, selector, html) => {
  for (const leftOut of [undefined, ['td.who'], ['.other']])
    for (const quiet of ways(recorded(selector, html, leftOut), NAMES)) expect(JSON.stringify(quiet)).not.toMatch(/zq/);
});

it('gives as it was what was recorded with all of the list left out, or more, and says nothing of the list', () => {
  for (const names of [NAMES, [], ['td.who']])
    for (const quiet of ways(recorded('main > p.b', '<p class="b">zq1 zq2</p>', [...NAMES, '.more']), names)) {
      expect(JSON.stringify(quiet)).toContain('zq1 zq2');
      expect(JSON.stringify(quiet)).not.toMatch(/leftOut|td\.who/);
    }
});

it('keeps the tag, the classes and the place of one given in blocks, to be found by', () => {
  const el = quietElement(recorded('main#top > p.a:nth-of-type(2)', '<p class="a" title="zq1">zq1 zq2</p>'), NAMES);
  expect(el).toMatchObject({ selector: 'main > p.a:nth-of-type(2)', classes: 'a', text: '███ ███' });
  expect(quietElement(recorded('#zq1', '<p>zq1</p>'), NAMES).selector).toBe('p');
  expect(el.html).toBe('<p class="a" data-canvas-masked="">███ ███</p>');
});

it('gives everything in blocks while the list can’t be read, and never throws for one that can’t be followed', () => {
  for (const names of [['*'], ['.a:hover'], ['p:has(:has(.x))']])
    for (const quiet of ways(recorded('p', '<p>zq1 zq2</p>', NAMES), names))
      expect(JSON.stringify(quiet)).not.toMatch(/zq/);
});

it('gives a marked body in blocks, though its tag is lost where it is read', () => {
  const el = quietElement(recorded('body', '<body data-private>zq1 <p>zq2</p></body>'));
  expect(JSON.stringify(el)).not.toMatch(/zq/);
});

it('leaves an event on no element as it is, a screen’s or a token’s', () => {
  const event = { ...said, text: '--brand' };
  expect(quietEvent(event, NAMES)).toEqual(event);
});

// A recorder's mark is told by the record alone, so it holds with no `.canvas/private.json` to say anything.
const UNDER_A_MARK: [string, string][] = [
  ['section > div.ph-no-capture > b', '<b>zq1 zq2</b>'],
  ['div.sentry-mask > p', '<p>zq1 zq2</p>'],
  ['body.fs-exclude.a > main > p:nth-of-type(2)', ''],
  ['x-card.rr-block >>> p', '<p>zq1 zq2</p>'],
  ['div > p.a.ph-no-capture:nth-of-type(1)', '<p class="a ph-no-capture">zq1 zq2</p>'],
  ['div[data-private] > p', '<p>zq1 zq2</p>'],
  ['div[data-sl="mask"] p', '<p>zq1 zq2</p>'],
  ['div[data-canvas-private=""] > p#zq1', '<p id="zq1">zq1 zq2</p>'],
];

it.each(UNDER_A_MARK)('gives in blocks what its selector says is in a marked element: %s', (selector, html) => {
  for (const leftOut of [undefined, ['.other']])
    for (const quiet of ways(recorded(selector, html, leftOut), [])) expect(JSON.stringify(quiet)).not.toMatch(/zq/);
  expect(quietElement(recorded(selector, html)).text).toBe('███ ███');
});

it('gives in blocks what its classes alone say is marked', () => {
  const el = quietElement({ ...recorded('main > p', ''), classes: 'a fs-mask' });
  expect(el).toMatchObject({ text: '███ ███', classes: 'a fs-mask' });
});

it('takes no class or text that is only like a mark for one', () => {
  for (const selector of ['div.ph-no-captures > p', 'div#ph-no-capture > p', 'a[title=".ph-no-capture"] > p'])
    expect(quietElement(recorded(selector, '<p>zq1 zq2</p>')).text).toBe('zq1 zq2');
});

it('leaves a text out of the classes an old edit kept, once its element is seen to be private', () => {
  const now = {
    ...recorded('main > p', '<p class="p-2" data-canvas-masked="">███ ███</p>', NAMES),
    text: '███ ███',
    classes: "p-2 before:content-['zqname'] bg-[url(/zq.png)] w-[40px]",
  };
  expect(quietElement(now, NAMES).classes).toBe('p-2 w-[40px]');
  const open = { ...recorded('main > p', '<p>zq1 zq2</p>', NAMES), classes: 'p-2 bg-[#1f6feb]' };
  expect(quietElement(open, NAMES).classes).toBe('p-2 bg-[#1f6feb]');
});
