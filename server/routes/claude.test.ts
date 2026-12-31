import type { ServerResponse } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { type AskRequest, NO_CLAUDE } from '../../src/shared/claude.ts';
import { NEEDS_STORYBOOK, sheetAsked } from '../../src/shared/componentSheet.ts';
import { isOwnWords } from '../claude/queue.ts';
import { newTurn } from '../claude/turns.ts';
import { answerFrom, ofSheet, stopFrom, toComponent, toMake, toSheet } from './claude.ts';

describe('answerFrom', () => {
  it.each([['yes'], [1], [{}], [undefined]])('takes %j for a no', (allow) => {
    const answer = vi.fn(() => true);
    answerFrom({ answer }, { id: 'a1', allow });
    expect(answer).toHaveBeenCalledWith('a1', false, false);
  });

  it('takes true for a yes', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { id: 'a1', allow: true })).toEqual({ answered: true });
    expect(answer).toHaveBeenCalledWith('a1', true, false);
  });

  it('takes only a plain true as a yes for the run, and only with a yes', () => {
    const answer = vi.fn(() => true);
    answerFrom({ answer }, { id: 'a1', allow: true, forRun: true });
    expect(answer).toHaveBeenLastCalledWith('a1', true, true);
    answerFrom({ answer }, { id: 'a1', allow: true, forRun: 'yes' });
    expect(answer).toHaveBeenLastCalledWith('a1', true, false);
    answerFrom({ answer }, { id: 'a1', allow: false, forRun: true });
    expect(answer).toHaveBeenLastCalledWith('a1', false, false);
  });

  it('answers nothing without an id', () => {
    const answer = vi.fn(() => true);
    expect(answerFrom({ answer }, { allow: true })).toEqual({ answered: false });
    expect(answer).not.toHaveBeenCalled();
  });
});

describe('toMake', () => {
  const make = { key: 'k', name: 'OrderCard', varies: [], replace: [{ page: '/', selector: '.a' }] };
  const asked = { prompt: 'x', mode: 'change' as const, make };
  const has = (names: string[], complete = true) => ({
    names: async () => ({ names, complete, folder: 'src/ui' as string | null }),
  });

  it('says where the project keeps its components, and is called what it makes', async () => {
    expect(await toMake(asked, has(['Card']))).toEqual({
      ...asked,
      title: 'Make OrderCard',
      make: { ...make, folder: 'src/ui' },
    });
    const unsure = { ...asked, title: 'Make OrderCard', make: { ...make, unsure: true } };
    expect(await toMake(asked, null)).toEqual(unsure);
    expect(await toMake(asked, has(['Card'], false))).toMatchObject({ make: { unsure: true } });
  });

  it('is refused where the project has the name by now, whatever its case', async () => {
    expect(await toMake(asked, has(['ordercard']))).toBe('The project already has ordercard.');
  });

  it('goes to Claude, who looks too, where the project could not be read', async () => {
    const broken = { names: () => Promise.reject(new Error('no')) };
    expect(await toMake(asked, broken)).toMatchObject({ title: 'Make OrderCard', make: { unsure: true } });
  });

  it('is called what it uses, where that is a component there is already', async () => {
    const using = { prompt: 'x', mode: 'change' as const, using: { key: 'k', name: 'Card' } };
    expect(await toMake(using, has(['Card']))).toEqual({ ...using, title: 'Use Card' });
    expect(isOwnWords(using)).toBe(false);
    expect(newTurn('t', using).making).toBe('k');
  });

  it('leaves every other request as it is', async () => {
    const plain = { prompt: 'x', mode: 'change' as const };
    expect(await toMake(plain, has([]))).toBe(plain);
  });
});

describe('stopFrom', () => {
  const stopWith = (body: { id?: unknown }) => {
    const runs = { stop: vi.fn(), state: () => NO_CLAUDE };
    const res = { writeHead: vi.fn(), end: vi.fn(), setHeader: vi.fn() };
    stopFrom(runs, body, res as unknown as ServerResponse);
    return runs.stop;
  };

  it('stops the turn named, everything when none is, and nothing for a bad name', () => {
    expect(stopWith({ id: 'r1' })).toHaveBeenCalledExactlyOnceWith('r1');
    expect(stopWith({})).toHaveBeenCalledExactlyOnceWith(undefined);
    for (const id of [null, 1, ['r1']]) expect(stopWith({ id })).not.toHaveBeenCalled();
  });
});

