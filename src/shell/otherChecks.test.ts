import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { ComponentDetail } from '../shared/components.ts';
import { Baselines, lookAtOthers, type OthersDeps } from './otherChecks.ts';
import type { Instance } from './otherInstances.ts';
import type { MeasureAt, OthersMeasured } from './otherReads.ts';

type Asked = [string, Omit<MeasureAt, 'type' | 'requestId'>][];

const frame = (id: string, path: string, more: object = {}) =>
  ({ id, path, device: 'Desktop', x: 0, y: 0, ...more }) as unknown as FrameModel;
const mk = (id: string, reach: 'every' | 'one', to = '8px', prop = 'gap', more: object = {}) =>
  ({
    group: '',
    elementId: id,
    edit: {
      id,
      element: { page: '/', selector: `.${id}`, text: 'Save', html: '<button class="b">', source: 'src/B.tsx:5:5' },
      componentReach: { name: 'B', file: 'src/B.tsx', line: 3, reach, ...more },
      changes: [{ prop }],
    },
    values: { [`${prop}|`]: { from: '1px', to } },
  }) as unknown as TrackedEdit;
const at = (gap: string, more: object = {}) =>
  ({ styles: { gap }, wanted: { gap: { value: '8px' } }, ...more }) as unknown as Instance;
type Answer = Instance[] | Partial<OthersMeasured> | null;
const deps = (
  frames: FrameModel[],
  connected: Record<string, boolean>,
  answers: (f: string, msg: Asked[number][1]) => Answer,
  more: Partial<OthersDeps> = {},
): OthersDeps => ({
  frames,
  connected,
  ask: async (f, msg) => {
    const said = answers(f, msg);
    const whole = Array.isArray(said) ? { instances: said } : said;
    return whole && { type: 'measured-at', requestId: 'x', instances: [], ...whole };
  },
  ...more,
});
const one = [frame('a', '/')];
const two = [frame('a', '/'), frame('o', '/orders')];
const both = { a: true, o: true };

