import { describe, expect, it } from 'vitest';
import {
  appLayout,
  BOTH_FIT,
  CLAUDE_OPENS_FROM,
  closeSide,
  commented,
  commentToolOff,
  commentToolOn,
  componentInView,
  initialPanels,
  openSide,
  type PanelsState,
  pickedInPage,
  reopened,
  savedPanels,
  settlePanels,
  shownPanels,
  showRight,
  startPanels,
  summonPanels,
  toggleList,
  turnPanels,
  turnView,
} from './panels.ts';

const both: PanelsState = {
  claude: true,
  right: true,
  last: 'right',
  view: 'controls',
  tab: 'controls',
  listTab: 'board',
  byTool: false,
};

describe('initialPanels', () => {
  it('opens both in a wide window where Claude can run, the right one last', () => {
    expect(initialPanels(null, CLAUDE_OPENS_FROM, true)).toEqual(both);
  });
  it('opens only the right one in less, or with no Claude', () => {
    const rightOnly = { ...both, claude: false };
    expect(initialPanels(null, CLAUDE_OPENS_FROM - 1, true)).toEqual(rightOnly);
    expect(initialPanels(null, CLAUDE_OPENS_FROM, false)).toEqual(rightOnly);
  });
  it('keeps what the person chose', () => {
    expect(initialPanels({ claude: true }, 1200, true).claude).toBe(true);
    expect(initialPanels({ claude: false, right: false }, 1600, true)).toMatchObject({ claude: false, right: false });
  });
  it('takes a saved value that is not a yes or no as nothing saved', () => {
    expect(initialPanels({ claude: 'yes', right: 1 }, 1200, true)).toEqual({ ...both, claude: false });
    expect(initialPanels('canvas', 1440, true)).toEqual(both);
  });
  it('has Claude last where only Claude is open', () => {
    expect(initialPanels({ claude: true, right: false }, 1600, true).last).toBe('claude');
  });
});

describe('shownPanels', () => {
  it('shows only the last one opened where both do not fit', () => {
    expect(shownPanels(both, BOTH_FIT - 1)).toEqual({ claude: false, right: true });
    expect(shownPanels({ ...both, last: 'claude' }, BOTH_FIT - 1)).toEqual({ claude: true, right: false });
    expect(shownPanels(both, BOTH_FIT)).toEqual({ claude: true, right: true });
    expect(both).toMatchObject({ claude: true, right: true });
  });
  it('shows the other when the one shown is closed', () => {
    expect(shownPanels(closeSide(both, 'right'), BOTH_FIT - 1)).toEqual({ claude: true, right: false });
    expect(shownPanels(closeSide({ ...both, last: 'claude' }, 'claude'), BOTH_FIT - 1)).toEqual({
      claude: false,
      right: true,
    });
  });
});

describe('openSide and showRight', () => {
  it('opens a side and makes it the last one', () => {
    expect(openSide({ ...both, claude: false }, 'claude')).toMatchObject({ claude: true, last: 'claude' });
  });
  it('opens the right panel on what was asked for, remembering a list', () => {
    const closed = { ...both, right: false, last: 'claude' as const };
    expect(showRight(closed, 'layers')).toMatchObject({
      right: true,
      last: 'right',
      view: 'layers',
      listTab: 'layers',
    });
    expect(showRight({ ...closed, listTab: 'layers' }, 'comments')).toMatchObject({
      view: 'comments',
      listTab: 'layers',
    });
  });
});

describe('turnView', () => {
  it('changes what the right panel holds without opening it', () => {
    const closed = { ...both, right: false, last: 'claude' as const };
    expect(turnView(closed, 'comments')).toEqual({ ...closed, view: 'comments' });
    expect(turnView(closed, 'layers')).toEqual({ ...closed, view: 'layers', tab: 'layers', listTab: 'layers' });
  });
});

