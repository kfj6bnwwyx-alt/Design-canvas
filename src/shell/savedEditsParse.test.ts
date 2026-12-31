import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { formatEditId, recordChange } from './edits.ts';
import { EDITS_VERSION, parseSavedEdits } from './savedEditsParse.ts';

const el = {
  id: 'p1',
  selector: '.h',
  classes: 'h',
  text: 'Hi',
  html: '<div class="h">Hi</div>',
  page: '/',
} as ElementSnapshot;
const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(1, 'tst0') };
const tracked = recordChange([], el, 'gap', { from: '0px', to: '4px' }, { from: '0px', to: '4px' }, ctx, null, 'f1');

describe('parseSavedEdits', () => {
  it('reads back what was saved', () => {
    const saved = JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: tracked }));
    expect(parseSavedEdits(saved)).toEqual(tracked);
  });

  it('keeps the token the page’s value came from with the values, and drops one that is no token', () => {
    const named = recordChange(
      [],
      el,
      'background-color',
      { from: '#feffee', to: 'var(--card)' },
      { from: '#feffee', to: 'var(--card)', token: '--card', fromToken: '--surface' },
      ctx,
      null,
      'f1',
    );
    const saved = JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: named }));
    expect(parseSavedEdits(saved)).toEqual(named);
    expect(Object.values(named[0].values)[0].fromToken).toBe('--surface');
    const [key] = Object.keys(named[0].values);
    saved.edits[0].values[key].fromToken = 'var(--x)';
    expect(Object.values(parseSavedEdits(saved)[0].values)[0].fromToken).toBeUndefined();
  });

  it('keeps the not-chosen flag and a variant group', () => {
    const t = { ...tracked[0], group: 'v1', notChosen: true };
    expect(parseSavedEdits({ version: EDITS_VERSION, edits: [t] })[0]).toMatchObject({ group: 'v1', notChosen: true });
  });

  it('drops invalid edits one by one, and everything on an unknown version', () => {
    const bad = [
      { ...tracked[0], edit: { ...tracked[0].edit, id: 'bad id!' } },
      { ...tracked[0], edit: { ...tracked[0].edit, changes: [] } },
      { ...tracked[0], edit: { ...tracked[0].edit, changes: [{ prop: 'gap', from: 1, to: '2px' }] } },
      { ...tracked[0], values: 'x' },
      'edit',
      tracked[0],
      tracked[0], // duplicate id
    ];
    expect(parseSavedEdits({ version: EDITS_VERSION, edits: bad })).toEqual(tracked);
    expect(parseSavedEdits({ version: 99, edits: tracked })).toEqual([]);
    expect(parseSavedEdits(null)).toEqual([]);
  });

  it('keeps a thread link, and drops an edit whose link is malformed', () => {
    const linked = { ...tracked[0], edit: { ...tracked[0].edit, thread: 'c_ab12' } };
    expect(parseSavedEdits({ version: EDITS_VERSION, edits: [linked] })[0].edit.thread).toBe('c_ab12');
    const bad = { ...tracked[0], edit: { ...tracked[0].edit, thread: 'no spaces' } };
    expect(parseSavedEdits({ version: EDITS_VERSION, edits: [bad] })).toEqual([]);
  });

  it('reads back an edit that started over from a verified one, from and values as they were', () => {
    const again = recordChange(
      tracked,
      el,
      'gap',
      { from: '0px', to: '8px' },
      { from: 'gap-0', to: 'gap-2' },
      { ...ctx, verified: () => true },
      null,
      'f1',
    );
    expect(again[0].edit.changes).toEqual([{ prop: 'gap', from: '4px', to: 'gap-2' }]);
    const saved = JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: again }));
    expect(parseSavedEdits(saved)).toEqual(again);
  });

  it('never trusts a saved status: the server holds statuses', () => {
    const t = { ...tracked[0], edit: { ...tracked[0].edit, status: 'verified' } };
    expect(parseSavedEdits({ version: EDITS_VERSION, edits: [t] })[0].edit.status).toBe('pending');
  });
});