/** The whole of a look, however long it gives the screens. */
async function look(t: TrackedEdit, edits: TrackedEdit[], b: Baselines, d: OthersDeps) {
  const said = lookAtOthers(t, edits, b, d);
  await vi.runAllTimersAsync();
  return said;
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the check of the others after a change to every one', () => {
  it('asks every screen of the group but drafts, leaving the element out only on its own page', async () => {
    const asked: Asked = [];
    const frames = [...two, frame('v', '/', { variant: { name: 'A', of: 'a' } }), frame('d', '/__canvas-draft/x')];
    const d = deps(frames, { ...both, v: true, d: true }, (f, m) => {
      asked.push([f, m]);
      return [at('8px')];
    });
    expect(await look(mk('a', 'every'), [], new Baselines(), d)).toEqual({});
    expect(asked.map(([id, m]) => [id, m.place, m.tag, !!m.not])).toEqual([
      ['a', 'src/B.tsx:5:5', 'button', true],
      ['o', 'src/B.tsx:5:5', 'button', false],
    ]);
  });

  const none = 'None of the 8 others changed. It may have been written where this one is used.';
  const asWas = at('1px', { like: true });
  const everyWith = (others: Instance[], more: TrackedEdit[] = [], screens = one, connected = both) =>
    look(
      mk('a', 'every'),
      more,
      new Baselines(),
      deps(screens, connected, () => others, more.length ? { inSource: () => false } : {}),
    );

  it('fails where none of the others changed, each one certainly having been to, and says where the change may be', async () => {
    expect(await everyWith(Array(8).fill(asWas))).toEqual({ failed: none });
    expect(await everyWith([asWas])).toEqual({
      failed: 'The 1 other didn’t change. It may have been written where this one is used.',
    });
    // One with a change of its own is as that change has it.
    expect(await everyWith([asWas, at('3px', { like: true, own: true })])).toMatchObject({
      failed: expect.any(String),
    });
  });

  it('only says it where one of them may not have been meant to change, or may not have been looked at', async () => {
    const noted = async (said: Promise<object>) => expect(await said).toEqual({ note: expect.any(String) });
    // One of another kind: its own class may be what holds it.
    await noted(everyWith([asWas, at('1px')]));
    // One that wasn't at the value this one was at: something of its own sets it, or it went elsewhere.
    await noted(everyWith([asWas, at('2px', { like: true })]));
    // Another unsent change to the same of every one is previewed on them.
    await noted(everyWith([asWas], [mk('other', 'every', '12px')]));
    // A screen that couldn't be asked.
    await noted(everyWith([asWas], [], two, { a: true, o: false }));
    // Only screens at other addresses, which may not have the new code yet.
    await noted(everyWith([asWas], [], [frame('o', '/orders')]));
  });

  it('says nothing of failing where one already has the new value', async () => {
    expect(await everyWith([asWas, at('8px', { like: true })])).toEqual({ note: '1 of 2 others looks different' });
  });

  it('calls one that differs a variant only where it is of another kind', async () => {
    const said = (others: Instance[]) =>
      look(
        mk('a', 'every'),
        [],
        new Baselines(),
        deps(one, both, () => others),
      );
    expect(await said([at('1px')])).toEqual({ note: '1 of 1 others looks different, perhaps a variant' });
    expect(await said([at('8px'), at('1px'), at('1px')])).toEqual({
      note: '2 of 3 others look different, perhaps a variant',
    });
    expect(await said([at('8px'), at('1px', { like: true })])).toEqual({ note: '1 of 2 others looks different' });
  });

  it('leaves out a screen at rest that said it has none of them', async () => {
    const d = deps(two, { a: true }, () => [at('8px')], { hasNone: (_t, f) => f.id === 'o' });
    expect(await look(mk('a', 'every'), [], new Baselines(), d)).toEqual({});
  });

  it('says that there was nothing to compare, or why some were not', async () => {
    const said = (answers: (f: string) => Answer, connected: Record<string, boolean> = both) =>
      look(mk('a', 'every'), [], new Baselines(), deps(two, connected, answers));
    expect(await said(() => [])).toEqual({ note: 'No others were found on the board to compare' });
    expect(await said(() => null)).toEqual({ note: 'The others weren’t compared: 2 screens didn’t answer' });
    expect(await said((f) => (f === 'a' ? [at('8px')] : null))).toEqual({
      note: 'Not all the others were compared: 1 screen didn’t answer',
    });
    expect(await said(() => [at('8px')], { a: true })).toEqual({
      note: 'Not all the others were compared: 1 screen wasn’t live',
    });
    expect(await said(() => ({ instances: [at('8px')], more: true }))).toEqual({
      note: 'Not all the others were compared: only the first 50 on a page are',
    });
    expect(await said(() => ({ lost: true }))).toEqual({
      note: 'The others weren’t compared: their line moved, and which is theirs now isn’t certain',
    });
  });

  it('asks again by where the element is written now, once its own mark says it moved', async () => {
    const asked: Asked = [];
    const d = deps(two, both, (f, m) => {
      asked.push([f, m]);
      if (m.place === 'src/B.tsx:6:5') return { instances: [at('8px')], at: 'src/B.tsx:6:5' };
      return { instances: [at('1px')], ...(f === 'a' && { at: 'src/B.tsx:6:5' }) };
    });
    expect(await look(mk('a', 'every'), [], new Baselines(), d)).toEqual({});
    expect(asked.map(([f, m]) => [f, m.place]).slice(-2)).toEqual([
      ['a', 'src/B.tsx:6:5'],
      ['o', 'src/B.tsx:6:5'],
    ]);
  });
});