describe('the Comment tool', () => {
  const layers = showRight(both, 'layers');
  it('shows the threads, and goes back to the tab when it is left', () => {
    const on = commentToolOn(layers);
    expect(on).toMatchObject({ right: true, view: 'comments', tab: 'layers' });
    expect(commentToolOff(on, false).view).toBe('layers');
  });
  it('brings them back when a comment is left from another tab', () => {
    const away = showRight(commentToolOn(layers), 'controls');
    expect(commentToolOff(commented(away), false).view).toBe('controls');
  });
  it('leaves an open thread, and Comments picked by hand', () => {
    expect(commentToolOff(commentToolOn(layers), true).view).toBe('comments');
    expect(commentToolOff(showRight(layers, 'comments'), false).view).toBe('comments');
  });
  it('has had its turn once it is left with a thread open', () => {
    const left = commentToolOff(commentToolOn(layers), true);
    expect(commentToolOff(left, false).view).toBe('comments');
  });
  it('never opens a panel for a comment', () => {
    expect(commented({ ...both, right: false }).right).toBe(false);
  });
  it('still goes back after the tool is pressed again on the threads', () => {
    expect(commentToolOff(commentToolOn(commentToolOn(layers)), false).view).toBe('layers');
  });
  it('forgets it turned the panel once anything else turns it', () => {
    const on = commentToolOn(layers);
    expect(showRight(on, 'comments').byTool).toBe(false);
    expect(turnView(on, 'controls').byTool).toBe(false);
    expect(pickedInPage(on).byTool).toBe(false);
  });
  it('takes a panel a narrow window hides as one to open', () => {
    expect(commentToolOn({ ...both, last: 'claude' })).toMatchObject({ last: 'right', view: 'comments' });
    expect(commented({ ...both, last: 'claude' }).last).toBe('claude');
  });
  it('still goes back after the panel is closed and opened again on the threads', () => {
    const again = reopened(closeSide(commentToolOn(layers), 'right'), 'comments');
    expect(again).toMatchObject({ right: true, last: 'right', view: 'comments' });
    expect(commentToolOff(again, false).view).toBe('layers');
  });
  it('takes a panel opened on another view as that view asked for', () => {
    expect(reopened(closeSide(commentToolOn(layers), 'right'), 'board')).toEqual(
      showRight(commentToolOn(layers), 'board'),
    );
  });
  it('is never saved', () => {
    const held = turnPanels(startPanels({ right: false }, 1600, true), commentToolOn);
    expect(savedPanels(held)).toEqual({ right: true });
  });
});

describe('pickedInPage', () => {
  it('goes to the controls from the board and comments, but leaves layers', () => {
    expect(pickedInPage({ ...both, view: 'board' }).view).toBe('controls');
    expect(pickedInPage({ ...both, view: 'comments' }).view).toBe('controls');
    expect(pickedInPage({ ...both, view: 'layers' }).view).toBe('layers');
  });
  it('keeps the tab it shows', () => {
    expect(pickedInPage({ ...both, view: 'board', tab: 'board' }).tab).toBe('controls');
  });
  it('never opens a closed panel', () => {
    expect(pickedInPage({ ...both, right: false, view: 'board' }).right).toBe(false);
  });
});

describe('toggleList', () => {
  it('goes from the controls to the last list, and back', () => {
    const listed = toggleList({ ...both, listTab: 'layers' }, BOTH_FIT);
    expect(listed.view).toBe('layers');
    expect(toggleList(listed, BOTH_FIT).view).toBe('controls');
    expect(toggleList({ ...both, view: 'board' }, BOTH_FIT).view).toBe('controls');
  });
  it('opens a closed panel on the list', () => {
    const next = toggleList({ ...both, right: false, view: 'controls', listTab: 'layers' }, BOTH_FIT);
    expect(next).toMatchObject({ right: true, view: 'layers' });
  });
  it('takes a panel a narrow window hides as closed', () => {
    const next = toggleList({ ...both, last: 'claude', view: 'board' }, BOTH_FIT - 1);
    expect(next).toMatchObject({ last: 'right', view: 'board' });
  });
});

const open = (s: PanelsState) => openSide(s, 'claude');

