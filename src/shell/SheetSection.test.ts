// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SheetCan, SheetPlan, SheetRead } from '../shared/componentSheet.ts';
import { SheetSection } from './SheetSection.tsx';
import { render } from './testRender.ts';

const target = { id: 'a#Button', name: 'Button', file: 'a' };
const plan: SheetPlan = {
  title: 'Button sheet',
  path: '/x',
  cells: 40,
  names: [],
  left: 12,
  missing: 0,
  out: 0,
  broken: null,
  paged: true,
  newFolder: false,
  why: null,
};
const read: SheetRead = { cells: 8, shown: 7, waiting: 0, failed: [{ cell: 'Button/calm/busy', why: 'No router' }] };

type More = {
  can?: SheetCan | null;
  making?: string;
  plan?: SheetPlan;
  read?: SheetRead;
  total?: number;
  newFolder?: boolean;
};

function section(more: More = {}) {
  const show = vi.fn();
  const can: SheetCan | null = { way: 'page', why: null };
  const sheet = {
    can,
    plan: null,
    making: null,
    starting: false,
    newFolder: false,
    show,
    settled: async () => {},
    notice: null,
    dismiss: () => {},
    ...more,
  };
  const view = render(
    createElement(SheetSection, {
      sheet,
      target: more.total ? null : target,
      total: more.total,
      read: more.read ?? null,
    }),
  );
  const button = view.host.querySelector('button') as HTMLButtonElement;
  return { ...view, show, button, said: () => view.host.textContent ?? '' };
}

describe('SheetSection', () => {
  it('shows the component on a sheet', () => {
    const { button, show, unmount } = section();
    expect(button.textContent).toBe('Show on a sheet');
    act(() => button.click());
    expect(show).toHaveBeenCalledWith(target);
    unmount();
  });

  it('is off where there is no way to, and says what it needs', () => {
    const none = section({ can: { way: 'none', why: null } });
    expect([none.button.disabled, none.button.title]).toEqual([true, 'A sheet needs Storybook in this project.']);
    expect(none.said()).toBe('Show on a sheet');
    none.unmount();
    const ships = section({ can: { way: 'none', why: 'This project’s build takes every HTML file it has.' } });
    expect(ships.said()).toContain('takes every HTML file');
    expect(ships.button.title).toContain('takes every HTML file');
    ships.unmount();
    // As where a file of this component's own page isn't the canvas's.
    const own = section({ plan: { ...plan, why: 'A.html is already in the project.' } });
    expect([own.button.disabled, own.said()]).toEqual([true, expect.stringContaining('A.html is already')]);
    own.unmount();
    const unknown = section({ can: null });
    expect(unknown.button.disabled).toBe(true);
    unknown.unmount();
  });

  it('is off while Claude makes one, and says so', () => {
    const { button, said, show, unmount } = section({ making: 'Card sheet' });
    // Still there for the keyboard, which it was pressed with.
    expect([button.getAttribute('aria-disabled'), button.disabled]).toEqual(['true', false]);
    act(() => button.click());
    expect(show).not.toHaveBeenCalled();
    expect(said()).toContain('Claude is making the Card sheet…');
    unmount();
  });

  it('says how many components a sheet of them all has no room for', () => {
    const many = section({ total: 103 });
    expect(many.said()).toContain('A sheet has room for 100 examples. 3 more are left out.');
    many.unmount();
    const stories = section({ total: 103, can: { way: 'stories', why: null } });
    expect(stories.said()).not.toContain('left out');
    stories.unmount();
  });

  it('says that the folder Claude makes for it is new and not ignored, while it is made and once it is there', () => {
    const words = 'The sheet’s files are in a new folder, .canvas-sheet, which isn’t in .gitignore.';
    const being = section({ making: 'Button sheet', newFolder: true });
    expect(being.said()).toContain(words);
    being.unmount();
    const there = section({ plan, read, newFolder: true });
    expect(there.said()).toContain(words);
    there.unmount();
    // Claude wrote none of it.
    const none = section({ plan: { ...plan, paged: false }, newFolder: true });
    expect(none.said()).not.toContain('.gitignore');
    none.unmount();
    const later = section({ plan, read });
    expect(later.said()).not.toContain('.gitignore');
    later.unmount();
  });

  it('says that the sheet is broken and by what, in place of what its page said before', () => {
    const broken = 'The sheet’s page can’t open: Card is no longer at src/Card.tsx.';
    const { said, button, unmount } = section({ plan: { ...plan, broken }, read });
    expect(said()).toContain(`${broken} Show on a sheet asks Claude to mend it.`);
    expect(said()).not.toContain('7 of 8');
    expect(said()).not.toContain('No router');
    expect(button.disabled).toBe(false);
    unmount();
  });

  it('says how many show, which don’t and why, and how many were left out', () => {
    const { said, unmount } = section({ plan, read });
    expect(said()).toContain('7 of 8 show');
    expect(said()).toContain('Button/calm/busyNo router');
    expect(said()).toContain('A sheet has room for 40 examples. 12 more are left out.');
    unmount();
    const waiting = section({ plan, read: { ...read, shown: 6, waiting: 1 } });
    expect(waiting.said()).not.toMatch(/\d of \d/);
    waiting.unmount();
  });
});