describe('the check of the others after a change to only one', () => {
  const HOME = 'src/Home.tsx:3:5';
  const ORDERS = 'src/Orders.tsx:9:5';
  /** Apply `t`, with what the others are before and after. */
  const applied = async (
    t: TrackedEdit,
    edits: TrackedEdit[],
    frames: FrameModel[],
    answers: (f: string, value: string) => Answer,
    more: Partial<OthersDeps> = {},
  ) => {
    let v = '1px';
    const d = deps(frames, both, (f) => answers(f, v), more);
    const b = new Baselines();
    b.note(t, edits, d);
    await vi.advanceTimersByTimeAsync(0);
    v = '8px';
    return look(t, edits, b, d);
  };
  const t = mk('a', 'one');
  const known: ComponentDetail = {
    id: 'src/B.tsx#B',
    name: 'B',
    file: 'src/B.tsx',
    line: 3,
    end: 9,
    page: false,
    maybePage: false,
    uses: ['src/Home.tsx', 'src/Orders.tsx'],
    about: null,
    parts: [],
    unread: false,
    partial: false,
    countable: 'yes',
    tokens: [],
    usedIn: [
      { file: 'src/Home.tsx', count: 1 },
      { file: 'src/Orders.tsx', count: 1 },
    ],
  };
  const detail: OthersDeps['detail'] = async () => known;
  const wrote = (...files: string[]): Partial<OthersDeps> => ({ detail, filesSince: () => files });

  it('says nothing where the others stayed as they were', async () => {
    expect(await applied(t, [t], two, (f) => (f === 'o' ? [at('1px')] : []))).toEqual({});
  });

  it('says that there were none to compare', async () => {
    expect(await applied(t, [t], two, () => [])).toEqual({ note: 'No others were found on the board to compare' });
  });

  it('does not fail one use shown on two pages', async () => {
    const said = await applied(
      t,
      [t],
      two,
      (f, v) => ({ usedIn: HOME, instances: f === 'o' ? [at(v, { usedIn: HOME })] : [] }),
      wrote('src/Home.tsx'),
    );
    expect(said).toEqual({ note: '1 other changed too, perhaps the same use' });
  });

  it('does not fail for the nine that a use in another component draws', async () => {
    const said = await applied(t, [t], one, (_, v) => Array(8).fill(at(v)), wrote('src/Card.tsx'));
    expect(said).toEqual({ note: '8 others changed too, perhaps the same use' });
  });

  it('leaves out one that has a change of its own', async () => {
    const u = mk('b', 'one');
    const asked: Asked = [];
    let v = '1px';
    const d = deps(one, both, (f, m) => {
      asked.push([f, m]);
      return [at(v, { own: true }), at('1px')];
    });
    const b = new Baselines();
    b.note(t, [t, u], d);
    await vi.advanceTimersByTimeAsync(0);
    v = '8px';
    expect(await look(t, [t, u], b, d)).toEqual({});
    expect(asked[0][1].owns).toEqual([{ selector: '.b', text: 'Save', html: '<button class="b">' }]);
  });

  it('fails where only the component’s own file was written, and one used elsewhere changed', async () => {
    const answers = (f: string, v: string) =>
      f === 'o' ? [at(v, { usedIn: ORDERS })] : { usedIn: HOME, instances: [] };
    const failed = 'It changed more than this one: 1 other instance changed too.';
    expect(await applied(t, [t], two, answers, wrote('src/B.tsx'))).toEqual({ failed });
    // Any doubt, and it's only said.
    const note = '1 other changed too, perhaps the same use';
    expect(await applied(t, [t], two, answers, wrote('src/B.tsx', 'src/SaveB.tsx'))).toEqual({ note });
    expect(await applied(t, [t], two, answers, { detail, filesSince: () => null })).toEqual({ note });
    for (const more of [{ partial: true }, { usedInside: true }]) {
      const unsure: OthersDeps['detail'] = async () => ({ ...known, ...more });
      expect(await applied(t, [t], two, answers, { ...wrote('src/B.tsx'), detail: unsure })).toEqual({ note });
    }
  });

  it('does not fail where the component has one use in all the code: any other is that one', async () => {
    const answers = (f: string, v: string) =>
      f === 'o' ? [at(v, { usedIn: ORDERS })] : { usedIn: HOME, instances: [] };
    const alone: OthersDeps['detail'] = async () => ({ ...known, usedIn: [{ file: 'src/Toolbar.tsx', count: 1 }] });
    expect(await applied(t, [t], two, answers, { ...wrote('src/B.tsx'), detail: alone })).toEqual({
      note: '1 other changed too, perhaps the same use',
    });
  });

  describe('judged a property at a time', () => {
    const both2 = (gap: string, radius: string, more: object = {}) =>
      ({
        styles: { gap, 'border-radius': radius },
        wanted: { gap: { value: '8px' }, 'border-radius': { value: '4px' } },
        ...more,
      }) as unknown as Instance;
    const t2 = { ...t, edit: { ...t.edit, changes: [{ prop: 'gap' }, { prop: 'border-radius' }] } } as TrackedEdit;
    t2.values = { ...t.values, 'border-radius|': { from: '1px', to: '4px' } };
    /** The one other is as the first of these before, and as the second after. */
    const went = (was: Instance, is: Instance, more: Partial<OthersDeps> = wrote('src/B.tsx')) =>
      applied(t2, [t2], two, (f, v) => (f === 'o' ? [v === '1px' ? was : is] : { usedIn: HOME, instances: [] }), more);
    const on = { usedIn: ORDERS };

    it('fails where another took one of them and kept its own of the other', async () => {
      expect(await went(both2('1px', '9px', on), both2('8px', '9px', on))).toEqual({
        failed: 'It changed more than this one: 1 other instance changed too.',
      });
    });

    it('says which it took where that fails nothing', async () => {
      expect(await went(both2('1px', '9px', on), both2('8px', '9px', on), wrote('src/Home.tsx'))).toEqual({
        note: '1 other changed too (gap), perhaps the same use',
      });
    });

    it('says that one went to some other value', async () => {
      expect(await went(both2('1px', '9px'), both2('6px', '9px'))).toEqual({
        note: '1 other went to another value (gap): the change was written in src/B.tsx, which every B comes from',
      });
      expect(await went(both2('1px', '9px'), both2('8px', '6px'), wrote('src/Home.tsx'))).toEqual({
        note: '1 other changed too (gap), perhaps the same use. 1 other went to another value (border-radius)',
      });
      // One that had all that was asked for and lost it has moved too.
      expect(await went(both2('8px', '4px'), both2('6px', '4px'), wrote('src/Home.tsx'))).toEqual({
        note: '1 other went to another value (gap), perhaps the same use',
      });
    });

    it('waits for one on its way to another value, though it took some of the change already', async () => {
      let looks = 0;
      const said = await applied(
        t2,
        [t2],
        two,
        (f, v) => {
          if (f !== 'o') return { usedIn: HOME, instances: [] };
          if (v === '1px') return [both2('1px', '1px')];
          return [both2('8px', looks++ === 0 ? '2.4px' : '4px')];
        },
        wrote('src/Home.tsx'),
      );
      expect(said).toEqual({ note: '1 other changed too, perhaps the same use' });
    });
  });

  it('says that they were left out where each has a change of its own', async () => {
    const said = await applied(t, [t], one, (_, v) => [at(v, { own: true }), at(v, { own: true })]);
    expect(said).toEqual({ note: 'The others weren’t compared: each has a change of its own' });
    const every = await look(
      mk('a', 'every'),
      [],
      new Baselines(),
      deps(one, both, () => [at('1px', { own: true })]),
    );
    expect(every).toEqual(said);
  });

  it('says where it was written if only the component’s file was, though they may be one use', async () => {
    expect(await applied(t, [t], one, (_, v) => [at(v)], wrote('src/B.tsx'))).toEqual({
      note: '1 other changed too: the change was written in src/B.tsx, which every B comes from',
    });
  });

  it('reads the others once a screen connects, though none was when it first asked', async () => {
    let v = '1px';
    const b = new Baselines();
    b.note(
      t,
      [t],
      deps(one, {}, () => [at(v)]),
    );
    const d = deps(one, both, () => [at(v)]);
    b.note(t, [t], d);
    await vi.advanceTimersByTimeAsync(0);
    v = '8px';
    expect(await look(t, [t], b, d)).toEqual({ note: '1 other changed too, perhaps the same use' });
  });

  it('asks a screen that did not answer again', async () => {
    let n = 0;
    const b = new Baselines();
    const d = deps(one, both, () => (n++ === 0 ? null : [at('1px')]));
    b.note(t, [t], d);
    await vi.runAllTimersAsync();
    expect(await look(t, [t], b, d)).toEqual({});
  });

  it('is made whatever change to every one there is, but of the same value', async () => {
    const width = mk('b', 'every', '3px', 'width');
    expect(await applied(t, [t, width], one, (_, v) => [at(v)])).toEqual({
      note: '1 other changed too, perhaps the same use',
    });
    const gap = mk('b', 'every', '3px');
    expect(await applied(t, [t, gap], one, (_, v) => [at(v)])).toEqual({
      note: 'The others weren’t compared: another edit changes the same for every B',
    });
    // Once that one is in the source, the others are read as it left them.
    expect(await applied(t, [t, gap], one, (_, v) => [at(v)], { inSource: (e) => e === gap })).toEqual({
      note: '1 other changed too, perhaps the same use',
    });
  });

  it('says that the others had the value already', async () => {
    expect(await applied(t, [t], one, () => [at('8px')])).toEqual({
      note: 'The others weren’t compared: they had this value already',
    });
  });

  it.each([
    ['nothing was read before', {}, 'how they were before isn’t known'],
    ['a row of a list', { inList: true }, 'the rows of a list change together'],
  ])('says why not where %s', async (_name, more, why) => {
    const d = deps(one, both, () => [at('8px')]);
    const t2 = mk('a', 'one', '8px', 'gap', more);
    expect(await look(t2, [t2], new Baselines(), d)).toEqual({ note: `The others weren’t compared: ${why}` });
  });

  it('says why not where there are more or fewer than before', async () => {
    expect(await applied(t, [t], one, (_, v) => (v === '1px' ? [at(v)] : [at(v), at(v)]))).toEqual({
      note: 'The others weren’t compared: there are more or fewer of them than before',
    });
  });

  it('says why not where the page does not say where they are written', async () => {
    const plain = mk('a', 'one');
    (plain.edit.element as { source?: string }).source = undefined;
    const d = deps(one, both, () => []);
    expect(await look(plain, [plain], new Baselines(), d)).toEqual({
      note: 'The others weren’t compared: the page doesn’t say where they are written',
    });
  });

  it('says nothing of an edit that is no component’s', async () => {
    const plain = { ...t, edit: { ...t.edit, componentReach: undefined } } as TrackedEdit;
    expect(
      await look(
        plain,
        [plain],
        new Baselines(),
        deps(one, both, () => []),
      ),
    ).toEqual({});
  });
});
