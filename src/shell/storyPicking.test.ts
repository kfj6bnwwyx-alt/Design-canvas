import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { type Story, storyPath } from '../shared/stories.ts';
import { addLabel, groupCheck, groupToggled, shownStories, storyGroups, storyScreens } from './storyPicking.ts';

const story = (id: string, title: string, name: string): Story => ({ id, title, name });
const STORIES = [
  story('forms-button--default', 'Forms/Button', 'Default'),
  story('forms-input--default', 'Forms/Input', 'Default'),
  story('forms-button--disabled', 'Forms/Button', 'Disabled'),
  story('forms-input--error', 'Forms/Input', 'Error'),
];

const frame = (id: string, path: string, device = 'Mobile', more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path,
  device,
  x: 0,
  y: 0,
  ...more,
});

const summary = (groups: ReturnType<typeof storyGroups>) => groups.map((g) => [g.title, g.stories.map((s) => s.name)]);

describe('storyGroups', () => {
  it('groups by component, in the order each first comes, its states in index order', () => {
    expect(summary(storyGroups(STORIES))).toEqual([
      ['Forms/Button', ['Default', 'Disabled']],
      ['Forms/Input', ['Default', 'Error']],
    ]);
  });

  it('keeps every state of a component whose title matches, ignoring case', () => {
    expect(summary(storyGroups(STORIES, ' BUTT '))).toEqual([['Forms/Button', ['Default', 'Disabled']]]);
  });

  it('keeps only the states whose names match', () => {
    expect(summary(storyGroups(STORIES, 'def'))).toEqual([
      ['Forms/Button', ['Default']],
      ['Forms/Input', ['Default']],
    ]);
    expect(summary(storyGroups(STORIES, 'nothing'))).toEqual([]);
  });
});

describe('a component’s checkbox', () => {
  const button = storyGroups(STORIES)[0].stories;

  it('is checked with every state chosen, mixed with some', () => {
    expect(groupCheck(new Set(), button)).toBe('none');
    expect(groupCheck(new Set([button[0].id]), button)).toBe('some');
    expect(groupCheck(new Set(button.map((s) => s.id)), button)).toBe('all');
  });

  it('chooses the states shown, or lets them go when all are chosen, and leaves the rest', () => {
    const [first, second] = button.map((s) => s.id);
    const other = 'forms-input--error';
    expect([...groupToggled(new Set([other, first]), button)]).toEqual([other, first, second]);
    expect([...groupToggled(new Set([other, first, second]), button)]).toEqual([other]);
    // Filtered to Disabled: Default stays chosen.
    expect([...groupToggled(new Set([first, second]), [button[1]])]).toEqual([first]);
  });
});

describe('storyScreens', () => {
  const [def, input, disabled] = STORIES;

  it('names a screen for the title’s last part and the state, at each size', () => {
    expect(storyScreens([], [def, input], ['Mobile', 'Laptop'])).toEqual({
      screens: [
        { path: storyPath(def.id), device: 'Mobile', name: 'Button / Default', title: 'Forms/Button' },
        { path: storyPath(def.id), device: 'Laptop', name: 'Button / Default', title: 'Forms/Button' },
        { path: storyPath(input.id), device: 'Mobile', name: 'Input / Default', title: 'Forms/Input' },
        { path: storyPath(input.id), device: 'Laptop', name: 'Input / Default', title: 'Forms/Input' },
      ],
      left: 0,
    });
  });

  it('cuts a name to 60 characters', () => {
    const long = story('a--b', 'A/'.concat('t'.repeat(80)), 'State');
    const [screen] = storyScreens([], [long], ['Mobile']).screens;
    expect(screen.name).toHaveLength(60);
    expect(screen.name?.startsWith('ttt')).toBe(true);
  });

  it('leaves out a story already shown at that size', () => {
    const frames = [frame('1', storyPath(def.id)), frame('2', `/iframe.html?viewMode=story&id=${disabled.id}`)];
    expect(storyScreens(frames, [def, disabled], ['Mobile', 'Tablet']).screens.map((s) => [s.name, s.device])).toEqual([
      ['Button / Default', 'Tablet'],
      ['Button / Disabled', 'Tablet'],
    ]);
  });

  it('adds it again beside a variant, which is another version of the screen', () => {
    const variant = frame('1', storyPath(def.id), 'Mobile', { variant: { name: 'v', of: '1' } });
    expect(storyScreens([variant], [def], ['Mobile']).screens).toHaveLength(1);
  });

  it('takes what the board has room for, and says how many are left', () => {
    const frames = Array.from({ length: 48 }, (_, i) => frame(`${i}`, `/page-${i}`));
    const five = Array.from({ length: 5 }, (_, i) => story(`a--${i}`, 'A', `${i}`));
    const { screens, left } = storyScreens(frames, five, ['Mobile']);
    expect([screens.length, left]).toEqual([2, 3]);
  });
});

describe('shownStories', () => {
  it('gives the ids of the stories ordinary screens show, at any size', () => {
    const frames = [
      frame('1', storyPath('a--b'), 'Laptop'),
      frame('2', storyPath('a--c'), 'Mobile', { variant: { name: 'v', of: '1' } }),
      frame('3', '/orders'),
    ];
    expect([...shownStories(frames)]).toEqual(['a--b']);
  });
});

describe('the form’s button', () => {
  const [def] = STORIES;
  const label = (frames: FrameModel[], chosen: Story[], devices: string[]) =>
    addLabel(storyScreens(frames, chosen, devices).screens.length, chosen.length > 0 && devices.length > 0);

  it('asks for a choice with no state or no size chosen', () => {
    expect(label([], [], ['Mobile'])).toBe('Choose states to add');
    expect(label([], [def], [])).toBe('Choose states to add');
  });

  it('counts what will be added', () => {
    expect(label([], [def], ['Mobile'])).toBe('Add 1 screen');
    expect(label([], [def], ['Mobile', 'Laptop'])).toBe('Add 2 screens');
  });

  it('says there is nothing to add on a full board, or with everything chosen on it already', () => {
    const full = Array.from({ length: 50 }, (_, i) => frame(`${i}`, `/page-${i}`));
    expect(label(full, [def], ['Mobile'])).toBe('Nothing to add');
    expect(label([frame('1', storyPath(def.id))], [def], ['Mobile'])).toBe('Nothing to add');
  });
});
