// What an element was recorded under (`.canvas/private.json` as its page had it) goes along wherever the element is
// written down, so that later it can be told from one recorded before something was named (server/privateElement.ts).

import { expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { boardNotes } from '../model/boardNotes.ts';
import { ctx, el, same } from '../model/editFixtures.ts';
import { toPayload } from '../model/editSending.ts';
import { recordChange, type TrackedEdit } from '../model/edits.ts';
import { endOnElement } from '../model/lineCommands.ts';
import { reanchored } from '../model/reanchor.ts';
import { parseBoardNotes } from '../shared/boardNotes.ts';
import { parseAskRequest } from '../shared/claude.ts';
import { parseAnchor } from '../shared/comment.ts';
import { isEdit } from '../shared/editParse.ts';
import { parseElementRef } from '../shared/elementRef.ts';
import { parseNames } from '../shared/names.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { askTarget } from './askTarget.ts';
import { asOnPage } from './directSwaps.ts';
import { nameIndex } from './names.ts';
import { clickedAnchor } from './pins.ts';
import { elementEndOn } from './pointing.ts';
import type { ElementSelection } from './selection.ts';

const leftOut = ['td.who', '.b'];
const rect = { x: 0, y: 0, width: 10, height: 10 };
const now: ElementSnapshot = { ...el('a'), rect, leftOut };
const before: ElementSnapshot = { ...el('a'), rect };
const frame: FrameModel = { id: 'f', path: '/', device: 'Mobile', x: 0, y: 0 };
const size = { width: 400, height: 800 };
const change = (on: ElementSnapshot, edits: TrackedEdit[] = [], prop = 'gap') =>
  recordChange(edits, on, prop, same('1px', '2px'), same('1px', '2px'), ctx());

it('goes with an edit, by what its element was last described under', () => {
  const [old] = change(before);
  expect(old.edit.element?.leftOut).toBeUndefined();
  const masked = { ...now, text: '██' };
  const [again] = change(masked, [old], 'font-size');
  expect(again.edit.element).toMatchObject({ leftOut, text: '██' });
  expect(toPayload([again])[0].element).toMatchObject({ leftOut });
  expect(isEdit(toPayload([again])[0])).toBe(true);
  // What is known to leave out more stands.
  expect(change(before, [again], 'padding-top')[0].edit.element).toMatchObject({ leftOut, text: '██' });
  // Another address of its route is another record.
  expect(change({ ...now, page: '/2' }, [old], 'font-size')[0].edit.element?.leftOut).toBeUndefined();
  expect(asOnPage(old.edit, now).element).toMatchObject({ leftOut });
  expect(reanchored(old, now, 'f').edit.element).toMatchObject({ leftOut });
});

it('goes with a comment, a line’s end, a name and a request, and comes back from each', () => {
  const anchor = clickedAnchor(frame, size, 5, 5, now);
  expect(parseAnchor(JSON.parse(JSON.stringify(anchor)))).toMatchObject({ kind: 'element', leftOut });
  const end = elementEndOn(frame, size, now)?.end;
  expect(parseElementRef(end?.element)).toMatchObject({ leftOut });
  expect(endOnElement('f', now).element).toMatchObject({ leftOut });
  const selection = { kind: 'element', frameId: 'f', el: now } as unknown as ElementSelection;
  const names = nameIndex([frame], {}, selection, []);
  expect(parseNames({ names }).find((n) => n.kind === 'element')).toMatchObject({ leftOut });
  expect(
    parseNames({ names: nameIndex([frame], {}, null, change(now)) }).find((n) => n.kind === 'element'),
  ).toMatchObject({
    leftOut,
  });
  const target = askTarget(selection, { frames: [frame] });
  expect(parseAskRequest({ mode: 'ask', prompt: 'Hi', target })?.target?.element).toMatchObject({ leftOut });
  const board: Board = {
    frames: [frame],
    notes: [],
    connectors: [{ id: 'l', from: endOnElement('f', now), to: { x: 1, y: 1 }, arrow: 'end', dash: false }],
  };
  expect(parseBoardNotes(boardNotes(board, names, {})).lines[0].from).toMatchObject({ element: { leftOut } });
});

it('says nothing where nothing was named, or what is there isn’t a list of selectors', () => {
  expect(clickedAnchor(frame, size, 5, 5, before)).not.toHaveProperty('leftOut');
  const ref = { page: '/', selector: 'p', text: '', html: '' };
  for (const bad of ['td.who', ['a{'], [1], {}, []]) expect(parseElementRef({ ...ref, leftOut: bad })).toEqual(ref);
  const [t] = change(now);
  expect(isEdit({ ...t.edit, element: { ...t.edit.element, leftOut: ['a{'] } })).toBe(false);
});
