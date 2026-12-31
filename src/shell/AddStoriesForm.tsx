import { memo, useDeferredValue, useMemo, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { StoryScreen } from '../model/storySheet.ts';
import { DEVICES } from '../model/viewport.ts';
import type { Story } from '../shared/stories.ts';
import {
  addLabel,
  groupCheck,
  groupToggled,
  type StoryGroup,
  shownStories,
  storyGroups,
  storyScreens,
} from './storyPicking.ts';

const toggled = <T,>(list: ReadonlySet<T>, item: T) => {
  const next = new Set(list);
  if (!next.delete(item)) next.add(item);
  return next;
};

interface GroupProps {
  /** The states listed, which a filter may have narrowed, and all of the component's. */
  shown: StoryGroup;
  all: Story[];
  chosen: ReadonlySet<string>;
  onBoard: ReadonlySet<string>;
  onChoose: (next: Set<string>) => void;
}

/** A component's checkbox, mixed when some of its states are chosen, with the listed states under it. */
const Component = memo(function Component({ shown, all, chosen, onBoard, onChoose }: GroupProps) {
  const check = groupCheck(chosen, all);
  return (
    <fieldset className="story-group" aria-label={shown.title}>
      <label className="check-row">
        <input
          type="checkbox"
          checked={check === 'all'}
          ref={(el) => {
            if (el) el.indeterminate = check === 'some';
          }}
          onChange={() => onChoose(groupToggled(chosen, shown.stories))}
        />
        <span className="add-pages-path" title={shown.title}>
          {shown.title}
        </span>
      </label>
      {shown.stories.map((s) => (
        <label key={s.id} className="check-row story-state">
          <input type="checkbox" checked={chosen.has(s.id)} onChange={() => onChoose(toggled(chosen, s.id))} />
          <span className="add-pages-path" title={s.name}>
            {s.name}
          </span>
          {onBoard.has(s.id) && <span className="add-pages-note">on the board</span>}
        </label>
      ))}
    </fieldset>
  );
});

interface Props {
  stories: Story[];
  frames: FrameModel[];
  onAdd: (screens: StoryScreen[]) => void;
}

/** The states of the components a Storybook has stories of, to add as screens in one go (opened from AddMenu.tsx). */
export function AddStoriesForm({ stories, frames, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [devices, setDevices] = useState<ReadonlySet<string>>(new Set(['Mobile']));
  // The list can run to thousands. A key typed draws the box at once; the groups, memoized, follow when React can.
  const wanted = useDeferredValue(query);
  const every = useMemo(() => new Map(storyGroups(stories).map((g) => [g.title, g.stories])), [stories]);
  const listed = useMemo(() => storyGroups(stories, wanted), [stories, wanted]);
  const onBoard = useMemo(() => shownStories(frames), [frames]);
  const { screens, left } = storyScreens(
    frames,
    stories.filter((s) => chosen.has(s.id)),
    [...devices],
  );
  return (
    <form
      className="menu add-pages add-stories"
      role="dialog"
      aria-label="Component states"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(screens);
      }}
    >
      <h3>Component states</h3>
      <input
        type="search"
        className="add-stories-filter"
        aria-label="Filter states"
        placeholder="Filter by component or state"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter in a filter isn't a yes to what's chosen.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault();
        }}
      />
      <div className="add-pages-list add-stories-list">
        {listed.map((g) => (
          <Component
            key={g.title}
            shown={g}
            all={every.get(g.title) ?? g.stories}
            chosen={chosen}
            onBoard={onBoard}
            onChoose={setChosen}
          />
        ))}
        {!listed.length && <p className="hint">No states match.</p>}
      </div>
      <h3>Sizes</h3>
      <div className="add-pages-sizes">
        {DEVICES.map((d) => (
          <label key={d.name} className="check-row">
            <input
              type="checkbox"
              checked={devices.has(d.name)}
              onChange={() => setDevices((list) => toggled(list, d.name))}
            />
            {d.name}
          </label>
        ))}
      </div>
      {left > 0 && (
        <p className="hint" role="status">
          Room for {screens.length} more. {left} won't be added.
        </p>
      )}
      <button type="submit" className="primary wide" disabled={!screens.length}>
        {addLabel(screens.length, chosen.size > 0 && devices.size > 0)}
      </button>
    </form>
  );
}
