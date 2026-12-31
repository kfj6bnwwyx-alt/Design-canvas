import { describe, expect, it } from 'vitest';
import { parseAskRequest } from './claude.ts';
import { addsText, MAX_ADDS, parseAdds } from './componentOptions.ts';
import { parseScreenRequest } from './proposal.ts';

const target = { page: '/.canvas-sheet/Button.html', device: 'Laptop', name: 'Button sheet' };
const asked = { key: 'k', id: 'src/ui/Button.tsx#Button' };
const draft = '/__canvas-draft/button-roomy';

describe('parseAskRequest component', () => {
  it('keeps which component options are for, and leaves its name, file and examples to the server', () => {
    const sent = { prompt: 'softer', mode: 'explore', count: 9, target };
    const component = { ...asked, name: 'Other', file: '../../.ssh/id_rsa', cells: [{ id: 'x' }], adds: ['icon'] };
    expect(parseAskRequest({ ...sent, component })).toEqual({
      prompt: 'softer',
      mode: 'explore',
      count: 5,
      target,
      component: { ...asked, name: '', file: '', cells: [], adds: ['icon'] },
    });
  });

  it('keeps the option that was picked for one, with what it adds', () => {
    const pick = { name: 'Roomy', page: draft };
    const got = parseAskRequest({ prompt: 'x', mode: 'change', pick, target, component: { ...asked, adds: ['icon'] } });
    expect(got).toMatchObject({ mode: 'change', pick, component: { ...asked, adds: ['icon'] } });
  });

  it('refuses one that isn’t whole, rather than ask for something else', () => {
    for (const component of [null, {}, { key: 'k' }, { ...asked, id: '' }, { ...asked, key: 'a b' }]) {
      expect(parseAskRequest({ prompt: 'x', mode: 'explore', target, component })).toBeNull();
    }
    expect(parseAskRequest({ prompt: 'x', mode: 'explore', component: asked })).toBeNull();
    expect(parseAskRequest({ prompt: 'x', mode: 'change', target, component: asked })).toBeNull();
  });
});

describe('what an option adds', () => {
  it('is names, cut and few', () => {
    expect(parseAdds([' icon ', 'icon', '', 3, null, 'x'.repeat(300)])).toEqual(['icon', 'x'.repeat(100)]);
    expect(parseAdds(Array.from({ length: 40 }, (_, i) => `p${i}`))).toHaveLength(MAX_ADDS);
    expect(parseAdds('icon')).toEqual([]);
  });

  it('is told in words, before it is picked', () => {
    expect(addsText(['icon'])).toBe('Adds a prop: icon');
    expect(addsText(['icon', 'size'])).toBe('Adds props: icon, size');
    expect(addsText([])).toBeNull();
    expect(addsText(undefined)).toBeNull();
  });

  it('goes to the board with the component its option is of', () => {
    const sent = { page: draft, optionOf: target.page, adds: ['icon'], component: { id: asked.id, name: 'Button' } };
    expect(parseScreenRequest(sent)).toEqual(sent);
    expect(parseScreenRequest({ page: draft, component: { id: 3 } })).toEqual({ page: draft });
    // That it adds nothing any more is something said; what isn't a list says nothing.
    expect(parseScreenRequest({ page: draft, adds: [] })).toEqual({ page: draft, adds: [] });
    expect(parseScreenRequest({ page: draft, adds: 'icon' })).toEqual({ page: draft });
  });
});
