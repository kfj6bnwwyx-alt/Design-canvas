// Choosing stories to add as screens: grouped by component, narrowed by a filter, and what a choice of them makes.

import type { FrameModel } from '../model/board.ts';
import type { StoryScreen } from '../model/storySheet.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { type Story, storyId, storyPath } from '../shared/stories.ts';
import { clip, plural } from '../shared/text.ts';

/** The longest name a story's screen is given. */
const MAX_NAME = 60;

export interface StoryGroup {
  title: string;
  stories: Story[];
}

/**
 * The stories by component, in the order each first comes. A query narrows them: a component whose title matches keeps
 * every state, another only the states whose names match.
 */
export function storyGroups(stories: Story[], query = ''): StoryGroup[] {
  const wanted = query.trim().toLowerCase();
  const has = (s: string) => s.toLowerCase().includes(wanted);
  const groups = new Map<string, Story[]>();
  for (const s of stories) {
    if (wanted && !has(s.title) && !has(s.name)) continue;
    const group = groups.get(s.title);
    if (group) group.push(s);
    else groups.set(s.title, [s]);
  }
  return [...groups].map(([title, list]) => ({ title, stories: list }));
}

/** What a component's checkbox shows: how much of it is chosen. */
export function groupCheck(chosen: ReadonlySet<string>, stories: Story[]): 'all' | 'some' | 'none' {
  const count = stories.filter((s) => chosen.has(s.id)).length;
  if (!count) return 'none';
  return count === stories.length ? 'all' : 'some';
}

/**
 * The choice after a component's checkbox is used: the states listed under it are all chosen, or all let go when they
 * already were. Those a filter hides stay as they were.
 */
export function groupToggled(chosen: ReadonlySet<string>, shown: Story[]): Set<string> {
  const next = new Set(chosen);
  const drop = groupCheck(chosen, shown) === 'all';
  for (const s of shown) {
    if (drop) next.delete(s.id);
    else next.add(s.id);
  }
  return next;
}

/** The ordinary screens showing a story, each with the story's id. A variant is another version of a screen. */
const storyFrames = (frames: FrameModel[]) =>
  frames.flatMap((f) => {
    const id = f.variant ? null : storyId(f.path);
    return id === null ? [] : [{ id, device: f.device }];
  });

export const shownStories = (frames: FrameModel[]): Set<string> => new Set(storyFrames(frames).map((f) => f.id));

/** `Button / Disabled`, for the state Disabled of `Forms/Button`. */
const screenName = (s: Story) => clip(`${s.title.split('/').pop()?.trim()} / ${s.name}`, MAX_NAME);

/** A screen for each story at each size, leaving out what's shown already and what the board has no room for. */
export function storyScreens(
  frames: FrameModel[],
  chosen: Story[],
  devices: string[],
): { screens: StoryScreen[]; left: number } {
  const shown = new Set(storyFrames(frames).map((f) => `${f.device} ${f.id}`));
  const wanted = chosen.flatMap((s) =>
    devices
      .filter((device) => !shown.has(`${device} ${s.id}`))
      .map((device) => ({ path: storyPath(s.id), device, name: screenName(s), title: s.title })),
  );
  const screens = wanted.slice(0, Math.max(0, MAX_SCREENS - frames.length));
  return { screens, left: wanted.length - screens.length };
}

/** The form's button: what it adds, or why it adds nothing. `chosen` is a state and a size both ticked. */
export function addLabel(screens: number, chosen: boolean): string {
  if (screens) return `Add ${plural(screens, 'screen')}`;
  return chosen ? 'Nothing to add' : 'Choose states to add';
}
