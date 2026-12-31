import { describe, expect, it } from 'vitest';
import type { AskRequest } from '../../src/shared/claude.ts';
import type { Thread } from '../../src/shared/comment.ts';
import { sheetAsked } from '../../src/shared/componentSheet.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { APPLY_EDITS } from './prompt.ts';
import { overlaps, scopeOf } from './runScope.ts';
import { answerThread } from './threadPrompt.ts';

const target = (page: string) => ({ page, device: 'Laptop', name: page });
const ask = (more: Partial<AskRequest> = {}): AskRequest => ({ prompt: 'x', mode: 'change', ...more });
const on = (page: string) => ({ element: { page } }) as Edit;
const token = { token: { name: '--brand' } } as unknown as Edit;
const thread = (anchor: object) => answerThread({ id: 't1', anchor, messages: [] } as unknown as Thread);

describe('scopeOf', () => {
  it('is the page of what was selected, whatever spot on it', () => {
    expect(scopeOf(ask({ target: target('/pricing#top') }), [])).toEqual(new Set(['page:/pricing']));
    expect(scopeOf(ask({ mode: 'explore', target: target('/#/orders') }), [])).toEqual(new Set(['page:/#/orders']));
  });

  it('is both pages of an option picked for a screen', () => {
    const pick = { name: 'Compact', page: '/__canvas-draft/compact' };
    expect(scopeOf(ask({ target: target('/'), pick }), [])).toEqual(
      new Set(['page:/', 'page:/__canvas-draft/compact']),
    );
  });

  it('is the page of a thread on it, the document of one on that, and everything for one on open canvas', () => {
    expect(scopeOf(thread({ kind: 'screen', page: '/a' }), [])).toEqual(new Set(['page:/a']));
    expect(scopeOf(thread({ kind: 'doc', slug: 'brief' }), [])).toEqual(new Set(['doc:brief']));
    expect(scopeOf(thread({ kind: 'canvas', x: 0, y: 0 }), [])).toBe('whole');
  });

  it('is the pages of the edits waiting for a send, and the tokens', () => {
    expect(scopeOf(APPLY_EDITS, [on('/a'), on('/b'), on('/a'), token])).toEqual(
      new Set(['edits', 'page:/a', 'page:/b', 'tokens']),
    );
    expect(scopeOf(APPLY_EDITS, [])).toBe('whole');
  });

  it('is the whole project for a component to make, whatever is selected', () => {
    const make = { key: 'k', name: 'Card', varies: [], replace: [{ page: '/', selector: '.a' }] };
    expect(scopeOf(ask({ target: target('/'), make }), [on('/a')])).toBe('whole');
  });

  it('is the whole project for a sheet, whose page has every component', () => {
    const sheet = { ...sheetAsked({ key: 'k', component: null }), title: 'Component sheet' };
    expect(scopeOf(ask({ target: target('/'), sheet }), [on('/a')])).toBe('whole');
  });

  it('is everything for a request about nothing in particular, or one it knows nothing of', () => {
    expect(scopeOf(ask(), [on('/a')])).toBe('whole');
    expect(scopeOf(undefined, [])).toBe('whole');
  });
});

describe('overlaps', () => {
  it('is sharing any one thing, or either being the whole project', () => {
    expect(overlaps(new Set(['page:/a']), new Set(['page:/b']))).toBe(false);
    expect(overlaps(new Set(['page:/a', 'tokens']), new Set(['page:/b', 'tokens']))).toBe(true);
    expect(overlaps('whole', new Set(['page:/b']))).toBe(true);
    expect(overlaps(new Set(['page:/b']), 'whole')).toBe(true);
  });

  it('is so for any two sends, since the first is given every edit there is', () => {
    expect(overlaps(scopeOf(APPLY_EDITS, [on('/a')]), scopeOf(APPLY_EDITS, [on('/b')]))).toBe(true);
  });
});
