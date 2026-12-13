import { describe, expect, it } from 'vitest';
import { error, outcomeOf, text } from './replies.ts';

const body = (r: { content: { text: string }[] }) => JSON.parse(r.content[0]?.text ?? 'null');

describe('outcomeOf', () => {
  it('turns a refusal, or an error the canvas reported, into an error', () => {
    expect(outcomeOf('not open', 1, {})).toEqual(error('not open'));
    expect(outcomeOf({ error: 'no such screen' }, 1, {})).toEqual(error('no such screen'));
  });

  it('is an error when every change was left out, and names the selectors', () => {
    const r = outcomeOf({ skipped: ['.a', '.b'] }, 2, { ok: true });
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain('.a, .b');
    // More skipped than changes still means nothing happened.
    expect(outcomeOf({ skipped: ['.a', '.b', '.c'] }, 2, {}).isError).toBe(true);
  });

  it('is a success naming what was left out when only some of it was', () => {
    const r = outcomeOf({ skipped: ['.a'] }, 3, { id: 'v1' });
    expect(r.isError).toBeUndefined();
    expect(body(r)).toMatchObject({ id: 'v1', skipped: ['.a'] });
    expect(body(r).skippedWhy).toBeTruthy();
  });

  it('adds no skipped note when nothing was skipped', () => {
    expect(body(outcomeOf({}, 1, { id: 'v1' }))).toEqual({ id: 'v1' });
    expect(body(outcomeOf({ skipped: [] }, 1, { id: 'v1' }))).toEqual({ id: 'v1' });
  });

  it('says the canvas did not confirm when it never answered', () => {
    expect(body(outcomeOf(null, 1, { id: 'v1' })).note).toMatch(/hasn't said/);
  });

  it('writes data as indented JSON', () => {
    expect(text({ a: 1 }).content[0]?.text).toBe('{\n  "a": 1\n}');
  });
});