describe('toSheet', () => {
  const sheet = sheetAsked({ key: 'k', component: null });
  const asked = { prompt: 'x', mode: 'change' as const, sheet };

  it('is what the project says it is, and is called that', async () => {
    const whole = { ...sheet, title: 'Component sheet', exists: true };
    expect(await toSheet(asked, { request: async () => whole })).toEqual({
      ...asked,
      title: 'Make the Component sheet',
      sheet: whole,
    });
    expect(await toSheet({ prompt: 'x', mode: 'change' }, null)).toEqual({ prompt: 'x', mode: 'change' });
  });

  it('is refused where there can be none, or it can’t be told', async () => {
    expect(await toSheet(asked, { request: async () => 'No.' })).toBe('No.');
    expect(await toSheet(asked, null)).toBe(NEEDS_STORYBOOK);
    expect(await toSheet(asked, { request: () => Promise.reject(new Error('/a/path')) })).toBe(
      'The project’s source couldn’t be read.',
    );
  });
});

describe('toComponent', () => {
  const component = { key: 'k', id: 'src/ui/Button.tsx#Button', name: '', file: '', cells: [] };
  const target = { page: '/.canvas-sheet/Button.html', device: 'Laptop', name: 'Button sheet' };
  const asked = { prompt: 'Softer', mode: 'explore' as const, count: 3, target, component };
  const known = { name: 'Button', file: 'src/ui/Button.tsx', path: target.page, cells: [] };
  const sheets = { examples: async (id: string) => (id === component.id ? known : null) };

  it('is of the component the index has by that id, and of the file it has it in', async () => {
    expect(await toComponent(asked, sheets)).toEqual({
      ...asked,
      title: 'Explore options for Button: Softer',
      component: { ...component, name: 'Button', file: 'src/ui/Button.tsx' },
    });
    const pick = { name: 'Roomy', page: '/__canvas-draft/roomy' };
    const picked = { prompt: 'x', mode: 'change' as const, pick, component };
    expect(await toComponent(picked, sheets)).toMatchObject({ title: 'Change Button to the option “Roomy”' });
    expect(await toComponent({ prompt: 'x', mode: 'change' }, null)).toEqual({ prompt: 'x', mode: 'change' });
  });

  it('is of the component a sheet is of, where the ask box was used on that screen', async () => {
    const box = { prompt: 'Softer', mode: 'explore' as const, count: 3, target };
    const on = { ...sheets, componentOf: async (page: string) => (page === 'Button' ? component.id : null) };
    const got = await ofSheet(box, on);
    expect(got).toMatchObject({ title: 'Explore options for Button: Softer', component: { name: 'Button' } });
    expect((got as AskRequest).component?.key).toMatch(/^options-[\w-]{1,32}$/);
    // One thing picked in it: the options are of the whole sheet, since every example is compared.
    const element = { selector: '.btn', text: 'Save', html: '<b>' };
    expect(await ofSheet({ ...box, target: { ...target, element } }, on)).toMatchObject({ target });
    expect(((await ofSheet({ ...box, target: { ...target, element } }, on)) as AskRequest).target).not.toHaveProperty(
      'element',
    );
    // Claude is told which it was, since the request may be about it.
    expect(await ofSheet({ ...box, target: { ...target, element } }, on)).toMatchObject({
      component: { name: 'Button', selected: element },
    });
    expect((got as AskRequest).component).not.toHaveProperty('selected');
    const all = { ...box, target: { ...target, page: '/.canvas-sheet/index.html' } };
    expect(await ofSheet(all, on)).toContain('an example of each component');
    const gone = { ...box, target: { ...target, page: '/.canvas-sheet/Gone.html' } };
    expect(await ofSheet(gone, on)).toContain('which component');
    // Any other page, and any other request, is as it is.
    for (const other of [
      { ...box, target: { ...target, page: '/orders' } },
      { prompt: 'x', mode: 'change' as const, target },
    ])
      expect(await ofSheet(other, on)).toBe(other);
  });

  it('is refused for one that isn’t in the project, and for a screen that isn’t its sheet', async () => {
    const other = { ...asked, component: { ...component, id: '../../secret.ts#Button' } };
    expect(await toComponent(other, sheets)).toBe('That component isn’t in the project.');
    expect(await toComponent(asked, null)).toBe('That component isn’t in the project.');
    expect(await toComponent(asked, { examples: () => Promise.reject(new Error('/a/path')) })).toBe(
      'The project’s source couldn’t be read.',
    );
    const elsewhere = { ...asked, target: { ...target, page: '/orders' } };
    expect(await toComponent(elsewhere, sheets)).toBe('That screen isn’t the sheet of Button.');
    // One use of it, selected, is what there is to go by where there's no sheet.
    const element = { selector: '.btn', text: 'Save', html: '<b>' };
    const use = { ...asked, target: { ...elsewhere.target, element } };
    expect(await toComponent(use, sheets)).toMatchObject({ component: { name: 'Button' } });
  });
});
