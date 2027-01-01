// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { COMPONENTS_ASKED, type ComponentsAsked } from '../shared/componentsAsked.ts';
import type { InstancesAsk } from '../shared/instances.ts';
import { MAX_LOOKED, MAX_MATCHES } from '../shared/similar.ts';
import { countInstances, toldBy } from './toldInstances.ts';

const ask: InstancesAsk = {
  requestId: 'i1',
  file: 'src/Card.tsx',
  name: 'Card',
  from: 1,
  to: 9,
  users: ['src/Page.tsx'],
  outline: false,
};
const all = () => true;
const at = (file: string, line: number) => `data-canvas-source="${file}:${line}:1"`;
const q = (s: string) => [...document.querySelectorAll(s)];

let stop = () => {};
/** A page whose build answers. */
function answers(how: (asked: ComponentsAsked) => void) {
  const listen = (e: Event) => how((e as CustomEvent<ComponentsAsked>).detail);
  document.addEventListener(COMPONENTS_ASKED, listen);
  stop = () => document.removeEventListener(COMPONENTS_ASKED, listen);
}
const page = (html: string) => {
  document.body.innerHTML = html;
};
afterEach(() => {
  stop();
  page('');
});
const counted = (shown: (el: Element) => boolean = all) => {
  const { els, ...rest } = countInstances(ask, shown);
  return { n: els.length, ...rest };
};

describe('what a page tells of its components', () => {
  it('is nothing where nobody answers, and counting is as it was', () => {
    page(`<main ${at('src/Page.tsx', 1)}><div ${at('src/Card.tsx', 2)}></div></main>`);
    expect(toldBy(ask)).toBeNull();
    expect(counted()).toEqual({ n: 1, unsure: false, capped: false, marked: true });
    // An ask from a canvas that says no name can't be answered.
    answers((a) => a.answer({ instances: [] }));
    expect(toldBy({ ...ask, name: undefined })).toBeNull();
  });

  it('counts by it those whose outermost element is another component’s, each once', () => {
    page(`<main><label ${at('src/Field.tsx', 2)}></label><label></label><p></p></main>`);
    answers(({ file, name, answer }) => {
      expect([file, name]).toEqual(['src/Card.tsx', 'Card']);
      answer({ instances: [[q('label')[0]], [q('label')[1], q('p')[0]]] });
    });
    expect(countInstances(ask, all).els).toEqual([[q('label')[0]], [q('label')[1], q('p')[0]]]);
    expect(counted()).toEqual({ n: 2, unsure: false, capped: false, marked: true, told: true });
  });

  it('goes by the marks where the page answers but doesn’t know this one', () => {
    page(`<div ${at('src/Card.tsx', 2)}></div>`);
    answers((a) => a.answer(null));
    expect(counted()).toEqual({ n: 1, unsure: false, capped: false, marked: true, told: false });
  });

  it('leaves out what doesn’t show, and says there may be more where one only has words', () => {
    page('<i></i><b></b> words <section></section>');
    const words = [...document.body.childNodes].find((n) => n.nodeType === 3) as Node;
    answers((a) => a.answer({ instances: [[q('i')[0]], [q('b')[0]], []] }));
    expect(counted((el) => el.localName === 'b')).toMatchObject({ n: 1, capped: false });
    stop();
    answers((a) => a.answer({ instances: [[q('b')[0]], [words]] }));
    expect(counted()).toMatchObject({ n: 1, capped: true });
  });

  it('takes what is in an element that has no box of its own for it', () => {
    page('<div style="display: contents"><p></p></div>');
    answers((a) => a.answer({ instances: [[q('div')[0]]] }));
    expect(countInstances(ask, (el) => el.localName === 'p').els).toEqual([[q('p')[0]]]);
  });

  it('is not certain where it and the marks disagree, and counts what either has', () => {
    const card = `<div ${at('src/Card.tsx', 2)}><b ${at('src/Card.tsx', 3)}></b></div>`;
    page(`<main ${at('src/Page.tsx', 1)}>${card}<section>${card}</section></main>`);
    answers((a) => a.answer({ instances: [q('section')] }));
    // The one in the section is in what was told; the other was drawn by something the page's build didn't see.
    expect(countInstances(ask, all).els).toEqual([[q('section')[0]], [q('main > div')[0]]]);
    expect(counted()).toMatchObject({ n: 2, unsure: true });
    stop();
    answers((a) => a.answer({ instances: [[q('main')[0]], [document.createElement('div')]] }));
    expect(counted()).toMatchObject({ n: 1, unsure: true });
    stop();
    page('');
    answers((a) => a.answer({ instances: [[document.createElement('div')]] }));
    expect(counted()).toMatchObject({ n: 0, capped: true });
  });

  it('passes on that the page is not certain, or didn’t look through all', () => {
    page('<b></b>');
    answers((a) => a.answer({ instances: [q('b')], unsure: true, more: true }));
    expect(counted()).toMatchObject({ n: 1, unsure: true, capped: true });
  });

  it('takes nothing that isn’t an answer, and no more than it shows', () => {
    page('<b></b>');
    const b = q('b')[0];
    const odd: unknown[] = [
      undefined,
      3,
      {},
      { instances: 'b' },
      { instances: [b] },
      { instances: [['b']] },
      { instances: [[{ nodeType: 1 }]] },
    ];
    for (const one of odd) {
      answers((a) => a.answer(one as never));
      expect(toldBy(ask), JSON.stringify(one)).toBeNull();
      stop();
    }
    answers((a) => a.answer({ instances: Array.from({ length: MAX_LOOKED + 5 }, () => [b]) }));
    expect(toldBy(ask)?.instances).toHaveLength(MAX_LOOKED);
    expect(counted()).toMatchObject({ n: MAX_MATCHES, capped: true });
  });

  it('hears the first answer only, and none once the question is over', () => {
    page('<b></b><i></i>');
    let late = (_: never) => {};
    answers((a) => {
      late = a.answer as never;
      a.answer({ instances: [q('b')] });
      a.answer({ instances: [q('b'), q('i')] });
    });
    const told = toldBy(ask);
    expect(told?.instances).toEqual([q('b')]);
    late({ instances: [] } as never);
    expect(told?.instances).toEqual([q('b')]);
  });

  it('is not stopped by an answer that throws as it is read', () => {
    page(`<div ${at('src/Card.tsx', 2)}></div>`);
    const thrower = {
      get instances(): Node[][] {
        throw new Error('no');
      },
    };
    answers((a) => a.answer(thrower));
    expect(counted()).toMatchObject({ n: 1 });
  });
});