describe('waiting to hear whether Claude can run', () => {
  it('waits with Claude closed, whatever was saved, and saves nothing', () => {
    const held = turnPanels(startPanels({ claude: true }, 1600, null), (s) => closeSide(s, 'right'));
    expect(held.panels.claude).toBe(false);
    expect(savedPanels(held)).toBeNull();
  });
  it('opens as saved or by the window once it hears, and saves what was chosen meanwhile', () => {
    const waiting = startPanels(null, 1600, null);
    expect(settlePanels(waiting, null, 1600, true).panels).toEqual(both);
    expect(settlePanels(waiting, null, 1600, false).panels.claude).toBe(false);
    const closed = turnPanels(waiting, (s) => closeSide(s, 'right'));
    const settled = settlePanels(closed, null, 1600, true);
    expect(savedPanels(settled)).toEqual({ right: false });
    expect(settled.panels.last).toBe('claude');
  });
  it('keeps a Claude panel opened while waiting', () => {
    const held = turnPanels(startPanels(null, 1200, null), open);
    expect(settlePanels(held, null, 1200, true).panels.claude).toBe(true);
  });
  it('opens a saved Claude panel once it hears, whatever the window', () => {
    const saved = { claude: true };
    expect(settlePanels(startPanels(saved, 1200, null), saved, 1200, true).panels.claude).toBe(true);
  });
  it('keeps a panel brought up while waiting', () => {
    const held = summonPanels(startPanels(null, 1200, null), open);
    expect(settlePanels(held, null, 1200, true).panels.claude).toBe(true);
  });
  it('is settled from the start when the answer is known', () => {
    const held = startPanels({ claude: true }, 1200, true);
    expect(held.panels.claude).toBe(true);
    expect(settlePanels(held, null, 1600, false)).toBe(held);
  });
});

describe('savedPanels', () => {
  it('saves only once the person has opened or closed a side', () => {
    const fresh = startPanels(null, 1200, true);
    expect(savedPanels(fresh)).toBeNull();
    expect(savedPanels(turnPanels(fresh, pickedInPage))).toBeNull();
    expect(savedPanels(turnPanels(fresh, open))).toEqual({ claude: true });
  });
  it('saves only the side the person chose', () => {
    const closed = turnPanels(startPanels(null, 1200, true), (s) => closeSide(s, 'right'));
    expect(savedPanels(closed)).toEqual({ right: false });
  });
  it('keeps what was saved before beside a new choice', () => {
    const held = turnPanels(startPanels({ claude: false }, 1600, true), (s) => closeSide(s, 'right'));
    expect(savedPanels(held)).toEqual({ claude: false, right: false });
  });
  it('does not take a panel brought up for the person as their choice', () => {
    expect(savedPanels(summonPanels(startPanels(null, 1200, true), open))).toBeNull();
    const after = summonPanels(startPanels({ claude: false }, 1600, true), open);
    expect(after.panels.claude).toBe(true);
    expect(savedPanels(after)).toEqual({ claude: false });
  });
});

describe('appLayout', () => {
  const shown = { claude: true, right: true };
  it('gives a column to each panel showing', () => {
    expect(appLayout(shown, false, false)).toEqual({ ...shown, className: 'app has-claude has-right' });
    expect(appLayout({ claude: false, right: true }, false, false).className).toBe('app has-right');
  });
  it('shows neither with the interface hidden, but Claude while it waits for a yes', () => {
    expect(appLayout(shown, true, false)).toEqual({ claude: false, right: false, className: 'app ui-hidden' });
    expect(appLayout({ claude: false, right: true }, true, true)).toEqual({
      claude: true,
      right: false,
      className: 'app has-claude',
    });
  });
});

describe('the Components view', () => {
  const on = showRight(initialPanels(null, 1600, true), 'components');

  it('gives way to Controls as something is picked, and is not what O goes to', () => {
    expect(on.view).toBe('components');
    expect(on.tab).toBe('components');
    expect(pickedInPage(on).view).toBe('controls');
    expect(toggleList(on, 1600).view).toBe('board');
  });

  it('has a component’s page in view only while someone can see it', () => {
    const at = (s: PanelsState, hidden = false) =>
      componentInView('Button', { shown: shownPanels(s, 1600), view: s.view }, hidden);
    expect(at(on)).toBe('Button');
    expect([at(on, true), at(closeSide(on, 'right')), at(pickedInPage(on)), at(turnView(on, 'comments'))]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(componentInView(null, { shown: { right: true }, view: 'components' }, false)).toBeNull();
  });
});
