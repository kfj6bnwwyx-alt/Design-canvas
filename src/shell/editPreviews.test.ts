import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { changeKey, type TrackedEdit } from '../model/edits.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { editPreviews } from './editPreviews.ts';

const frame = (id: string, path: string, variant?: FrameModel['variant']): FrameModel => ({
  id,
  path,
  device: 'Desktop',
  x: 0,
  y: 0,
  ...(variant && { variant }),
});

const recorder = () => {
  const sent: [string, ShellMessage][] = [];
  const inspectors = { send: vi.fn((id: string, msg: ShellMessage) => sent.push([id, msg])) } as unknown as Inspectors;
  return { sent, inspectors };
};

const tracked = (group: string, page: string, changes: [string, string | null][], values: TrackedEdit['values']) =>
  ({
    frameId: 'a',
    elementId: 'el1',
    group,
    edit: {
      element: { page, selector: '.card', text: 'Hi', html: '<p>Hi</p>' },
      changes: changes.map(([prop, media]) => ({ prop, ...(media && { media }) })),
    },
    values,
  }) as unknown as TrackedEdit;

describe('editPreviews groups', () => {
  const frames = [frame('a', '/'), frame('b', '/'), frame('v', '/', { name: 'A', of: 'a' }), frame('c', '/other')];

  it('puts ordinary screens in one group and a variant in its own, named by itself', () => {
    const { inspectors } = recorder();
    const { groupOf } = editPreviews(frames, inspectors);
    expect(groupOf('a')).toBe('');
    expect(groupOf('b')).toBe('');
    expect(groupOf('v')).toBe('v');
  });

  it('puts a screen that is not on the board in the shared group', () => {
    const { inspectors } = recorder();
    expect(editPreviews(frames, inspectors).groupOf('gone')).toBe('');
  });

  it("shows an edit in its own group's screens on its page only", () => {
    const { inspectors } = recorder();
    const { showing } = editPreviews(frames, inspectors);
    expect(showing('', '/').map((f) => f.id)).toEqual(['a', 'b']);
    expect(showing('v', '/').map((f) => f.id)).toEqual(['v']);
    expect(showing('', '/other').map((f) => f.id)).toEqual(['c']);
    expect(showing('', '/nowhere')).toEqual([]);
    expect(showing('no-such-variant', '/')).toEqual([]);
  });

  it('counts a page with a hash as the same page', () => {
    const { inspectors } = recorder();
    const { showing } = editPreviews([frame('a', '/#top')], inspectors);
    expect(showing('', '/').map((f) => f.id)).toEqual(['a']);
  });
});

describe('editPreviews messages', () => {
  const frames = [frame('a', '/'), frame('b', '/'), frame('v', '/', { name: 'A', of: 'a' })];
  const values = {
    [changeKey('padding-top', null)]: { from: '8px', to: '16px' },
    [changeKey('margin-top', '(min-width: 768px)')]: { from: '0px', to: '4px' },
  };

  it('previews each change with its raw CSS value and its media', () => {
    const { inspectors, sent } = recorder();
    const edit = tracked(
      '',
      '/',
      [
        ['padding-top', null],
        ['margin-top', '(min-width: 768px)'],
      ],
      values,
    );
    editPreviews(frames, inspectors).previewIn('a', edit);
    expect(sent).toEqual([
      [
        'a',
        {
          type: 'set-style',
          id: 'el1',
          selector: '.card',
          text: 'Hi',
          html: '<p>Hi</p>',
          prop: 'padding-top',
          value: '16px',
          media: null,
        },
      ],
      [
        'a',
        {
          type: 'set-style',
          id: 'el1',
          selector: '.card',
          text: 'Hi',
          html: '<p>Hi</p>',
          prop: 'margin-top',
          value: '4px',
          media: '(min-width: 768px)',
        },
      ],
    ]);
  });

  it('skips a change it has no raw value for, rather than sending undefined', () => {
    const { inspectors, sent } = recorder();
    const edit = tracked(
      '',
      '/',
      [
        ['padding-top', null],
        ['padding-left', null],
      ],
      values,
    );
    editPreviews(frames, inspectors).previewIn('a', edit);
    expect(sent.map(([, m]) => (m as { prop: string }).prop)).toEqual(['padding-top']);
  });

  it('keeps a value that is an empty string, which is a real value', () => {
    const { inspectors, sent } = recorder();
    const edit = tracked('', '/', [['padding-top', null]], {
      [changeKey('padding-top', null)]: { from: '8px', to: '' },
    });
    editPreviews(frames, inspectors).previewIn('a', edit);
    expect(sent).toHaveLength(1);
    expect((sent[0][1] as { value: string }).value).toBe('');
  });

  it('puts a preview back in the screens that show the edit, and no others', () => {
    const { inspectors, sent } = recorder();
    editPreviews(frames, inspectors).restorePreview(tracked('', '/', [['padding-top', null]], values));
    expect(sent.map(([id]) => id)).toEqual(['a', 'b']);
  });

  it("restores a variant's edit in the variant alone", () => {
    const { inspectors, sent } = recorder();
    editPreviews(frames, inspectors).restorePreview(tracked('v', '/', [['padding-top', null]], values));
    expect(sent.map(([id]) => id)).toEqual(['v']);
  });

  it("resets an edit in its own group's screens only, whichever page they are on", () => {
    const { inspectors, sent } = recorder();
    const all = [...frames, frame('c', '/other')];
    editPreviews(all, inspectors).resetIn(tracked('', '/', [], {}));
    expect(sent.map(([id]) => id)).toEqual(['a', 'b', 'c']);
    expect(sent[0][1]).toEqual({ type: 'reset', id: 'el1', selector: '.card', text: 'Hi', html: '<p>Hi</p>' });
  });

  it("does not reset another group's preview of the same selector", () => {
    const { inspectors, sent } = recorder();
    editPreviews(frames, inspectors).resetIn(tracked('v', '/', [], {}));
    expect(sent.map(([id]) => id)).toEqual(['v']);
  });

  it('sends nothing on a board with no screens', () => {
    const { inspectors, sent } = recorder();
    const api = editPreviews([], inspectors);
    api.resetIn(tracked('', '/', [['padding-top', null]], values));
    api.restorePreview(tracked('', '/', [['padding-top', null]], values));
    expect(sent).toEqual([]);
  });
});
